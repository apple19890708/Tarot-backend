// 規則 T1：元素尊貴（v30 3-3-6、3-7）。托特不分正逆位，一張牌發揮得好不好看旁邊的牌。
// - 誰和誰相鄰照牌陣的 relations；單張牌陣和今日旬牌（companion）比。
// - 行星大牌的元素是 null，尊貴裡當中性（D4），影響改由 T3 表現。
// - 中性的鄰居不加強也不削弱，判斷時略過。
const { ELEMENT_RELATIONS, RULES } = require('../../../data/thoth/ruleConfig')

const GOOD = ['same', 'friendly']

function elementRelation(a, b) {
  if (!a || !b) return 'neutral'
  return ELEMENT_RELATIONS[a][b]
}

/**
 * 一張牌和它的鄰居 → 狀態
 * @param element 這張牌的元素（null＝行星大牌）
 * @param neighborElements 鄰居的元素
 * @returns {'well'|'blocked'|'mixed'|'mediator'|'neutral'}
 */
function dignityState(element, neighborElements) {
  if (!element) return 'neutral'
  const relations = neighborElements.map((other) => elementRelation(element, other))
  const good = relations.filter((r) => GOOD.includes(r)).length
  const bad = relations.filter((r) => r === 'contrary').length
  if (good === 0 && bad === 0) return 'neutral'
  if (good === 0) return 'blocked'
  if (bad > 0) return 'mixed'
  // 鄰居都和自己互助，但鄰居彼此相剋：自己是兩邊之間的調停者
  const clash = neighborElements.some((a, i) => neighborElements.some((b, j) => j > i && elementRelation(a, b) === 'contrary'))
  return clash ? 'mediator' : 'well'
}

/**
 * @param items [{ index, card }]
 * @param spread 牌陣（relations）
 * @param companion 單張牌陣的今日旬牌 card（其他牌陣 null）
 */
function analyzeDignity({ items, spread, companion = null }) {
  const neighbors = items.map(() => [])
  for (const { from, to } of spread.relations) {
    neighbors[from].push(to)
    neighbors[to].push(from)
  }

  const pairs = spread.relations.map(({ from, to, kind }) => ({
    from,
    to,
    kind,
    relation: elementRelation(items[from].card.element, items[to].card.element),
  }))

  const cards = items.map((item) => {
    const card = item.card
    if (companion) {
      const relation = elementRelation(card.element, companion.element)
      return { index: item.index, judged: true, state: dignityState(card.element, [companion.element]), neighbors: [{ companion: true, relation }] }
    }
    const list = neighbors[item.index].map((index) => ({ index, relation: elementRelation(card.element, items[index].card.element) }))
    const judged = list.length >= RULES.dignity.judgeMinNeighbors
    return {
      index: item.index,
      judged,
      state: judged ? dignityState(card.element, list.map((n) => items[n.index].card.element)) : null,
      neighbors: list,
    }
  })

  const counts = { well: 0, blocked: 0, mixed: 0, mediator: 0, neutral: 0 }
  for (const c of cards) if (c.state) counts[c.state] += 1
  return {
    cards,
    pairs,
    counts,
    blocked: cards.filter((c) => c.state === 'blocked').map((c) => c.index),
    companion: companion ? { slug: companion.slug, id: companion.id } : null,
  }
}

module.exports = { analyzeDignity, dignityState, elementRelation }
