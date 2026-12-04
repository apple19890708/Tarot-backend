// 托特抽牌：驗證輸入、洗牌、組回應（v30 3-8，回應形狀見計畫書 3-15）。
// 分析一律由後端依牌號重算，不使用前端傳來的分析。牌義全文由 GET /api/thoth/cards 提供，這裡只帶 id 與分析。
const crypto = require('crypto')

const { cards: ALL_CARDS, cardById, cardBySlug } = require('../../data/thoth/cards')
const { spreadByKey } = require('../../data/thoth/spreads')
const { SELECTABLE_DOMAINS, STOCK_ONLY_DOMAINS } = require('../../data/ruleConfig')
const { validateQuestion } = require('../manualDraw')
const { shuffle } = require('../lenormand/reading')
const { analyzeThoth } = require('./engine')
const { formatThoth } = require('./formatter')

// 開放的牌陣（v30 3-6 的六種全部開放）
const OPEN_SPREADS = ['single', 'dignity-3', 'elements-5', 'celtic-cross', 'tree-of-life', 'zodiac-12']
// 問題類型沿用塔羅，不開放股市（3-7）
const THOTH_DOMAINS = SELECTABLE_DOMAINS.filter((key) => !STOCK_ONLY_DOMAINS.includes(key))
const DECAN_COUNT = 36

function drawCardIds(count, rng = crypto.randomInt) {
  return shuffle(ALL_CARDS.map((card) => card.id), rng).slice(0, count)
}

const isDecan = (value) => Number.isInteger(value) && value >= 0 && value < DECAN_COUNT
const isEmpty = (value) => value === undefined || value === null

// 本命旬（D6：前端只送旬編號）。birthDecanAlt 只在交界日出現，必須和 birthDecan 相鄰（差 1，或 35 與 0 繞回）
function validateBirth(body) {
  const { birthDecan, birthDecanAlt } = body
  if (isEmpty(birthDecan)) {
    if (!isEmpty(birthDecanAlt)) return { error: 'birthDecanAlt 只能和 birthDecan 一起送。' }
    return { birth: null }
  }
  if (!isDecan(birthDecan)) return { error: 'birthDecan 必須是 0 到 35 的整數。' }
  if (isEmpty(birthDecanAlt)) return { birth: { decan: birthDecan, alt: null } }
  if (!isDecan(birthDecanAlt)) return { error: 'birthDecanAlt 必須是 0 到 35 的整數。' }
  const diff = Math.abs(birthDecan - birthDecanAlt)
  if (diff !== 1 && diff !== DECAN_COUNT - 1) return { error: 'birthDecanAlt 必須和 birthDecan 相鄰。' }
  return { birth: { decan: birthDecan, alt: birthDecanAlt } }
}

// 共同的欄位驗證：回傳 { error } 或 { spread, question, domain, birth }
function validateCommon(body) {
  const spread = typeof body.spreadKey === 'string' ? spreadByKey.get(body.spreadKey) : null
  if (!spread) return { error: '找不到指定牌陣。' }
  if (!OPEN_SPREADS.includes(spread.key)) return { error: '這個牌陣還沒開放。' }

  const { question, error: questionError } = validateQuestion(body.question)
  if (questionError) return { error: questionError }

  let domain = null
  if (!isEmpty(body.domain) && body.domain !== '') {
    if (typeof body.domain !== 'string' || !THOTH_DOMAINS.includes(body.domain)) return { error: '問題類型不正確。' }
    domain = body.domain
  }

  const { birth, error: birthError } = validateBirth(body)
  if (birthError) return { error: birthError }

  return { spread, question, domain, birth }
}

// 手動（扇形、輸入實體牌）的牌號：0～77 的整數、不重複、張數等於牌陣張數
function validateCardIds(raw, spread) {
  if (!Array.isArray(raw) || raw.length !== spread.cardCount) return { error: `請選擇 ${spread.cardCount} 張牌。` }
  const seen = new Set()
  for (const id of raw) {
    if (!Number.isInteger(id) || !cardById.has(id)) return { error: '牌號必須是 0 到 77 的整數。' }
    if (seen.has(id)) return { error: '同一張牌不可重複選取。' }
    seen.add(id)
  }
  return { cardIds: raw }
}

// 回應裡每張牌的精簡欄位（牌義、對應全文由 /cards 提供，前端快取）
function cardJSON(card) {
  const { id, slug, nameZh, nameEn, image, element } = card
  return { id, slug, nameZh, nameEn, image, element }
}

/**
 * 組出 3-15 的回應。sky 是 skyAt(抽牌時間)，由 route 依注入的 now() 算好傳進來
 */
function buildThothReading({ mode, spread, question, domain, birth, cardIds, sky }) {
  const items = cardIds.map((id, index) => ({ index, card: cardById.get(id), position: spread.positions[index] }))
  // 單張牌陣：今日旬牌放旁邊一起看（不是抽的）
  const companion = spread.companion ? cardBySlug.get(sky.sun.decanCard) : null
  const analysis = analyzeThoth({ items, spread, question, domain, sky, birth, companion })
  const { overview, guidance, text } = formatThoth(analysis, items, companion)
  const stateOf = (index) => analysis.dignity.cards[index].state
  return {
    deck: 'thoth',
    mode,
    question,
    domain: analysis.question.domain,
    aspect: analysis.question.aspect,
    spread: { key: spread.key, name: spread.name, description: spread.description, cardCount: spread.cardCount, grid: spread.grid },
    at: sky.at,
    birth: birth ? { decan: birth.decan, alt: birth.alt } : null,
    overview,
    guidance,
    cards: items.map((item) => ({ index: item.index, position: item.position, card: cardJSON(item.card), dignity: stateOf(item.index) })),
    companion: companion ? { position: spread.companion, card: cardJSON(companion) } : null,
    analysis,
    sky,
    text,
  }
}

module.exports = {
  drawCardIds,
  validateCommon,
  validateBirth,
  validateCardIds,
  buildThothReading,
  OPEN_SPREADS,
  THOTH_DOMAINS,
}
