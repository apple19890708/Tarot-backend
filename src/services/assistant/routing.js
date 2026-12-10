// v32 小助手：依題型挑模型（2026-12-10 協調，使用者要回答更精確、更有條理）。
// 需要整理、比較、歸納的題目改用較強的模型（ASSISTANT_STRONG_MODEL，預設 Haiku 5.5）；其他維持 DeepSeek（便宜）。
// 規則只看這一則問題的文字和畫面脈絡，不呼叫 AI；同一則重新產生、自動上網查都用同一個結果。
//
// 整理型：
//   1. 明講要整理或比較：整理、歸納、總結、摘要、懶人包、比一比、相比、對比、差別、差異、有什麼不同。
//      不用單獨的「比較」：中文常當副詞（「哪個牌陣比較準」「比較好」），會把簡單的問題送去貴的模型。
//      不用「分析」：「AI 深度分析在哪裡」是功能問答。
//   2. 問一批新聞：有「新聞、消息、頭條、時事」，又問「重點、大新聞、大事、哪些、有什麼、焦點」（「今天有什麼大新聞」）。
//      「新聞頁在哪裡」「這則新聞是什麼意思」不算。
//   3. 在財經新聞頁（畫面脈絡附了新聞，而且這個帳號看得到）問「哪些、重點、大事、焦點、有什麼新聞」：
//      「跟 AI 有關的有哪些」沒寫「新聞」兩個字也算。單獨的「有什麼」不算（「這個按鈕有什麼用」）。
//      沒有股市權限的帳號看不到新聞，不套用（2026-12-10 審查：不然送 refs.news 就能換到較貴的模型）。
//   「摘要」後面接「在哪、怎麼、是什麼」的是功能問答（「摘要在哪裡看」），不算。
const { ASSISTANT_MODEL, ASSISTANT_FALLBACK_MODEL, ASSISTANT_STRONG_MODEL } = require('./config')

const SYNTHESIS = /整理|歸納|總結|摘要(?!在|怎|是)|懶人包|比一比|比較一下|做比較|相比|對比|差別|差異|有什麼不同|有何不同|不同在哪/
const NEWS_WORDS = /新聞|消息|頭條|時事/
const NEWS_ASKS = /重點|大新聞|大事|重大|哪些|有什麼|焦點/
const PAGE_ASKS = /哪些|重點|大事|焦點|有什麼(?:新聞|消息|大|重要|值得)/

/** 這一則是不是整理型的題目。newsVisible：這個帳號看得到財經新聞（有股市權限） */
function isSynthesisQuestion(question, context = null, newsVisible = true) {
  const text = String(question || '')
  if (SYNTHESIS.test(text)) return true
  if (NEWS_WORDS.test(text) && NEWS_ASKS.test(text)) return true
  return Boolean(newsVisible && context?.refs?.news) && PAGE_ASKS.test(text)
}

/**
 * 回傳 { tier, model, fallback }：
 *   strong：較強的模型，出錯時改用 DeepSeek；standard：DeepSeek，出錯時改用備援（Haiku）。
 * 兩個模型設成同一個時（環境變數）就是不分流
 */
function pickAssistantModel({ question, context = null, newsVisible = true, models = {} } = {}) {
  const standard = models.standard || ASSISTANT_MODEL
  const strong = models.strong || ASSISTANT_STRONG_MODEL
  const fallback = models.fallback || ASSISTANT_FALLBACK_MODEL
  if (strong !== standard && isSynthesisQuestion(question, context, newsVisible)) return { tier: 'strong', model: strong, fallback: standard }
  return { tier: 'standard', model: standard, fallback }
}

module.exports = { isSynthesisQuestion, pickAssistantModel }
