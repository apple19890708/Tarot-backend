// 規則 T8：本命旬（v30 3-4、3-7）。有填出生日期時（前端只送換算後的旬編號，D6），
// 標出抽到的牌和本命的關係：
//   decan    本命旬的數字牌
//   sign     本命星座的星座大牌
//   court    本命旬落在範圍裡的宮廷牌（騎士、女王、王子）
//   quadrant 本命象限的王牌與公主（D7，優先順序最低）
// 交界日另帶相鄰旬（birth.alt），兩旬都比對，結果標 viaAlt。
const { decanContext } = require('../../../lib/astro/sky')

const KIND_PRIORITY = { decan: 1, sign: 1, court: 1, quadrant: 3 }

function matchesFor(items, ctx, viaAlt) {
  const matches = []
  for (const { card, index } of items) {
    const a = card.astrology
    if (card.slug === ctx.decanCard) matches.push({ kind: 'decan', index, decan: ctx.decan, viaAlt })
    if (a.kind === 'sign' && a.sign === ctx.sign) matches.push({ kind: 'sign', index, decan: ctx.decan, viaAlt })
    if (card.slug === ctx.court) matches.push({ kind: 'court', index, decan: ctx.decan, viaAlt })
    if (ctx.quadrantCards.includes(card.slug)) matches.push({ kind: 'quadrant', index, decan: ctx.decan, viaAlt })
  }
  return matches
}

function analyzeBirth({ items, birth = null }) {
  if (!birth) return null
  const main = decanContext(birth.decan)
  const alt = birth.alt === null || birth.alt === undefined ? null : decanContext(birth.alt)
  const all = [...matchesFor(items, main, false), ...(alt ? matchesFor(items, alt, true) : [])]
  // 同一張牌、同一種連結在兩旬都成立時只留主旬那筆（例如兩旬同星座）
  const seen = new Set()
  const matches = all
    .filter((m) => {
      const key = `${m.kind}:${m.index}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .map((m) => ({ ...m, priority: KIND_PRIORITY[m.kind] }))
  return { main, alt, matches }
}

module.exports = { analyzeBirth }
