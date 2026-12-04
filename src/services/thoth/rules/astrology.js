// 規則 T3：行星與星座（v30 3-7）。
// - 同一顆行星重複：行星大牌（高塔＝火星）和數字牌的旬主星（聖杯五＝火星在天蠍）。
//   數字牌各有一顆行星，十張牌幾乎一定撞到，所以只有數字牌時要更多張才算（ruleConfig RULES.astrology）。
// - 守護：行星大牌守護星座大牌的星座（高塔的火星守護皇帝的牡羊）。只看兩張大牌：
//   數字牌、宮廷牌也算進來的話，凱爾特十字有一半會觸發（模擬見計畫書決議紀錄）。
// - 同星座重複：星座大牌、數字牌、騎士／女王／王子的星座。
// - 門檻隨牌數放大（ruleConfig RULES.astrology）。
const { signByKey } = require('../../../data/thoth/astrology')
const { signOfCard } = require('../../../data/thoth/cards')
const { RULES } = require('../../../data/thoth/ruleConfig')

function planetOfCard(card) {
  const a = card.astrology
  return a.kind === 'planet' || a.kind === 'decan' ? a.planet : null
}

function groupBy(items, keyOf) {
  const groups = new Map()
  for (const item of items) {
    const key = keyOf(item.card)
    if (!key) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }
  return groups
}

const scaled = (min, ratio, total) => Math.max(min, Math.ceil(total * ratio))

function analyzeAstrology({ items }) {
  const { repeatMin, repeatMinWithoutMajor, repeatRatio, signRepeatMin, signRepeatRatio } = RULES.astrology
  const total = items.length

  const planets = []
  for (const [planet, group] of groupBy(items, planetOfCard)) {
    const majorIndexes = group.filter((item) => item.card.astrology.kind === 'planet').map((item) => item.index)
    const need = scaled(majorIndexes.length > 0 ? repeatMin : repeatMinWithoutMajor, repeatRatio, total)
    if (group.length >= need) planets.push({ planet, indexes: group.map((item) => item.index), majorIndexes })
  }

  const rulerships = []
  for (const ruler of items.filter((item) => item.card.astrology.kind === 'planet')) {
    for (const other of items) {
      const sign = other.card.astrology.kind === 'sign' ? other.card.astrology.sign : null
      if (sign && signByKey[sign].ruler === ruler.card.astrology.planet) {
        rulerships.push({ planet: ruler.card.astrology.planet, planetIndex: ruler.index, sign, signIndex: other.index })
      }
    }
  }

  const signs = []
  for (const [sign, group] of groupBy(items, signOfCard)) {
    if (group.length >= scaled(signRepeatMin, signRepeatRatio, total)) signs.push({ sign, indexes: group.map((item) => item.index) })
  }

  // 這次出現的行星與星座（不論是否重複），formatter 用字典說明「代表什麼力量」
  const present = {
    planets: [...new Set(items.map((item) => planetOfCard(item.card)).filter(Boolean))],
    signs: [...new Set(items.map((item) => signOfCard(item.card)).filter(Boolean))],
  }

  return { planets, rulerships, signs, present }
}

module.exports = { analyzeAstrology, planetOfCard }
