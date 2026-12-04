// 托特小牌的主圖（v30 階段 2，計畫書 3-5）：56 張都由版型產生，不各寫一個模組。
// - 數字牌 2～10：把 n 個花色物件放在生命之樹的第 1～n 個質點上（數字牌本來就對應同號質點），
//   其餘質點與路徑淡淡畫出，這張牌自己的質點加光暈。一眼看得出「這張在樹上的哪裡」。
// - 王牌：一個大的花色物件在 Kether（根源）的位置發光，下方是它管的象限三個星座。
// - 宮廷牌：階級徽記（騎士長矛與翼、女王王座與新月、王子戰車輪、公主祭壇）＋兩個元素符號（不畫人像）。
// 主圖區塊 240×330，中心 (120, 165)。
const { P, colorsOf, suitObject, treeSkeleton, emblem, rays, glyph, f } = require('./art')
const { SEPHIROTH, PATHS } = require('../../../src/data/thoth/treeOfLife')
const { SIGNS } = require('../../../src/data/thoth/astrology')

const NUMBER = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10 }

function pipMotif(card) {
  const c = colorsOf(card)
  const n = NUMBER[card.rank]
  const { svg, pos } = treeSkeleton(SEPHIROTH, PATHS, { upTo: n, color: c.main, highlight: n })
  let objects = ''
  for (let i = 1; i <= n; i += 1) objects += suitObject(card.suit, pos[i].x, pos[i].y, 42, c)
  return svg + objects
}

// 象限的三個星座：從象限起點起算的三個 30°
function quadrantSigns(astrology) {
  const first = Math.round(astrology.from / 30)
  return [0, 1, 2].map((i) => SIGNS[(first + i) % 12].key)
}

function aceMotif(card) {
  const c = colorsOf(card)
  const signs = quadrantSigns(card.astrology)
  const ring = signs
    // 中間是象限的中心星座（亮色、略高），兩旁是前後兩個
    .map((key, i) => glyph(key, 120 + (i - 1) * 64, i === 1 ? 284 : 292, 22, { color: i === 1 ? c.light : c.main, width: 1.5 }))
    .join('')
  return (
    `<circle cx="120" cy="140" r="92" fill="none" stroke="${c.main}" stroke-width=".8" opacity=".45"/>` +
    `<circle cx="120" cy="140" r="78" fill="${c.dark}" opacity=".35"/>` +
    rays(120, 140, 84, 112, 24, c.light, { width: 0.9, opacity: 0.5 }) +
    rays(120, 140, 96, 106, 24, c.main, { width: 0.7, opacity: 0.6, rot: 7.5 }) +
    suitObject(card.suit, 120, 140, 118, c) +
    `<path d="M48 262Q120 248 192 262" fill="none" stroke="${P.goldDeep}" stroke-width=".7" opacity=".8"/>` +
    ring
  )
}

function courtMotif(card) {
  const c = colorsOf(card)
  const { rankElement, suitElement } = card.subElement
  return (
    `<circle cx="120" cy="140" r="96" fill="none" stroke="${c.main}" stroke-width=".8" opacity=".4"/>` +
    `<circle cx="120" cy="140" r="86" fill="${c.dark}" opacity=".3"/>` +
    emblem(card.rank, 120, 140, 128, c) +
    suitObject(card.suit, 120, 52, 30, c) +
    // 下方兩個元素：階級的元素（大）在花色的元素（小）之中，例如「火中之水」
    `<circle cx="120" cy="286" r="30" fill="none" stroke="${c.main}" stroke-width="1" opacity=".7"/>` +
    glyph(rankElement, 120, 286, 30, { color: c.light, width: 1.8 }) +
    glyph(suitElement, 72, 286, 18, { color: c.main, width: 1.4 }) +
    glyph(suitElement, 168, 286, 18, { color: c.main, width: 1.4 })
  )
}

function minorMotif(card) {
  if (card.rank === 'ace') return aceMotif(card)
  if (NUMBER[card.rank]) return pipMotif(card)
  return courtMotif(card)
}

module.exports = { minorMotif, quadrantSigns }
