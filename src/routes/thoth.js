// 托特塔羅 API（v30，詳見 doc/v30-thoth-tarot-plan.md 3-1、3-8）。掛在 /api/thoth。
// 整個 router 先過 requireAuth（D2：開放給所有登入會員，不另設開通權限）：未登入 401、停用的帳號照 requireAuth 既有規則擋。
// 唯一的例外是 GET /guide（v31 學習手冊，公開），寫在 router.use(requireAuth) 之前，而且不含牌義。
// 不靠個別端點記得加權限：之後新增的抽牌、紀錄、AI 解讀端點都寫在 router.use(requireAuth) 後面，自動受保護。
// AI 解讀（階段 8）另外檢查 AI 權限。
//
//   GET  /guide     學習手冊（v31，**公開、不用登入**）：速查表、示範牌的對應（不含牌義）、示範的抽牌結果
//   GET  /cards     78 張牌（對應＋牌義）與對照資料 → { cards, suits, astrology, tree }
//   GET  /spreads   牌陣定義                         → { spreads }
//   GET  /sky?at=   今日星空（七顆星、逆行、月相、太陽的旬牌與宮廷範圍）→ 見計畫書 3-14；at 省略時是現在
//   POST /readings/draw    { question, spreadKey, domain?, birthDecan?, birthDecanAlt? } → 後端洗牌、分析（3-15）
//   POST /readings/manual  同上加 cards: [id…]（扇形、輸入實體牌），後端依牌號重算
//   POST   /readings      保存紀錄（階段 7，3-16）：抽牌的輸入＋ at → 201 { id, createdAt }
//   GET    /readings      紀錄列表 → { page, pageSize, total, readings }
//   GET    /readings/:id  紀錄詳情：用存下的抽牌時間重算 → 3-15 的回應 ＋ id、createdAt、narration
//   DELETE /readings/:id  刪除，連同它的日記 → { deleted: true }
// 紀錄只看得到、動得到自己的；別人的、不存在的、格式不對的 id 一律 404（同雷諾曼）。
//   POST   /readings/narrate AI 解讀（階段 8，3-17）：另外要 AI 權限；NDJSON 串流 → 帶 readingId 時完整寫完存回那筆紀錄
const crypto = require('crypto')
const express = require('express')

const { cards, SUITS } = require('../data/thoth/cards')
const { spreads } = require('../data/thoth/spreads')
const astrology = require('../data/thoth/astrology')
const tree = require('../data/thoth/treeOfLife')
const { skyAt, isSupportedDate } = require('../lib/astro/sky')
const { validateCommon, validateCardIds, drawCardIds, buildThothReading } = require('../services/thoth/reading')
const { cardById } = require('../data/thoth/cards')
const ThothReadingModel = require('../models/ThothReading')
const JournalEntryModel = require('../models/JournalEntry')
const { MAX_THOTH_READINGS_PER_USER, MODES, thothSummary, LIST_FIELDS } = ThothReadingModel
const { trimHistory } = require('../services/readingHistory')
const { resolveNarration } = require('./readings')
const { userCanUseAi } = require('../middleware/auth')
const { isNarrationAvailable } = require('../services/narrationService')
const { streamAiResponse, watchClose, endAborted, BUSY_MESSAGE } = require('../services/aiStream')
const { streamThothNarration } = require('../services/thoth/narration')
const { buildGuide } = require('../services/thoth/guide')
const { precompressJson, sendPrecompressed } = require('../lib/precompressedJson')
const { buildGuideReadings } = require('../services/thoth/guideReadings')
const { createGuestLimiter } = require('../lib/guestLimiter')
const { checkThothNarration } = require('../services/thoth/narrationCheck')
const { createTarotAiQuota } = require('../services/tarotAiQuota')
const MarketAiUsage = require('../models/MarketAiUsage')

