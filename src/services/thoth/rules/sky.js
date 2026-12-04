// 規則 T7：今日星空（v30 3-4、3-7）。把抽到的牌和抽牌當下天上的實際狀態連起來。
//
// 優先順序（模擬一整年的時間點決定，見計畫書決議紀錄）：
//   1 寫進結論：行星大牌 × 那顆星的現況（planet）、抽到今日旬牌（todayDecan）、
//     數字牌的旬主星正在逆行（retrograde via decan）
//   2 只在黃道輪上標：星座大牌的星座裡有星（sign）、有星正經過數字牌的旬（decanTransit）、
//     牌的星座由逆行中的行星守護（retrograde via ruler）、今日太陽落在宮廷牌範圍（court）
//   3 最低：太陽所在象限的王牌與公主（quadrant，D7）
// 逆行讀成「這股力量偏向回頭、重新檢視」，不是壞事（文字在 formatter）。
const { signByKey } = require('../../../data/thoth/astrology')
const { signOfCard } = require('../../../data/thoth/cards')
const { RULES } = require('../../../data/thoth/ruleConfig')

const PRIMARY_ORDER = ['planet', 'todayDecan', 'retrograde']

function linksOf(item, sky) {
  const { card, index } = item
  const a = card.astrology
  const bodies = sky.bodies
  const links = []

  if (a.kind === 'planet') {
    const body = bodies.find((b) => b.key === a.planet)
    links.push({
      type: 'planet',
      priority: 1,
      index,
      body: body.key,
      sign: body.sign,
      decan: body.decan,
      retrograde: body.retrograde,
      stationary: body.stationary,
      moonPhase: body.key === 'moon' ? sky.moonPhase.key : null,
    })
  }
  if (a.kind === 'sign') {
    const inSign = bodies.filter((b) => b.sign === a.sign).map((b) => b.key)
    if (inSign.length) links.push({ type: 'sign', priority: 2, index, sign: a.sign, bodies: inSign })
  }
  if (a.kind === 'decan') {
    const passing = bodies.filter((b) => b.decan === a.decan).map((b) => b.key)
    if (passing.includes('sun')) links.push({ type: 'todayDecan', priority: 1, index, decan: a.decan })
    const others = passing.filter((key) => key !== 'sun')
    if (others.length) links.push({ type: 'decanTransit', priority: 2, index, decan: a.decan, bodies: others })
    if (sky.retrograde.includes(a.planet)) links.push({ type: 'retrograde', priority: 1, index, planet: a.planet, via: 'decan' })
  }
  const sign = signOfCard(card)
  if (sign) {
    const ruler = signByKey[sign].ruler
    if (sky.retrograde.includes(ruler)) links.push({ type: 'retrograde', priority: 2, index, planet: ruler, via: 'ruler', sign })
  }
  if (a.kind === 'span' && sky.sun.court === card.slug) links.push({ type: 'court', priority: 2, index })
  if (a.kind === 'quadrant' && sky.sun.quadrantCards.includes(card.slug)) links.push({ type: 'quadrant', priority: 3, index })
  return links
}

function analyzeSky({ items, sky }) {
  const links = items.flatMap((item) => linksOf(item, sky))
  const ranked = links
    .filter((link) => link.priority === 1)
    .sort((x, y) => PRIMARY_ORDER.indexOf(x.type) - PRIMARY_ORDER.indexOf(y.type) || x.index - y.index)
  return {
    at: sky.at,
    todayDecanCard: sky.sun.decanCard,
    retrograde: [...sky.retrograde],
    links,
    primary: ranked.slice(0, RULES.sky.primaryMax),
    primaryOmitted: Math.max(0, ranked.length - RULES.sky.primaryMax),
  }
}

module.exports = { analyzeSky, PRIMARY_ORDER }
