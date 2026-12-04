// 問題類型 → 主題牌（3-5 L8）。使用者有選就用選的；沒選就看問題關鍵詞（命中最多的類型，同分照 DOMAIN_ORDER）。
// 小牌陣只標出主題牌有沒有出現、在哪一張；大藍圖（階段 5）再讀它的宮位與距離。
const { LENORMAND_DOMAINS, DOMAIN_ORDER, DOMAIN_EXCLUDE_WORDS, DECISION_YIELD_WORDS } = require('../../../data/lenormand/ruleConfig')

const hitsOf = (text, keywords) => keywords.filter((keyword) => text.includes(keyword)).length

function resolveDomain({ selected = null, question = '' }) {
  let key = null
  let source = 'none'
  if (selected) {
    key = selected
    source = 'selected'
  } else {
    // 先拿掉含有關鍵字、但意思不同的詞（「可愛」不是感情）
    const text = DOMAIN_EXCLUDE_WORDS.reduce((source, word) => source.split(word).join(' '), String(question || ''))
    // 有決策的關鍵詞時，「喜歡」這類詞不算分（「喜歡的房子可以下訂嗎」不是感情）
    const isDecision = hitsOf(text, LENORMAND_DOMAINS.decision.keywords) > 0
    let best = 0
    for (const candidate of DOMAIN_ORDER) {
      const keywords = LENORMAND_DOMAINS[candidate].keywords
      const raw = hitsOf(text, isDecision ? keywords.filter((keyword) => !DECISION_YIELD_WORDS.includes(keyword)) : keywords)
      // 決策最多 1 分：和主題同分時主題優先（「該不該繼續要不要告白」仍是感情）
      const hits = candidate === 'decision' ? Math.min(raw, 1) : raw
      if (hits > best) {
        best = hits
        key = candidate
      }
    }
    if (key) source = 'keywords'
  }
  const domain = key ? LENORMAND_DOMAINS[key] : null
  return { key, label: domain ? domain.label : null, source, themeCardId: domain ? domain.themeCardId : null }
}

function analyzeDomain({ items, selected, question }) {
  const domain = resolveDomain({ selected, question })
  const themeItem = domain.themeCardId ? items.find((item) => item.card.id === domain.themeCardId) : null
  return { ...domain, themeIndex: themeItem ? themeItem.index : null }
}

module.exports = { analyzeDomain, resolveDomain }