const AI_DENIED = 'AI 解讀需要管理者開通，請聯絡管理者。'
// 星空的分段（lib/astro/sky.js 用同一個設定）：存回解讀時，紀錄的 skyAt 要和這次的星空落在同一段
const { SKY } = require('../data/thoth/ruleConfig')
const SKY_SLOT_MS = SKY.bucketMinutes * 60 * 1000

const PAGE_SIZE_DEFAULT = 20
const PAGE_SIZE_MAX = 50
const NOT_FOUND = '找不到這筆紀錄。'
// 只收 24 碼 hex：isValidObjectId 連 12 個字元的字串都放行，日記的 targetId 會對不上（同塔羅、雷諾曼）
const isRecordId = (id) => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id)
const hasReadingId = (id) => id !== undefined && id !== null && id !== ''

// 保存時的抽牌時間（3-16）：前端送回抽牌回應的 at。不能比現在晚（容許時鐘差 5 分鐘），也不能早於 7 天前：
// 星空依它重算，任意填會讓紀錄顯示一個沒抽過的星空。沒送就是現在（舊前端、手動補記）
const AT_FUTURE_SKEW_MS = 5 * 60 * 1000
const AT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

// /cards 附帶的對照資料：前端畫黃道輪、樹圖與對應卡片用（只放資料，不放函式）
const ASTROLOGY_REFERENCE = {
  elements: astrology.ELEMENTS,
  modalities: astrology.MODALITIES,
  planets: astrology.PLANETS,
  signs: astrology.SIGNS,
  decans: astrology.DECANS,
  quadrants: astrology.QUADRANTS,
  aspects: astrology.ASPECTS,
}
const TREE_REFERENCE = {
  sephiroth: tree.SEPHIROTH,
  paths: tree.PATHS,
  pillars: tree.PILLARS,
  tiers: tree.TIERS,
  worlds: tree.WORLDS,
}

// ?at= 只收 ISO 8601 的日期時間（要帶時區，例如 2026-12-04T12:00:00+08:00 或 …Z），避免各瀏覽器解析不一致
const ISO_DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2}))$/
const FORMAT_ERROR = 'at 要是含時區的 ISO 時間，例如 2026-12-04T12:00:00+08:00。'

// 每個欄位都要在範圍內：new Date() 會把 2026-02-30 默默推到 3 月 2 日、把 T24:00 當成隔天，這裡一律擋掉
function isRealDateTime(match) {
  const [, y, mo, d, h, mi, s = '0', offH = '0', offM = '0'] = match
  const [year, month, day] = [Number(y), Number(mo), Number(d)]
  if (month < 1 || month > 12 || day < 1) return false
  if (new Date(Date.UTC(year, month - 1, day)).getUTCDate() !== day) return false
  return Number(h) <= 23 && Number(mi) <= 59 && Number(s) <= 59 && Number(offH) <= 14 && Number(offM) <= 59
}

function parseSkyTime(raw, fallback = () => new Date()) {
  if (raw === undefined) return { date: fallback() }
  const match = typeof raw === 'string' ? ISO_DATETIME.exec(raw) : null
  if (!match || !isRealDateTime(match)) return { error: FORMAT_ERROR }
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return { error: FORMAT_ERROR }
  if (!isSupportedDate(date)) return { error: 'at 要在 1900～2100 年之間。' }
  return { date }
}

function parseSavedAt(raw, current) {
  if (raw === null) return { date: current }
  const { date, error } = parseSkyTime(raw, () => current)
  if (error) return { error }
  const diff = date.getTime() - current.getTime()
  if (diff > AT_FUTURE_SKEW_MS || diff < -AT_MAX_AGE_MS) return { error: 'at 要是這 7 天內的抽牌時間。' }
  return { date }
}

// 存下來的 AI 解讀（階段 8 才會寫入）；沒有就是 null
function narrationJSON(narration) {
  if (!narration?.text) return null
  return { text: narration.text, model: narration.model || '', createdAt: narration.createdAt, checks: [...(narration.checks || [])] }
}

