// v32 小助手共用快取（計畫書 2-10 第 6 項、D11）的判斷：哪些問題、答案可以存 7 天給別人用。
// 2026-12-09 排查（使用者：「照建議修完」）：
//   - 系統提示有現在時間，AI 可能自己推算當下的旬牌、逆行、月相，存 7 天就過時 → 問題或答案講到時間、日期、星空的都不存
//   - key 加內容版本（提示詞、功能說明、名詞、手冊、模型的雜湊）：改了內容，舊答案自動不再命中，不用等 7 天
const crypto = require('crypto')
const { normalizeQuestion } = require('./knowledge')

// 講到「現在」或某段時間：答案隔天、下週就可能過時（例：「這週的旬牌是哪張」「下個月水星逆行嗎」）
const TIME_WORDS =
  /今天|今日|今晚|今早|明天|後天|昨天|前天|現在|目前|最新|最近|剛剛|本週|本周|這週|這周|這禮拜|下週|下周|下禮拜|上週|上周|本月|這個月|下個月|上個月|今年|明年|去年|本季|這季|下一季/
// 星空會變的主題：旬牌、逆行、停滯、月相、今日星空（就算沒寫時間詞，AI 也可能用系統提示的現在時間推算）
const SKY_WORDS = /旬牌|逆行|水逆|停滯|月相|新月|滿月|上弦|下弦|星空/
// 具體日期與星期（「12 月 9 日」「2026-12-09」「12/9」「星期三」）
const DATE_PATTERN = /\d{1,4}\s*年\s*\d{1,2}\s*月|\d{1,2}\s*月\s*\d{1,2}\s*[日號]|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\b\d{1,2}\/\d{1,2}\b|星期[一二三四五六日天]|禮拜[一二三四五六日天]|週[一二三四五六日]/
// 個人資訊（N6）：email、電話（8 位以上數字或 09xx-xxx-xxx）、身分證字號。人名分辨不出來，隱私權政策另外寫明
const PERSONAL_PATTERN = /[\w.+-]+@[\w-]+\.[\w.-]+|\d{8,}|09\d{2}[-\s]?\d{3}[-\s]?\d{3}|[A-Z][12]\d{8}/i
// 答案裡的時間詞只看明確指「當下」的（「目前」「最近」在功能說明裡很常見，不算）
const ANSWER_TIME_WORDS = /今天|今日|今晚|明天|昨天|本週|本周|這週|這周|下週|下周|本月|這個月|下個月/

// 問題可以用共用快取（讀或寫）：沒有時間詞、星空主題、日期
function questionCacheable(question) {
  const text = String(question || '')
  return !TIME_WORDS.test(text) && !SKY_WORDS.test(text) && !DATE_PATTERN.test(text) && !PERSONAL_PATTERN.test(text)
}

// 答案可以存進共用快取：沒有日期、當下的時間詞、星空主題
function answerCacheable(answer) {
  const text = String(answer || '')
  return !ANSWER_TIME_WORDS.test(text) && !SKY_WORDS.test(text) && !DATE_PATTERN.test(text) && !PERSONAL_PATTERN.test(text)
}

// 內容版本：任何一段變了，雜湊就不同（只算一次）
function contentVersion(parts) {
  const hash = crypto.createHash('sha256')
  for (const part of parts) hash.update(typeof part === 'string' ? part : JSON.stringify(part ?? null)).update('\u0000')
  return hash.digest('hex').slice(0, 16)
}

const cacheKey = (question, scope, version = '') => crypto.createHash('sha256').update(`v2|${version}|${normalizeQuestion(question)}|${scope}`).digest('hex')

module.exports = { TIME_WORDS, SKY_WORDS, DATE_PATTERN, PERSONAL_PATTERN, questionCacheable, answerCacheable, contentVersion, cacheKey }
