// v32 AI 小助手的設定與上限（詳見 doc/v32-ai-assistant-plan.md 2-5、2-6、2-10、第四節）。
// 調整上限改這裡；費用相關的兩個預算用環境變數調整（不用改程式）。

// 模型（D3，2026-12-09 使用者：「那預設幫我改成 DeepSeek V4.1 Flash 1017」）：每百萬 token 約 0.02／0.20 美元。
// 備援：DeepSeek 所有服務商都不能用時才改用 Haiku 5.5（OpenRouter 的 models 清單依序嘗試）。摘要（D4）也用同一組
const ASSISTANT_MODEL = process.env.OPENROUTER_ASSISTANT_MODEL || 'deepseek/deepseek-v4.1-flash-1017'
const ASSISTANT_FALLBACK_MODEL = process.env.OPENROUTER_ASSISTANT_FALLBACK_MODEL || 'anthropic/claude-haiku-5.5'
// 較強的模型（Haiku 5.5，每百萬 token 0.10／0.50，DeepSeek 的 5 倍／2.5 倍），它出錯時改用 DeepSeek。
// 2026-12-10 起只用在「指著前面回答的追問」與「解讀本人的占卜紀錄」（20 題比較後調整，見 routing.js）；
// 原本的整理型（新聞重點、整理、比較）改回 DeepSeek。環境變數名稱沿用，設成和 ASSISTANT_MODEL 一樣就是不分流
const ASSISTANT_STRONG_MODEL = process.env.OPENROUTER_ASSISTANT_STRONG_MODEL || 'anthropic/claude-haiku-5.5'
// 每百萬 token 的單價（美元），只用來估「中途停止時沒跑完那一輪」的費用（OpenRouter 不回報）；
// 實際花費照 OpenRouter 回報的 cost 記。不在表裡的模型用最貴的那組估（寧可多算，月預算是保險）
const ASSISTANT_PRICES = Object.freeze({
  'deepseek/deepseek-v4.1-flash-1017': Object.freeze({ input: 0.02, output: 0.2 }),
  'anthropic/claude-haiku-5.5': Object.freeze({ input: 0.1, output: 0.5 }),
})
function priceOf(model) {
  if (ASSISTANT_PRICES[model]) return ASSISTANT_PRICES[model]
  const all = Object.values(ASSISTANT_PRICES)
  return { input: Math.max(...all.map((price) => price.input)), output: Math.max(...all.map((price) => price.output)) }
}
// OpenRouter 的服務商設定（provider routing）：只用不保存、不拿去訓練的服務商，同一個模型有多家時挑最便宜的
const ASSISTANT_PROVIDER = Object.freeze({ data_collection: 'deny', sort: 'price' })

const LIMITS = Object.freeze({
  // 每日次數（D2）：固定答案與共用快取命中的不算
  dailyMessages: 30,
  dailySearches: 5,
  // 單則問題的字數（2-5）
  contentMax: 1000,
  // 存下來的回答最多幾字（max_tokens 1500 大約到不了，只是保險）
  answerMax: 8000,
  // 每次送給 AI 的內容（2-5）：最近的原文約 8k token，加上系統提示、摘要、畫面脈絡約 12k
  recentTokens: 8000,
  contextChars: 2500,
  // 附上紀錄或手冊案例時，「當時的 AI 解讀」另外放進畫面脈絡的上限（字）。中文約 1 字 1 token，
  // 總共多 3～4k token；DeepSeek 每則多不到 US$0.0001（2026-12-09 協調：使用者附了紀錄，回答要針對紀錄的內容）
  narrationChars: 4000,
  // 財經新聞頁（2026-12-10）：篩選、各主題則數、重要的 12 則＋其他最新 5 則（一則約 80～110 字，含熱度）。
  // 另外算，不和頁面其他內容搶。2000 → 2600：審查實測標題約 50 字時約 2,100 字，最後幾行會被截掉
  newsContextChars: 2600,
  // getMyRecord 的結果上限（含解讀段落；其他工具照 toolResultChars）
  recordToolChars: 5000,
  summaryChars: 1200,
  // 聊天室上限（2-5）：60 則或累計約 300k token 就不能再送；50 則或 250k 先提示
  conversationMessages: 60,
  conversationTokens: 300_000,
  nearMessages: 50,
  nearTokens: 250_000,
  // 保存（D6）：每人最多 200 個聊天室，超過刪最舊的未釘選聊天室；釘選最多 20 個
  conversationsPerUser: 200,
  pinnedPerUser: 20,
  titleMax: 40,
  // 回饋（2026-12-10）：文字最多 500 字；每人最多保留 1000 則（防止灌資料）
  feedbackCommentMax: 500,
  feedbackPerUser: 1000,
  // 回饋保存天數（最後一次送出起算；刪聊天室、刪帳號時一起刪）
  feedbackKeepDays: 180,
  // 工具（2-3）：每則回答最多呼叫 4 次，每個結果截到 2,000 字
  toolCalls: 4,
  toolResultChars: 2000,
  // 回答長度與思考量（2-10 第 5 項）。max_tokens 也包含推理：
  //   2026-12-09 排查（S8）：備援 Haiku 的推理至少要 1024，原本 1500 只剩約 470 給回答，容易被截斷 → 放寬到 2500。
  //   2026-12-10 effort 從 low 調成 medium（使用者：「effort 也拉高一點」）：推理變多，上限再放寬到 4000；
  //   同日真實 AI 驗證：Haiku 5.5 列 8 則新聞時推理 2,602、輸出共 3,432，離 4000 只剩約 600 → 放寬到 5000。
  //   DeepSeek 在 medium 的推理只有 6～82 token。回答長短由系統提示控制，上限只是天花板，實際只算產生的
  maxTokens: 5000,
  effort: 'medium',
  // 摘要（D4）：600 字以內的摘要＋推理（S2：原本 800 會被推理吃光、一個字都沒寫出來）。
  // 摘要只是壓縮，維持 low：推理少、1500 夠用（和 S2 修正後實測過的設定一樣）
  summaryMaxTokens: 1500,
  summaryEffort: 'low',
  // 上網搜尋（2-4、D5）：一次搜尋、最多 3 筆結果
  searchResults: 3,
  // 公開內容的共用答案快取（2-10 第 6 項）
  cacheDays: 7,
  cacheQuestionMax: 80,
})

// 月預算（D10）：全站 US$5、每人 US$1；用 MarketAiUsage 的 cost 加總（當月、台灣時間）
function readBudgets(env = process.env) {
  const number = (raw, fallback) => {
    const value = Number(raw)
    return raw !== undefined && raw !== '' && Number.isFinite(value) && value >= 0 ? value : fallback
  }
  return { site: number(env.ASSISTANT_MONTHLY_BUDGET_USD, 5), user: number(env.ASSISTANT_USER_MONTHLY_BUDGET_USD, 1) }
}

module.exports = { ASSISTANT_MODEL, ASSISTANT_FALLBACK_MODEL, ASSISTANT_STRONG_MODEL, ASSISTANT_PROVIDER, ASSISTANT_PRICES, priceOf, LIMITS, readBudgets }