// rng：洗牌用的亂數（rng(max) → 0～max-1）；now：抽牌時間（決定今日星空）。測試都可以注入固定值
// ThothReading、JournalEntry 可以注入，測試不必連資料庫；ensureDatabase 只有紀錄端點用（抽牌、星空不用資料庫）
function createThothRouter({
  requireAuth,
  rng = crypto.randomInt,
  now = () => new Date(),
  ensureDatabase = () => true,
  ThothReading = ThothReadingModel,
  JournalEntry = JournalEntryModel,
  // AI 解讀（階段 8）：測試注入假的串流，絕不真的呼叫 OpenRouter
  ai = { isAvailable: isNarrationAvailable, stream: streamThothNarration },
  // 每日次數（和塔羅、雷諾曼共用 tarotAiQuota，kind 是 thoth）；server 傳入同一個實例
  aiQuota = createTarotAiQuota({ Usage: MarketAiUsage }),
  // 公開的手冊端點（/guide、/guide/readings）每 IP 每分鐘 30 次：不用登入就能一直打，案例集一次約 98KB，
  // 擋重複下載吃掉傳出流量（2026-12-08 api-reviewer）。這兩條在登入檢查之前，req.auth 沒有值，登入的人也算在內；
  // 前端每次開頁各抓一次（還有記憶體快取），碰不到
  guideLimiter = createGuestLimiter({ message: '讀取太頻繁了，請稍後再試。' }),
}) {
  if (typeof requireAuth !== 'function') {
    throw new Error('createThothRouter 需要 requireAuth。')
  }
  const router = express.Router()

  // 學習手冊（v31 D1）：公開、不用登入，所以寫在 requireAuth 之前。內容固定，可以給共用快取存
  // 只給對應與示範結果，不給牌義（buildGuide 的 guideCard 挑欄位）
  // 建立 router 時就組好並壓縮（2026-12-08 審查）：手冊設定有錯在部署啟動時就會失敗，不會等到第一個人打開；
  // 之後每個請求直接送記憶體裡的 gzip，帶 ETag，過期後重新驗證沒變就回 304（lib/precompressedJson.js）。
  // 5 分鐘：手冊內容會更新（2026-12-05 加案例時，一天的快取讓瀏覽器一直拿到沒有案例的舊資料）；
  // 前端每次開頁只抓一次（api/thoth.ts 的記憶體快取），並帶 ?v= 版本，長快取的好處不大
  const guidePayload = precompressJson(buildGuide())
  router.get('/guide', guideLimiter, sendPrecompressed(guidePayload, { cacheControl: 'public, max-age=300' }))
  // AI 解讀案例集（2026-12-08）：18 篇手寫的範例解讀，幾萬字，讀到這一章才載入，所以不放進 /guide。
  // 一樣公開、不含牌義、預先壓縮帶 ETag；解讀檔缺了或格式錯，部署啟動時就失敗（services/thoth/guideReadings.js）
  const readingsPayload = precompressJson(buildGuideReadings())
  router.get('/guide/readings', guideLimiter, sendPrecompressed(readingsPayload, { cacheControl: 'public, max-age=300' }))

  router.use(requireAuth)

  // 內容只在部署時變（約 90KB gzip）：讓瀏覽器快取一天，少重抓。要登入，所以是 private（不給共用快取存）
  const STATIC_CACHE = 'private, max-age=86400'

  router.get('/cards', (_req, res) => {
    res.set('Cache-Control', STATIC_CACHE)
    res.json({ cards, suits: SUITS, astrology: ASTROLOGY_REFERENCE, tree: TREE_REFERENCE })
  })

  router.get('/spreads', (_req, res) => {
    res.set('Cache-Control', STATIC_CACHE)
    res.json({ spreads })
  })

  // 今日星空（3-4）：以 10 分鐘為一段計算並快取。指定 at 的結果不會變，快取久一點；現在的星空 10 分鐘內有效
  router.get('/sky', (req, res) => {
    const { date, error } = parseSkyTime(req.query.at)
    if (error) return res.status(400).json({ message: error })
    res.set('Cache-Control', req.query.at === undefined ? 'private, max-age=300' : 'private, max-age=86400')
    res.json(skyAt(date))
  })

  // 抽牌（3-8）：分析一律由後端依牌號與抽牌時間重算。回應不存檔，要保存另外送 POST /readings
  router.post('/readings/draw', (req, res) => {
    const common = validateCommon(req.body || {})
    if (common.error) return res.status(400).json({ message: common.error })
    const cardIds = drawCardIds(common.spread.cardCount, rng)
    res.json(buildThothReading({ mode: 'draw', ...common, cardIds, sky: skyAt(now()) }))
  })

  router.post('/readings/manual', (req, res) => {
    const body = req.body || {}
    const common = validateCommon(body)
    if (common.error) return res.status(400).json({ message: common.error })
    const { cardIds, error } = validateCardIds(body.cards, common.spread)
    if (error) return res.status(400).json({ message: error })
    res.json(buildThothReading({ mode: 'manual', ...common, cardIds, sky: skyAt(now()) }))
  })

  // ---- AI 解讀（階段 8，3-10、3-17）----

  // 完整寫完的解讀存回使用者自己的那筆紀錄。問題、牌陣、牌號（順序也要一樣）、問題類型、本命旬、星空那一段都要一致，
  // 否則紀錄會配上別次的解讀（同雷諾曼）。問題文字也要比：沒選類型時，看哪一面、是不是是非題都由問題決定（api-reviewer 2026-12-04）。
  // 比對條件全放在 updateOne 的 filter，一次完成。readingId 的格式在呼叫 AI 前就檢查過了
  // 回傳 null（沒帶 readingId）、true（已存）、false（沒存成）
  async function saveNarration({ readingId, userId, common, cardIds, skyStart, text, model, checks }) {
    if (!hasReadingId(readingId)) return null
    if (!text) return false
    try {
      const result = await ThothReading.updateOne(
        {
          _id: readingId,
          user: userId,
          question: common.question,
          spreadKey: common.spread.key,
          domain: common.domain ?? null,
          cards: cardIds,
          birthDecan: common.birth ? common.birth.decan : null,
          birthDecanAlt: common.birth ? common.birth.alt : null,
          skyAt: { $gte: skyStart, $lt: new Date(skyStart.getTime() + SKY_SLOT_MS) },
        },
        { $set: { narration: { text, model: model || '', createdAt: new Date(), checks } } },
      )
      return (result?.matchedCount ?? 0) > 0
    } catch (error) {
      console.error('[thoth] AI 解讀存檔失敗：', error.message)
      return false
    }
  }

  // 送出：和 manual 相同的欄位＋ at（畫面上那次的抽牌時間）、readingId（選填）。
  // at 是 AI 要讀的那片星空。紀錄可能是很久以前抽的，所以這裡不限 7 天，只要是合法時間；沒送就用現在（剛抽完就解讀）。
  // 帶 readingId 時 at 必送、readingId 格式要對：否則寫完才發現存不回去，次數和費用都白花（api-reviewer 2026-12-04）
  router.post('/readings/narrate', async (req, res, next) => {
    // 一開始就監聽斷線（重新產生時前端會先中斷舊的），等待期間斷線就不呼叫 AI
    const controller = watchClose(res)
    try {
      // 登入在 router 層；AI 權限用已掛好的 req.user 判斷，不再多查一次資料庫
      if (!userCanUseAi(req.user)) return res.status(403).json({ message: AI_DENIED })
      if (!ai.isAvailable()) return res.status(503).json({ message: 'AI 解讀尚未設定（缺少 OPENROUTER_API_KEY）。' })
      const body = req.body || {}
      const common = validateCommon(body)
      if (common.error) return res.status(400).json({ message: common.error })
      const { cardIds, error } = validateCardIds(body.cards, common.spread)
      if (error) return res.status(400).json({ message: error })
      const skyTime = parseSkyTime(body.at === null ? undefined : body.at, now)
      if (skyTime.error) return res.status(400).json({ message: skyTime.error })
      if (hasReadingId(body.readingId)) {
        if (!isRecordId(body.readingId)) return res.status(400).json({ message: 'readingId 格式不正確。' })
        if (body.at === undefined || body.at === null) return res.status(400).json({ message: '帶 readingId 時要一起送 at（紀錄的抽牌時間）。' })
      }
      // 依牌號與抽牌時間重算，不使用前端傳來的分析
      const sky = skyAt(skyTime.date)
      const reading = buildThothReading({ mode: 'manual', ...common, cardIds, sky })

      // 次數記在資料庫：沒連上時回 503，不呼叫 AI
      if (!ensureDatabase(res)) return
      // 同一人同時只能一個：先上鎖再檢查次數，同時送很多個請求不會全部通過；新請求取代同一人進行中的舊請求，拿不到才 409
      const userId = req.auth.userId
      if (!(await aiQuota.takeOver(userId, 'thoth', controller))) {
        if (controller.signal.aborted) endAborted(res)
        else res.status(409).json({ message: BUSY_MESSAGE })
        return
      }
      try {
        const quota = await aiQuota.check(req.auth, 'thoth')
        if (!quota.allowed) return res.status(429).json({ message: aiQuota.limitMessage('thoth', quota.limit) })
        if (controller.signal.aborted) return endAborted(res)
        await streamAiResponse({
          res,
          controller,
          label: '托特 AI 解讀',
          messages: { refused: 'AI 無法產生這次的解讀。', failed: 'AI 解讀中途發生錯誤，請再試一次。' },
          usage: {
            record: () => aiQuota.record(userId, 'thoth'),
            refund: (pending) => aiQuota.refund(pending),
            report: (pending, usage, model) => aiQuota.report(pending, usage, model),
          },
          run: ({ signal, onStart, onDelta }) => ai.stream({ reading, signal, onStart, onDelta }),
          // 只有完整產生才存；中途被停止的半截文字不留
          onComplete: async ({ text, model }) => {
            const checks = checkThothNarration(text, { decanCard: sky.sun.decanCard })
            const saved = await saveNarration({ readingId: body.readingId, userId, common, cardIds, skyStart: new Date(sky.at), text, model, checks })
            return { saved, checks }
          },
        })
      } finally {
        aiQuota.release(userId, 'thoth')
      }
    } catch (error) {
      next(error)
    }
  })

  // ---- 紀錄（階段 7，3-9、3-16）----

  // 保存：只收輸入（和 manual 相同的欄位＋ mode、at、narration），分析不收也不存。
  // narration 是使用者按保存時手上已經寫好的 AI 解讀（先解讀、後保存）：文字照存，checks 由後端自己算，不收前端的
  router.post('/readings', async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const body = req.body || {}
      const common = validateCommon(body)
      if (common.error) return res.status(400).json({ message: common.error })
      const { cardIds, error } = validateCardIds(body.cards, common.spread)
      if (error) return res.status(400).json({ message: error })
      // 選填：沒給或 null 都當 manual（同雷諾曼）
      if (body.mode !== undefined && body.mode !== null && !MODES.includes(body.mode)) {
        return res.status(400).json({ message: '抽牌方式不正確。' })
      }
      const at = parseSavedAt(body.at, now())
      if (at.error) return res.status(400).json({ message: at.error })
      const { narration, error: narrationError } = resolveNarration(body.narration)
      if (narrationError) return res.status(400).json({ message: narrationError })

      const userId = req.auth.userId
      const record = await ThothReading.create({
        user: userId,
        question: common.question,
        domain: common.domain,
        spreadKey: common.spread.key,
        spreadName: common.spread.name,
        mode: body.mode || 'manual',
        cards: cardIds,
        skyAt: at.date,
        birthDecan: common.birth ? common.birth.decan : null,
        birthDecanAlt: common.birth ? common.birth.alt : null,
        // 前端送回來的文字照樣跑一次檢查；不能當成可信的 AI 輸出再送給 AI
        narration: narration
          ? {
              text: narration.text,
              model: narration.model,
              createdAt: narration.createdAt,
              checks: checkThothNarration(narration.text, { decanCard: skyAt(at.date).sun.decanCard }),
            }
          : null,
      })
      await trimHistory(userId, ThothReading, JournalEntry, 'thoth', MAX_THOTH_READINGS_PER_USER)
      res.status(201).json({ id: String(record._id), createdAt: record.createdAt })
    } catch (error) {
      next(error)
    }
  })

  router.get('/readings', async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1)
      const requestedSize = Number.parseInt(req.query.pageSize || '', 10)
      const pageSize = Math.min(PAGE_SIZE_MAX, Math.max(1, Number.isNaN(requestedSize) ? PAGE_SIZE_DEFAULT : requestedSize))
      const filter = { user: req.auth.userId }
      const [total, records] = await Promise.all([
        ThothReading.countDocuments(filter),
        // 同一毫秒的多筆用 _id 當第二個排序鍵，翻頁才不會重複或漏掉；只讀摘要要的欄位
        ThothReading.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .select(LIST_FIELDS)
          .lean(),
      ])
      res.json({ page, pageSize, total, readings: records.map((record) => thothSummary(record, cardById)) })
    } catch (error) {
      next(error)
    }
  })

  // 詳情：依存下來的牌號與抽牌時間重算（形狀同 draw），加上 id、createdAt、AI 解讀。
  // 星空一定用 skyAt，不用讀取的時間（3-9）：隔天打開，今日旬牌與逆行仍是抽牌那一刻的
  router.get('/readings/:id', async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      if (!isRecordId(req.params.id)) return res.status(404).json({ message: NOT_FOUND })
      // 條件帶上 user，別人的紀錄一律當成不存在
      const record = await ThothReading.findOne({ _id: req.params.id, user: req.auth.userId })
      if (!record) return res.status(404).json({ message: NOT_FOUND })
      const common = validateCommon({
        spreadKey: record.spreadKey,
        question: record.question,
        domain: record.domain,
        birthDecan: record.birthDecan,
        birthDecanAlt: record.birthDecanAlt,
      })
      const checked = common.error ? null : validateCardIds([...record.cards], common.spread)
      const skyDate = new Date(record.skyAt)
      if (common.error || checked.error || !record.skyAt || Number.isNaN(skyDate.getTime()) || !isSupportedDate(skyDate)) {
        return res.status(409).json({ message: '這筆紀錄的資料不完整，無法重新解讀。' })
      }
      const reading = buildThothReading({ mode: record.mode || 'manual', ...common, cardIds: checked.cardIds, sky: skyAt(skyDate) })
      res.json({ id: String(record._id), createdAt: record.createdAt, ...reading, narration: narrationJSON(record.narration) })
    } catch (error) {
      next(error)
    }
  })

  // 刪除：整個 router 本來就只要登入；查詢條件帶 user，只刪得到自己的
  router.delete('/readings/:id', async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      if (!isRecordId(req.params.id)) return res.status(404).json({ message: NOT_FOUND })
      const result = await ThothReading.deleteOne({ _id: req.params.id, user: req.auth.userId })
      if (result.deletedCount === 0) return res.status(404).json({ message: NOT_FOUND })
      // 這筆的日記一起刪；失敗只記錄（紀錄已經刪了，留下的日記也只有本人看得到）
      await JournalEntry.deleteMany({ user: req.auth.userId, targetKind: 'thoth', targetId: req.params.id.toLowerCase() }).catch((error) => {
        console.error('[thoth] 刪除紀錄的日記失敗：', error.message)
      })
      res.json({ deleted: true })
    } catch (error) {
      next(error)
    }
  })

  return router
}

module.exports = { createThothRouter }
