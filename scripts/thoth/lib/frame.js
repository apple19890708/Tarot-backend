// 托特牌的共用牌框（v30 階段 2，計畫書 3-5）：深色底＋花色色調的暈光、雙層金框、四角菱形，
// 上方：左角希伯來字母（大牌）或質點編號（小牌）、中間羅馬數字或標題、右角占星／元素符號（路徑畫的），
// 下方：中文名、英文名、一行對應說明（路徑或質點＋四界）。
// 牌面 350×600（7:12），和塔羅、雷諾曼一致。
//
// 文字直接畫在 SVG 裡，用裝置上的字型（理由同雷諾曼，見 doc/v27-lenormand-plan.md 3-3）。
// 希伯來字母：iOS（Arial Hebrew）、Android（Noto Sans Hebrew）、Windows（David、Arial）、macOS 都內建字型，
// 不會像占星符號那樣被換成彩色 emoji，所以用文字＋備援清單（3-5）。
const { FONT_ZH, FONT_EN, escapeXml } = require('../../lenormand/lib/frame')
const { P, colorsOf, glyph, f } = require('./art')
const { sephirahByNumber, WORLDS } = require('../../../src/data/thoth/treeOfLife')

const W = 350
const H = 600
const MOTIF_X = 55
const MOTIF_Y = 82
const FONT_HE = "'Noto Sans Hebrew','Noto Serif Hebrew','Arial Hebrew','David','Arial','Times New Roman',serif"

const ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI']

const idOf = (card) => `th${String(card.id).padStart(2, '0')}`

// 右上角：這張牌的占星或元素符號（一到兩個）
function cornerGlyphs(card) {
  const a = card.astrology
  if (a.kind === 'decan') return [a.planet, a.sign]
  if (a.kind === 'planet') return [a.planet]
  if (a.kind === 'sign') return card.subElement ? [card.subElement.rankElement, card.subElement.suitElement] : [a.sign]
  if (a.kind === 'element') return [a.element]
  if (a.kind === 'span') return [card.subElement.rankElement, card.subElement.suitElement]
  // quadrant：王牌是花色的元素；公主是土中之某元素
  if (card.subElement) return [card.subElement.rankElement, card.subElement.suitElement]
  return [card.element]
}

function topLeft(card, c) {
  if (card.hebrew) {
    return `<text x="44" y="58" text-anchor="middle" font-family="${FONT_HE}" font-size="26" fill="${c.light}">${escapeXml(card.hebrew.letter)}</text>`
  }
  return (
    `<circle cx="44" cy="50" r="12" fill="none" stroke="${c.main}" stroke-width="1.1"/>` +
    `<text x="44" y="55" text-anchor="middle" font-family="${FONT_EN}" font-size="14" font-weight="600" fill="${c.light}">${escapeXml(card.sephirah)}</text>`
  )
}

function topRight(card, c) {
  const keys = cornerGlyphs(card)
  if (keys.length === 1) return glyph(keys[0], 306, 50, 20, { color: c.light, width: 1.5 })
  return glyph(keys[0], 293, 50, 16, { color: c.light, width: 1.4 }) + glyph(keys[1], 317, 50, 16, { color: c.main, width: 1.4 })
}

function topCenter(card, c) {
  if (card.arcana === 'major') {
    return `<text x="175" y="57" text-anchor="middle" font-family="${FONT_EN}" font-size="21" font-weight="600" fill="${c.light}" letter-spacing="2">${ROMAN[card.id]}</text>`
  }
  const label = card.title ? card.title.zh : card.subElement ? card.subElement.zh : null
  if (label) {
    return `<text x="175" y="57" text-anchor="middle" font-family="${FONT_ZH}" font-size="20" fill="${c.light}" letter-spacing="4">${escapeXml(label)}</text>`
  }
  return `<path d="M175 44L181 50L175 56L169 50Z" fill="${c.main}"/>`
}

// 最下面一行小字：大牌是路徑與字母名，小牌是質點與四界
function footnote(card) {
  if (card.arcana === 'major') return `第 ${card.path} 路徑・${card.hebrew.name}`
  const s = sephirahByNumber[card.sephirah]
  return `${s.name} ${s.zh}・${WORLDS[card.suit].zh}`
}

function corners(color) {
  const one = `<path d="M26 26l5 -5l5 5l-5 5Z" fill="${color}"/>`
  return [
    one,
    `<g transform="translate(${W} 0) scale(-1 1)">${one}</g>`,
    `<g transform="translate(0 ${H}) scale(1 -1)">${one}</g>`,
    `<g transform="translate(${W} ${H}) scale(-1 -1)">${one}</g>`,
  ].join('')
}

function buildThothSvg(card, motifSvg) {
  const id = idOf(card)
  const c = colorsOf(card)
  const en = card.nameEn.toUpperCase()
  const spacing = en.length > 18 ? 1.6 : en.length > 13 ? 2.4 : 3.4
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${escapeXml(`${card.nameZh} ${card.nameEn}`)}">`,
    `<defs>`,
    `<radialGradient id="${id}bg" cx=".5" cy=".42" r=".72"><stop offset="0" stop-color="${c.glow}"/><stop offset=".62" stop-color="${P.night}"/><stop offset="1" stop-color="${P.deep}"/></radialGradient>`,
    `</defs>`,
    `<rect width="${W}" height="${H}" rx="16" fill="url(#${id}bg)"/>`,
    `<rect x="11" y="11" width="328" height="578" rx="11" fill="none" stroke="${P.gold}" stroke-width="1.4"/>`,
    `<rect x="17" y="17" width="316" height="566" rx="8" fill="none" stroke="${P.goldDeep}" stroke-width=".7"/>`,
    corners(P.gold),
    `<path d="M70 76H280" stroke="${P.goldDeep}" stroke-width=".6" opacity=".7"/>`,
    topLeft(card, c),
    topCenter(card, c),
    topRight(card, c),
    `<g transform="translate(${MOTIF_X} ${MOTIF_Y})">${motifSvg}</g>`,
    `<path d="M92 450H160M190 450H258" stroke="${P.gold}" stroke-width=".8"/>`,
    `<path d="M175 444L181 450L175 456L169 450Z" fill="none" stroke="${P.gold}" stroke-width=".9"/>`,
    `<text x="175" y="493" text-anchor="middle" font-family="${FONT_ZH}" font-size="29" fill="${P.ink}" letter-spacing="5">${escapeXml(card.nameZh)}</text>`,
    `<text x="175" y="520" text-anchor="middle" font-family="${FONT_EN}" font-size="13" fill="${P.gold}" letter-spacing="${spacing}">${escapeXml(en)}</text>`,
    `<text x="175" y="556" text-anchor="middle" font-family="${FONT_ZH}" font-size="12" fill="${P.mute}" letter-spacing="1">${escapeXml(footnote(card))}</text>`,
    `</svg>`,
  ].join('')
}

module.exports = { buildThothSvg, cornerGlyphs, idOf, ROMAN, W, H, MOTIF_X, MOTIF_Y, FONT_HE }
