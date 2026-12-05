// 規則 T5：生命之樹（v30 3-3-5、3-7）。
// - 小牌落在質點上（數字牌是 1～10，宮廷牌照附錄 C），大牌是兩個質點之間的路徑。
// - 柱、層、四界的分布只看小牌（大牌是路徑，橫跨兩個質點）。
// - 連通：大牌路徑兩端的質點都有小牌落在上面。
// - 連成一條線：抽到的大牌路徑首尾相接（共用一個質點），至少 chainMinPaths 條。
// - 走向（leaning）：小牌偏在樹的上半部或下半部；中柱空著（emptyCenter）：兩側柱都有牌、平衡柱幾乎沒有（2026-12-04）。
const { sephirahByNumber, pathByNumber, PILLARS, TIERS, WORLDS } = require('../../../data/thoth/treeOfLife')
const { RULES } = require('../../../data/thoth/ruleConfig')

function countBy(list, keys, keyOf) {
  const counts = Object.fromEntries(keys.map((key) => [key, 0]))
  for (const x of list) counts[keyOf(x)] += 1
  return counts
}

function dominantOf(counts, total) {
  const { dominantMin, dominantRatio } = RULES.tree
  const top = Object.keys(counts).filter((key) => counts[key] >= dominantMin && counts[key] > total * dominantRatio)
  return top.length === 1 ? top[0] : null
}

// 大牌路徑串成的線：路徑當邊、質點當點，取連通的部分。要幾條才算隨牌數放大
function chainsOf(paths, total) {
  const need = Math.max(RULES.tree.chainMinPaths, Math.ceil(total * RULES.tree.chainRatio))
  const seen = new Set()
  const chains = []
  for (const start of paths) {
    if (seen.has(start.index)) continue
    const group = [start]
    seen.add(start.index)
    for (let k = 0; k < group.length; k += 1) {
      const p = group[k]
      for (const q of paths) {
        if (seen.has(q.index)) continue
        if ([q.from, q.to].some((s) => s === p.from || s === p.to)) {
          seen.add(q.index)
          group.push(q)
        }
      }
    }
    if (group.length >= need) {
      chains.push({
        indexes: group.map((p) => p.index).sort((a, b) => a - b),
        sephiroth: [...new Set(group.flatMap((p) => [p.from, p.to]))].sort((a, b) => a - b),
      })
    }
  }
  return chains
}

function analyzeTree({ items }) {
  const minors = items.filter((item) => item.card.arcana === 'minor')
  const majors = items.filter((item) => item.card.arcana === 'major')

  const bySephirah = new Map()
  for (const item of minors) {
    const n = item.card.sephirah
    if (!bySephirah.has(n)) bySephirah.set(n, [])
    bySephirah.get(n).push(item.index)
  }
  const sephiroth = [...bySephirah.entries()].sort((a, b) => a[0] - b[0]).map(([number, indexes]) => ({ number, indexes }))
  const lit = new Set(bySephirah.keys())

  const pillars = countBy(minors, Object.keys(PILLARS), (item) => sephirahByNumber[item.card.sephirah].pillar)
  const tiers = countBy(minors, Object.keys(TIERS), (item) => sephirahByNumber[item.card.sephirah].tier)
  const worlds = countBy(minors, Object.keys(WORLDS), (item) => item.card.suit)

  const paths = majors.map((item) => {
    const { number, from, to } = pathByNumber[item.card.path]
    const litEnds = [from, to].filter((s) => lit.has(s))
    return { index: item.index, number, from, to, litEnds, connected: litEnds.length === 2 }
  })

  // 樹的走向：上半部（1～6，理念與意志）還是下半部（7～10，情感、習慣與現實）
  const { halfMin, upperRatio, lowerRatio, sideMin, centerMaxRatio } = RULES.tree
  const upper = minors.filter((item) => item.card.sephirah <= 6).length
  const lower = minors.length - upper
  let leaning = null
  if (upper >= halfMin && upper > minors.length * upperRatio) leaning = 'upper'
  else if (lower >= halfMin && lower > minors.length * lowerRatio) leaning = 'lower'
  // 中柱空著：兩側都在用力，中間缺一個調和的核心
  const emptyCenter = pillars.mercy >= sideMin && pillars.severity >= sideMin && pillars.balance <= minors.length * centerMaxRatio

  return {
    minorCount: minors.length,
    leaning,
    emptyCenter,
    sephiroth,
    pillars,
    tiers,
    worlds,
    dominantPillar: dominantOf(pillars, minors.length),
    dominantTier: dominantOf(tiers, minors.length),
    dominantWorld: dominantOf(worlds, minors.length),
    paths,
    connected: paths.filter((p) => p.connected).map((p) => p.index),
    chains: chainsOf(paths, items.length),
  }
}

module.exports = { analyzeTree }
