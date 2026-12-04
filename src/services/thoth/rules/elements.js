// 規則 T2：元素分布（v30 3-7）。四元素各幾張、哪一個過多、缺哪一個；
// 四元素十字另看每個位置的牌元素和位置的元素是什麼關係（相同就是「得位」）。
// 行星大牌沒有元素，另外計數，不算進比例。
const { ELEMENTS } = require('../../../data/thoth/astrology')
const { RULES } = require('../../../data/thoth/ruleConfig')
const { elementRelation } = require('./dignity')

const ELEMENT_KEYS = Object.keys(ELEMENTS)

function analyzeElements({ items, spread }) {
  const counts = Object.fromEntries(ELEMENT_KEYS.map((key) => [key, 0]))
  let planets = 0
  for (const { card } of items) {
    if (card.element) counts[card.element] += 1
    else planets += 1
  }
  const total = items.length
  const { dominantRatio, dominantMin, missingMinCards } = RULES.elements
  const need = Math.max(dominantMin, Math.ceil(total * dominantRatio))
  const dominant = ELEMENT_KEYS.filter((key) => counts[key] >= need)
  const missing = total >= missingMinCards ? ELEMENT_KEYS.filter((key) => counts[key] === 0) : []

  const placements = spread.positions.some((p) => p.element)
    ? items
        .filter((item) => item.position.element)
        .map((item) => ({
          index: item.index,
          positionElement: item.position.element,
          cardElement: item.card.element,
          relation: elementRelation(item.card.element, item.position.element),
        }))
    : []

  return {
    counts,
    planets,
    dominant,
    missing,
    placements,
    inPlace: placements.filter((p) => p.relation === 'same').map((p) => p.index),
    against: placements.filter((p) => p.relation === 'contrary').map((p) => p.index),
  }
}

module.exports = { analyzeElements, ELEMENT_KEYS }
