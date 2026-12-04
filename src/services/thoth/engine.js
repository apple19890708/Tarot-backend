// 托特規則引擎（v30 3-7）：整合 T1～T9，只產生結構化結果，不產生文字（文字在 formatter.js）。
// 規則一條一檔，放在 rules/；門檻與字典在 src/data/thoth/ruleConfig.js。
const { QUESTION_DOMAINS } = require('../../data/ruleConfig')
const { DOMAIN_ASPECTS } = require('../../data/thoth/ruleConfig')
const { matchDomains } = require('../rules/questionRules')
const { analyzeQuestionType } = require('../rules/questionType')
const { analyzeDignity } = require('./rules/dignity')
const { analyzeElements } = require('./rules/elements')
const { analyzeAstrology } = require('./rules/astrology')
const { analyzeAspects } = require('./rules/aspects')
const { analyzeTree } = require('./rules/tree')
const { analyzeCourts } = require('./rules/courts')
const { analyzeSky } = require('./rules/sky')
const { analyzeBirth } = require('./rules/birth')
const { analyzeSpreadRules } = require('./rules/spreadRules')

// 問題類型沿用塔羅（不開放股市）：使用者有選就用選的，沒選看關鍵詞（塔羅的 matchDomains，命中多個時取第一個）。
// 類型只決定牌義顯示哪一個面向（DOMAIN_ASPECTS）
function resolveQuestion({ question, domain }) {
  let key = domain || null
  let source = key ? 'selected' : 'none'
  if (!key) {
    key = matchDomains(question)[0] || null
    if (key) source = 'keywords'
  }
  const { kinds } = analyzeQuestionType({ question, domain: key })
  return { domain: key, label: key ? QUESTION_DOMAINS[key].label : null, source, aspect: DOMAIN_ASPECTS[key] || 'core', kinds }
}

/**
 * @param items [{ index, card, position }]
 * @param spread 牌陣
 * @param sky skyAt(抽牌時間) 的結果
 * @param birth { decan, alt } 或 null
 * @param companion 單張牌陣的今日旬牌 card
 */
function analyzeThoth({ items, spread, question = '', domain = null, sky, birth = null, companion = null }) {
  const dignity = analyzeDignity({ items, spread, companion })
  return {
    question: resolveQuestion({ question, domain }),
    dignity,
    elements: analyzeElements({ items, spread }),
    astrology: analyzeAstrology({ items }),
    aspects: analyzeAspects({ items }),
    tree: analyzeTree({ items }),
    courts: analyzeCourts({ items, birth }),
    sky: analyzeSky({ items, sky }),
    birth: analyzeBirth({ items, birth }),
    spread: analyzeSpreadRules({ items, spread, dignity }),
  }
}

module.exports = { analyzeThoth, resolveQuestion }
