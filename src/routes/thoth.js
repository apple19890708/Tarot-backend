// 托特塔羅 API（v30，詳見 doc/v30-thoth-tarot-plan.md 3-1、3-8）。掛在 /api/thoth。
// 整個 router 先過 requireAuth（D2：開放給所有登入會員，不另設開通權限）：未登入 401、停用的帳號照 requireAuth 既有規則擋。
// 不靠個別端點記得加權限：之後新增的抽牌、紀錄、AI 解讀端點都寫在 router.use(requireAuth) 後面，自動受保護。
// AI 解讀（階段 8）另外檢查 AI 權限。
//
//   GET  /cards     78 張牌（對應＋牌義）與對照資料 → { cards, suits, astrology, tree }
//   GET  /spreads   牌陣定義                         → { spreads }
const express = require('express')

const { cards, SUITS } = require('../data/thoth/cards')
const { spreads } = require('../data/thoth/spreads')
const astrology = require('../data/thoth/astrology')
const tree = require('../data/thoth/treeOfLife')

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

function createThothRouter({ requireAuth }) {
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

  return router
}

module.exports = { createThothRouter }
