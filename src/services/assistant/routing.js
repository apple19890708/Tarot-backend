// v32 AI 小助手的模型分流（2026-12-10）：預設全部用 DeepSeek，只有兩種題目改用較強的模型（Haiku）。
// 規則只看這一則問題的文字、聊天室有沒有前面的對話、畫面有沒有附上本人的紀錄，不呼叫 AI；
// 同一則重新產生、自動上網查都用同一個結果。
//
// 依據：2026-12-10 用同一份資料比 20 題（doc/v32-ai-assistant-plan.md 2-12）。新聞整理、功能問答、名詞、邊界題
// DeepSeek 和 Haiku 一樣好，費用約 1/8；DeepSeek 出錯的只有下面兩類，所以只有這兩類改用 Haiku。
// （之前的「整理、比較、新聞重點用 Haiku」拿掉：那幾類 DeepSeek 夠用。）
//
// 1. 追問：聊天室裡已經有前面的對話，而且問題指著前面的回答。
//    算：「後面幾條跟股市無關吧」「第二條為什麼重要」「你剛剛說的受阻是什麼」「上面那幾則」「那則呢」
//    不算：第一則就寫「前面的牌陣」（沒有前面的對話）；「上一次托特占卜」（是紀錄，見第 2 類）。
//    已知會多算：追問裡的「後面怎麼發展」「前面的位置」也會改用 Haiku（寧可多花一點，見測試的反例清單）
// 2. 解讀本人的占卜紀錄：
//    a. 畫面附了一筆本人的紀錄（後端查得到的才算；別人的或查不到的不算），而且不是功能問題；
//    b. 問題講到自己的占卜或紀錄（「我上一次的托特占卜」「我那次抽到的聖杯三」），而且是在問意思、重點或結果（「看起來會在一起嗎」）。
//    不算：「我的托特紀錄要去哪裡看」「怎麼刪掉我的紀錄」（功能問題）；「我想學托特」（沒有問意思）；
//          剛抽、還沒保存的結果（draw）照舊用 DeepSeek：那裡多半是問標示的意思，名詞題 DeepSeek 夠用
const { ASSISTANT_MODEL, ASSISTANT_FALLBACK_MODEL, ASSISTANT_STRONG_MODEL } = require('./config')

// 指著前面回答的說法
const REFERS_BACK =
  /剛剛|剛才|上面|前面|後面|上一則|上一個回答|你(?:說|講|提到|列|寫|剛)|那幾[條則個項點]|這幾[條則項點]|那[條則]|第[一二三四五六七八九十\d]+[條則項點]|最後(?:那|一|幾)[條則項點個]?/
// 自己的占卜或紀錄
const OWN_READING = /我(?:的|上一?次|最近一次|之前|那次|剛剛|剛才)?[^，。？?！!\s]{0,6}(?:占卜|紀錄|抽到|抽的|牌陣|組牌|塔羅|托特|雷諾曼)/
// 問意思、重點、為什麼，或問結果（「看起來我們會在一起嗎」：最容易被下結論的一種，2026-12-10 補）
const ASKS_MEANING = /重點|意思|代表|怎麼看|怎麼解|為什麼|說了什麼|講什麼|在講|解釋|說明|是好是壞|好不好|哪幾張|抽到什麼|會不會|有沒有機會|看起來|結果|準不準|會(?:在一起|成功|順利|復合|好轉|變好)/
// 功能問題（在哪、怎麼存、刪除…）
const FUNCTION_ASK = /在哪|去哪|哪裡看|怎麼存|保存|存起來|刪除|刪掉|怎麼刪|找不到|匯出|下載/

/** 追問：聊天室有前面的對話（hasHistory），問題又指著前面的回答 */
function isFollowUpQuestion(question, hasHistory) {
  return Boolean(hasHistory) && REFERS_BACK.test(String(question || ''))
}

/** 解讀本人的占卜紀錄：畫面附了查得到的本人紀錄（hasOwnRecord），或問題問自己占卜的意思；功能問題不算 */
function isOwnRecordQuestion(question, hasOwnRecord) {
  const text = String(question || '')
  if (FUNCTION_ASK.test(text)) return false
  if (hasOwnRecord) return true
  return OWN_READING.test(text) && ASKS_MEANING.test(text)
}

/**
 * 回傳 { tier, model, fallback, reason }：
 *   strong：較強的模型，出錯時改用 DeepSeek；standard：DeepSeek，出錯時改用備援（Haiku）。
 *   reason：'followUp' | 'ownRecord' | null（測試用）
 * 兩個模型設成同一個時（環境變數，或評測腳本強制同一個模型）就是不分流
 */
function pickAssistantModel({ question, hasHistory = false, hasOwnRecord = false, models = {} } = {}) {
  const standard = models.standard || ASSISTANT_MODEL
  const strong = models.strong || ASSISTANT_STRONG_MODEL
  const fallback = models.fallback || ASSISTANT_FALLBACK_MODEL
  const reason = isFollowUpQuestion(question, hasHistory) ? 'followUp' : isOwnRecordQuestion(question, hasOwnRecord) ? 'ownRecord' : null
  if (strong !== standard && reason) return { tier: 'strong', model: strong, fallback: standard, reason }
  return { tier: 'standard', model: standard, fallback, reason: null }
}

module.exports = { isFollowUpQuestion, isOwnRecordQuestion, pickAssistantModel }
