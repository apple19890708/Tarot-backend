// 規則 T9：牌陣專屬（v30 3-7、3-6）。只在各自的牌陣出現，其他牌陣回 null。
//
// 生命之樹（tree-of-life）：
//   home     回到本位：小牌的質點就是這個位置；或行星大牌的行星就是這個質點的天體（高塔＝火星落在 Geburah）
//   passing  路過：大牌的路徑一端接在這個位置（另一端是 otherEnd）
// 黃道十二宮（zodiac-12）：
//   home     入廟：牌的星座就是這一宮的自然星座（皇帝＝牡羊落在第 1 宮）
//   ruler    守護：行星大牌守護這一宮的自然星座（高塔＝火星落在第 1 宮或第 8 宮）
//   opposite 對宮：牌的星座是對面那一宮的星座，從相反的方向拉扯這個主題
// 凱爾特十字（celtic-cross）：沿用 v06 的 7 組關係，每組加上元素尊貴（T1 的 pairs）
const { signByKey } = require('../../../data/thoth/astrology')
const { pathByNumber, sephirahByNumber } = require('../../../data/thoth/treeOfLife')
const { signOfCard } = require('../../../data/thoth/cards')

function treeRules(items) {
  const home = []
  const passing = []
  for (const { index, card, position } of items) {
    const n = position.sephirah
    if (card.arcana === 'minor' && card.sephirah === n) home.push({ index, sephirah: n, via: 'sephirah' })
    if (card.astrology.kind === 'planet' && sephirahByNumber[n].planet === card.astrology.planet) {
      home.push({ index, sephirah: n, via: 'planet' })
    }
    if (card.arcana === 'major') {
      const path = pathByNumber[card.path]
      if (path.from === n || path.to === n) passing.push({ index, sephirah: n, path: path.number, otherEnd: path.from === n ? path.to : path.from })
    }
  }
  return { kind: 'tree-of-life', home, passing }
}

function zodiacRules(items) {
  const home = []
  const ruler = []
  const opposite = []
  for (const { index, card, position } of items) {
    const houseSign = position.sign
    const sign = signOfCard(card)
    if (sign === houseSign) home.push({ index, house: position.house, sign })
    if (card.astrology.kind === 'planet' && signByKey[houseSign].ruler === card.astrology.planet) {
      ruler.push({ index, house: position.house, planet: card.astrology.planet, sign: houseSign })
    }
    const oppositeSign = Object.values(signByKey).find((s) => s.index === (signByKey[houseSign].index + 6) % 12).key
    if (sign && sign === oppositeSign) opposite.push({ index, house: position.house, sign })
  }
  return { kind: 'zodiac-12', home, ruler, opposite }
}

function celticRules(dignity) {
  return { kind: 'celtic-cross', pairs: dignity.pairs }
}

function analyzeSpreadRules({ items, spread, dignity }) {
  if (spread.key === 'tree-of-life') return treeRules(items)
  if (spread.key === 'zodiac-12') return zodiacRules(items)
  if (spread.key === 'celtic-cross') return celticRules(dignity)
  return null
}

module.exports = { analyzeSpreadRules }
