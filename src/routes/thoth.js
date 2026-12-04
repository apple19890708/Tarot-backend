// 托特塔羅 API（v30，詳見 doc/v30-thoth-tarot-plan.md 3-1、3-8）。掛在 /api/thoth。
// 整個 router 先過 requireAuth（D2：開放給所有登入會員，不另設開通權限）：未登入 401、停用的帳號照 requireAuth 既有規則擋。
// 不靠個別端點記得加權限：之後新增的抽牌、紀錄、AI 解讀端點都寫在 router.use(requireAuth) 後面，自動受保護。
// AI 解讀（階段 8）另外檢查 AI 權限。
//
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

const PAGE_SIZE_DEFAULT = 20
const PAGE_SIZE_MAX = 50
const NOT_FOUND = '找不到這筆紀錄。'
// 只收 24 碼 hex：isValidObjectId 連 12 個字元的字串都放行，日記的 targetId 會對不上（同塔羅、雷諾曼）
const isRecordId = (id) => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id)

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
}) {
  if (typeof requireAuth !== 'function') {
    throw new Error('createThothRouter 需要 requireAuth。')
  }
  const router = express.Router()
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

  // ---- 紀錄（階段 7，3-9、3-16）----

  // 保存：只收輸入（和 manual 相同的欄位＋ mode、at），分析不收也不存。
  // AI 解讀在階段 8 才接；目前送了 narration 也不存（不回 400，前端先送也不會壞）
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
        narration: null,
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
