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
const crypto = require('crypto')
const express = require('express')

const { cards, SUITS } = require('../data/thoth/cards')
const { spreads } = require('../data/thoth/spreads')
const astrology = require('../data/thoth/astrology')
const tree = require('../data/thoth/treeOfLife')
const { skyAt, isSupportedDate } = require('../lib/astro/sky')
const { validateCommon, validateCardIds, drawCardIds, buildThothReading } = require('../services/thoth/reading')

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

function parseSkyTime(raw) {
  if (raw === undefined) return { date: new Date() }
  const match = typeof raw === 'string' ? ISO_DATETIME.exec(raw) : null
  if (!match || !isRealDateTime(match)) return { error: FORMAT_ERROR }
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return { error: FORMAT_ERROR }
  if (!isSupportedDate(date)) return { error: 'at 要在 1900～2100 年之間。' }
  return { date }
}

// rng：洗牌用的亂數（rng(max) → 0～max-1）；now：抽牌時間（決定今日星空）。測試都可以注入固定值
function createThothRouter({ requireAuth, rng = crypto.randomInt, now = () => new Date() }) {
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

  // 抽牌（3-8）：分析一律由後端依牌號與抽牌時間重算。回應不存檔（保存是階段 7）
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

  return router
}

module.exports = { createThothRouter }
