const { QUESTION_DOMAINS, DECISION_YIELD_WORDS } = require('../../data/ruleConfig')

const hits = (text, keywords) => keywords.some((keyword) => text.includes(keyword))

// 問題命中的領域（2026-12-04 加入決策）：
// - 有決策詞時，「喜歡」這類詞不算其他領域（「喜歡的房子可以下訂嗎」不是感情）
// - 決策只在沒有命中其他領域時才算（「該不該繼續這份工作」仍是工作），所以不會改變既有題目的花色對照
function matchDomains(question) {
  const text = String(question || '')
  const isDecision = hits(text, QUESTION_DOMAINS.decision.keywords)
  const topics = Object.keys(QUESTION_DOMAINS).filter((domain) => {
    if (domain === 'decision') return false
    const { keywords } = QUESTION_DOMAINS[domain]
    return hits(text, isDecision ? keywords.filter((keyword) => !DECISION_YIELD_WORDS.includes(keyword)) : keywords)
  })
  if (topics.length > 0) return topics
  return isDecision ? ['decision'] : []
}

// 規則 7：問題領域對照。問題沒有命中任何領域時回傳 null
function analyzeQuestion({ question, items }) {
  const domains = matchDomains(question)

  if (domains.length === 0) {
    return null
  }

  const expectedSuits = [...new Set(domains.flatMap((domain) => QUESTION_DOMAINS[domain].suits))]
  const minors = items.filter((item) => item.profile.kind !== 'major')

  if (minors.length === 0) {
    return { domains, expectedSuits, alignment: 'noMinor', topSuits: [], evidence: [] }
  }

  const suitCounts = {}
  minors.forEach((item) => {
    suitCounts[item.profile.suit] = (suitCounts[item.profile.suit] || 0) + 1
  })
  const maxCount = Math.max(...Object.values(suitCounts))
  const topSuits = Object.keys(suitCounts).filter((suit) => suitCounts[suit] === maxCount)

  // 「對焦」要求張數最多的花色全都落在該領域內。
  // 若與其他花色並列最多，代表牌面同時從別的角度切入，降級為「部分回應」。
  let alignment = 'mismatch'
  if (topSuits.every((suit) => expectedSuits.includes(suit))) {
    alignment = 'aligned'
  } else if (expectedSuits.some((suit) => suitCounts[suit])) {
    alignment = 'partial'
  }

  // 對焦或部分時，依據是對應花色的牌；偏離時，依據是牌面實際最多的花色
  const evidenceSuits = alignment === 'mismatch' ? topSuits : expectedSuits
  const evidence = minors.filter((item) => evidenceSuits.includes(item.profile.suit)).map((item) => item.index)

  return { domains, expectedSuits, alignment, topSuits, evidence }
}

module.exports = {
  analyzeQuestion,
  matchDomains,
}
