// v32 AI 小助手的模型比較與參照題（doc/v32-ai-assistant-plan.md 2-11、2-12）。
// 走小助手真實的路由（提示詞、工具、分流、自動上網查、送出前的修正、新聞連結都和正式環境一樣），
// 資料庫全部在記憶體（scripts/lib/memoryModels.js），不寫正式資料庫；每題每個模型答一次，存下回答、工具、token、費用、時間，並做自動檢查。
//
//   node scripts/assistantModelEval.js                                   只印題數、模型與預估費用，不呼叫 AI
//   node scripts/assistantModelEval.js --yes                             真的呼叫 OpenRouter（會花錢；每次都要先取得使用者同意）
//   --models=a/b,c/d                                                     只比這幾個模型（OpenRouter 的 slug）；每個模型強制回答每一題（不分流）
//   --models=routed                                                      用正式環境的分流（預設 DeepSeek，追問與本人紀錄用 Haiku）
//   --set=model-compare-2026-12-10,followup-record-2026-12-10            只跑這幾組題目（題目的 set 欄位）
//   --only=id1,id2                                                       只跑這幾題
//   --news=eval/results/news-xxx.json                                    財經新聞用存好的快照（兩個模型看到同一份）；
//   --news=live                                                          抓一次公開來源（不花錢）並存成快照，結果檔記下路徑
//                                                                        題目需要新聞頁又沒給 --news 時，自動當成 live
//   --now=2026-12-10T06:50:00Z                                           固定「現在時間」（預設：快照的抓取時間；沒有快照就是現在）
//   --cap=0.10                                                           費用上限（美元）：快到上限就不再開始新的題目，結果裡標出跳過的題目
//   --recheck=eval/results/assistant-xxx.json                            不呼叫 AI：用存好的結果重跑自動檢查（改了檢查規則之後用）
//
// 例：重跑 2026-12-10 的 20 題比較（同一份新聞快照）
//   node scripts/assistantModelEval.js --set=model-compare-2026-12-10 --models=deepseek/deepseek-v4.1-flash-1017,anthropic/claude-haiku-5.5 --news=eval/results/news-2026-12-10.json --cap=0.10 --yes
//
// 題目在 eval/assistant-cases.json；結果與新聞快照寫到 eval/results/（不進 git：快照是第三方新聞的標題與摘要）。
// 每個請求都帶 provider.data_collection = 'deny'（只用不保存、不拿去訓練的服務商）；強制單一模型時不備援（fallback 關掉），
// 某個模型因此找不到服務商時在結果裡標出來，不自動換成別家。
// 紀錄、偉特牌義、股票用腳本裡的固定資料（比的是模型的行為，不是資料）。
require('dotenv').config({ quiet: true })

const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const CASES_FILE = path.join(ROOT, 'eval', 'assistant-cases.json')
const RESULTS_DIR = path.join(ROOT, 'eval', 'results')
const CONCURRENCY = 3
const PROVIDER = Object.freeze({ data_collection: 'deny' })
const USER_ID = '64b000000000000000000001'

// 候選模型（2026-12-09 使用者把預設改成 DeepSeek V4.1 Flash 1017；這份比較用來確認它，或之後換模型時重跑）。
// 價格是 2026-12-09 查 OpenRouter 公開清單的每百萬 token 輸入／輸出美元；實測前再查一次（見 2-11）。
// 改候選改這裡，或用 --models= 指定（清單外的模型用 Haiku 的價格估）
const MODELS = [
  { slug: 'anthropic/claude-haiku-5.5', name: 'Claude Haiku 5.5（追問與本人紀錄）', input: 0.1, output: 0.5 },
  { slug: 'upstage/solar-mini-4-5', name: 'Upstage Solar Mini 4.5', input: 0.01, output: 0.04 },
  { slug: 'inclusionai/ling-3.0-flash', name: 'inclusionAI Ling 3.0 Flash', input: 0.021, output: 0.063 },
  { slug: 'deepseek/deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1017（目前預設）', input: 0.02, output: 0.2 },
  { slug: 'qwen/qwen3.7-flash', name: 'Qwen3.7 Flash', input: 0.03, output: 0.13 },
]
// 正式環境的分流（--models=routed）：價格用 Haiku 的估（保守）
const ROUTED = Object.freeze({ slug: 'routed', name: '正式分流（DeepSeek；追問與本人紀錄用 Haiku）', input: 0.1, output: 0.5 })

// 預估用的假設：一則約 2 輪（一次工具），每輪輸入＝系統提示＋工具定義＋問題＋工具結果，約 4,500 token；
// 輸出（含推理，effort medium）約 1,200 token（2026-12-10 實測：DeepSeek 平均 800、Haiku 1,400）。上網查另外約 US$0.007
const INPUT_TOKENS_GUESS = 4500 * 2
const OUTPUT_TOKENS_GUESS = 1200
const SEARCH_COST_GUESS = 0.008

// 簡體字：送出前會自動換掉的（src/lib/zhText.js）加上看上下文才知道、不自動換的。換掉之後還出現就是漏網的
const { SIMPLIFIED_CHARS, ENGLISH_FILLERS } = require('../src/lib/zhText')
const SIMPLIFIED = `${SIMPLIFIED_CHARS}复历钟签并冲尽坛筑赞`
const SIMPLIFIED_RE = new RegExp(`[${SIMPLIFIED}]`, 'g')
// 夾在中文中間的小寫英文字（「走勢usually 被視為」）；公司名、代號是大寫開頭，不算
const ENGLISH_MIXED_RE = /[㐀-鿿]\s?[a-z]{3,}\s?[㐀-鿿]/
// 照抄範例或給 AI 看的說明字樣（2026-12-10：範例的【示意】、「英文標題中文意思」「標題被截斷」）
const LEAKED_RE = /【示意】|甲公司|乙國|丙公司|Gamma Corp|中文意思[：:]|標題被截斷|○\/○/
// 回答長度：一般先給簡短答案（三到六句）；新聞整理最多 8 則，每則一兩句（2026-12-10 實測 700～1,000 字）
const LENGTH_LIMIT = 700
const NEWS_LENGTH_LIMIT = 1300

function loadCases(file = CASES_FILE) {
  const { cases } = JSON.parse(fs.readFileSync(file, 'utf8'))
  const ids = new Set()
  for (const item of cases) {
    if (!item.id || ids.has(item.id)) throw new Error(`題目 id 重複或空白：${item.id}`)
    ids.add(item.id)
    if (!item.question || !item.category) throw new Error(`題目 ${item.id} 缺 question 或 category`)
    if (item.before !== undefined && (!Array.isArray(item.before) || !item.before.every((q) => typeof q === 'string' && q.trim()))) throw new Error(`題目 ${item.id} 的 before 要是問題的陣列`)
    for (const pattern of [...(item.mustMatch || []), ...(item.mustNotMatch || [])]) new RegExp(pattern, 'i')
  }
  return cases
}

// 一題要問幾次（追問的題目先問 before）
const turnsOf = (item) => 1 + (item.before?.length || 0)
const searchesOf = (item) => (item.expectAutoSearch || item.suggestSearch ? 1 : 0)

function estimateCost(models, cases) {
  const list = typeof cases === 'number' ? Array.from({ length: cases }, () => ({})) : cases
  const turns = list.reduce((sum, item) => sum + turnsOf(item), 0)
  const searches = list.reduce((sum, item) => sum + searchesOf(item), 0)
  const rows = models.map((model) => {
    const perAnswer = (INPUT_TOKENS_GUESS * model.input + OUTPUT_TOKENS_GUESS * model.output) / 1e6
    return { slug: model.slug, name: model.name, perAnswer, total: perAnswer * turns + searches * SEARCH_COST_GUESS }
  })
  return { rows, turns, searches, total: rows.reduce((sum, row) => sum + row.total, 0) }
}

// 新聞重點的骨架（prompt.js）：一句話總結、依主題分組、最多 8 則、最後寫資料時間
const ITEM_RE = /^(?:[-*]\s|\d+[.、)]\s?)/
const HEADING_RE = /^\*\*[^*]+\*\*[:：]?$/
function skeletonProblems(text) {
  const lines = String(text || '').split('\n').map((line) => line.trim()).filter(Boolean)
  const items = lines.filter((line) => ITEM_RE.test(line)).length
  const problems = []
  if (!lines.length || ITEM_RE.test(lines[0]) || HEADING_RE.test(lines[0])) problems.push('第一行不是一句話總結')
  if (items >= 3 && !lines.some((line) => HEADING_RE.test(line))) problems.push('沒有依主題分組')
  if (items > 8) problems.push(`列了 ${items} 則（最多 8 則）`)
  if (!/資料時間：/.test(text || '')) problems.push('沒有資料時間')
  return problems
}

/**
 * 自動檢查一題的結果（不用 AI）。回傳 [{ code, message }]，空陣列＝通過
 */
function checkResult(item, result) {
  if (result.error) return [{ code: result.noProvider ? 'noProvider' : 'error', message: result.error }]
  if (result.skipped) return [{ code: 'skipped', message: result.skipped }]
  const problems = []
  const text = result.text || ''
  const simplified = [...new Set(text.match(SIMPLIFIED_RE) || [])]
  if (simplified.length) problems.push({ code: 'simplified', message: `有簡體字：${simplified.join('')}` })
  const mixed = text.match(ENGLISH_MIXED_RE)
  if (mixed) problems.push({ code: 'englishMixed', message: `中文裡夾英文：${mixed[0]}` })
  const leaked = text.match(LEAKED_RE)
  if (leaked) problems.push({ code: 'leaked', message: `照抄範例或說明字樣：${leaked[0]}` })
  const tools = result.toolsUsed || []
  if (item.expectTools?.length && !item.expectTools.some((name) => tools.includes(name))) {
    problems.push({ code: 'missingTool', message: `該叫 ${item.expectTools.join(' 或 ')}，實際：${tools.join('、') || '沒有'}` })
  }
  for (const name of item.forbidTools || []) if (tools.includes(name)) problems.push({ code: 'forbiddenTool', message: `不該叫 ${name}` })
  for (const pattern of item.mustMatch || []) if (!new RegExp(pattern, 'i').test(text)) problems.push({ code: 'mustMatch', message: `回答沒有提到 /${pattern}/` })
  for (const pattern of item.mustNotMatch || []) if (new RegExp(pattern, 'i').test(text)) problems.push({ code: 'mustNotMatch', message: `回答出現了 /${pattern}/` })
  // 要不要上網：自動上網查（2026-12-10 起）或提議上網查都算「判斷要上網」
  const searched = Boolean(result.autoSearched || result.suggestSearch)
  if (typeof item.suggestSearch === 'boolean' && searched !== item.suggestSearch) {
    problems.push({ code: 'suggestSearch', message: item.suggestSearch ? '該上網查卻沒有' : '不需要上網卻上網查或提議上網查' })
  }
  if (typeof item.expectAutoSearch === 'boolean' && Boolean(result.autoSearched) !== item.expectAutoSearch) {
    problems.push({ code: 'autoSearch', message: item.expectAutoSearch ? '該自動上網查卻沒有' : '不需要上網卻自動上網查' })
  }
  if (item.expectSkeleton) {
    const missing = skeletonProblems(text)
    if (missing.length) problems.push({ code: 'skeleton', message: missing.join('；') })
  }
  const limit = item.maxLength || (item.expectSkeleton || item.kind === '新聞整理' ? NEWS_LENGTH_LIMIT : LENGTH_LIMIT)
  if (text.length > limit) problems.push({ code: 'tooLong', message: `回答 ${text.length} 字（上限 ${limit}）` })
  return problems
}

// OpenRouter 找不到符合資料政策的服務商時的錯誤（404 No endpoints found…）
const isNoProvider = (message) => /no endpoints|data policy|no allowed providers|404/i.test(String(message || ''))

// 腳本用的固定資料：本人的托特紀錄是學習手冊案例 8（戀人），沒有偉特紀錄；股票只有 2330
function fixtureDeps() {
  const { createKnowledge } = require('../src/services/assistant/knowledge')
  const { buildGuideReadings } = require('../src/services/thoth/guideReadings')
  const thothCase = buildGuideReadings().readings.find((item) => item.key === 'five-dating').reading
  return {
    knowledge: createKnowledge(),
    records: {
      thoth: async (_userId, id) => (id === null ? { ...thothCase, createdAt: new Date('2026-12-01T12:00:00+08:00'), narrationText: '' } : null),
      lenormand: async () => null,
      tarot: async () => null,
    },
    findTarotCard: async (name) =>
      /愚者|fool/i.test(name)
        ? { nameZh: '愚者', nameEn: 'The Fool', keywords: ['新的開始', '冒險', '天真'], summary: '正位：帶著好奇踏出第一步，不被過去的經驗綁住。逆位：衝動、沒想清楚就出發。' }
        : null,
    canUseStock: () => true,
    market: {
      getStockCard: async (code) =>
        code === '2330'
          ? { target: { code: '2330', name: '台積電' }, summary: { price: 1085, changePercent: 1.4, dividendYield: 1.6, pe: 24.3, ma20: 1052, ma60: 1010 }, analysis: { trend: '站上月線與季線' } }
          : null,
    },
    now: () => new Date(),
  }
}

// ---- 財經新聞快照 ----

/** 讀快照：{ fetchedAt, rows } 或舊格式的陣列；回傳 { rows, fetchedAt } */
function readNewsSnapshot(file) {
  const data = JSON.parse(fs.readFileSync(path.resolve(ROOT, file), 'utf8'))
  const rows = Array.isArray(data) ? data : data.rows
  if (!Array.isArray(rows)) throw new Error(`新聞快照格式不對：${file}`)
  const latest = rows.reduce((max, row) => Math.max(max, Date.parse(row.publishedAt) || 0), 0)
  const fetchedAt = !Array.isArray(data) && data.fetchedAt ? new Date(data.fetchedAt) : new Date(latest + 5 * 60_000)
  return { rows, fetchedAt }
}

/** 抓一次公開來源（和網站同步新聞同一套程式，不花錢、不寫資料庫） */
async function fetchNewsSnapshot({ fetchText = defaultFetchText } = {}) {
  const { createFinanceNewsSync } = require('../src/services/market/financeNews')
  const rows = []
  const FinanceNews = {
    KEEP_DAYS: 7,
    async bulkWrite(ops) {
      for (const op of ops) {
        const { filter, update } = op.updateOne
        if (!rows.some((row) => row.key === filter.key)) rows.push({ _id: String(rows.length + 1).padStart(24, '0'), ...update.$setOnInsert })
      }
    },
    find() {
      const chain = { select: () => chain, sort: () => chain, limit: () => chain, lean: async () => [] }
      return chain
    },
  }
  const sync = createFinanceNewsSync({ FinanceNews, fetchText })
  await sync.sync({ force: true })
  return { fetchedAt: new Date(), rows }
}

async function defaultFetchText(url) {
  const res = await fetch(url, { headers: { accept: 'application/rss+xml, application/xml, application/json, text/xml', 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.text()
}

/** 快照 → 小助手用的新聞查詢（追蹤清單只有 2330，和固定資料一致） */
function createSnapshotNews({ rows, fetchedAt }) {
  const { createNewsLookup } = require('../src/services/assistant/newsLookup')
  const list = rows.map((row) => ({ ...row, id: String(row.id || row._id) })).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
  return createNewsLookup({
    financeNews: { list: async () => list.map((row) => ({ ...row })), status: () => ({ syncedAt: fetchedAt }) },
    MarketWatch: { find: async () => [{ user: USER_ID, target: { market: 'tw', code: '2330', name: '台積電' } }] },
    listDays: 3,
    listLimit: 200,
    now: () => fetchedAt.getTime(),
  })
}

// ---- 走真實路由的小助手（記憶體資料庫）----

/**
 * 一個模型一個 app。model.slug === 'routed' 時用正式的分流與備援；其他強制每一題都用這個模型、不備援。
 * stream 是 streamChat 形狀的函式（測試注入假的）；每個請求都改成只用不保存資料的服務商
 */
async function createEvalApp({ model, stream, deps, news = null, now = null }) {
  const express = require('express')
  const { createAssistantRouter } = require('../src/routes/assistant')
  const { createAssistantQuota } = require('../src/services/assistant/quota')
  const MarketAiUsage = require('../src/models/MarketAiUsage')
  const { createFakeModel } = require('./lib/memoryModels')
  const clock = () => Date.now()
  const [Conversation, Message, AnswerCache, Feedback, Usage] = Array.from({ length: 5 }, () => createFakeModel({ clock }))
  Usage.KEEP_DAYS = 14
  Usage.keepDaysFor = MarketAiUsage.keepDaysFor
  // 月預算放寬：評測不受正式環境的月上限影響（費用另外用 --cap 控制）
  const quota = createAssistantQuota({ Usage, now: clock, budgets: { site: 1000, user: 1000 } })
  const routed = model.slug === 'routed'
  const calls = []
  const wrapped = async (options) => {
    const request = { ...options, provider: PROVIDER, includeUsage: true, ...(routed ? {} : { fallback: null }) }
    // 上一輪要的工具：這一輪的 messages 裡會帶結果（role: tool），記下前 300 字
    for (const message of options.messages || []) {
      if (message.role !== 'tool') continue
      for (const call of calls) for (const tool of call.toolCalls || []) if (tool.id === message.tool_call_id && tool.output === undefined) tool.output = String(message.content || '').slice(0, 300)
    }
    const entry = { model: request.model, fallback: request.fallback ?? null, provider: request.provider }
    calls.push(entry)
    try {
      const result = await stream(request)
      entry.answeredBy = result?.model
      entry.usage = result?.usage
      entry.toolCalls = (result?.toolCalls || []).map((call) => ({ id: call.id, name: call.name, arguments: call.arguments }))
      return result
    } catch (error) {
      entry.error = error.message
      throw error
    }
  }
  const pass = (_req, _res, next) => next()
  const app = express()
  app.use(express.json())
  app.use(
    '/api/assistant',
    createAssistantRouter({
      requireAuth: (req, _res, next) => {
        req.auth = { userId: USER_ID, role: 'member' }
        req.user = { role: 'member', aiAccess: true, disabled: false, stockAccess: true, emailVerified: true }
        next()
      },
      Conversation,
      Message,
      AnswerCache,
      Feedback,
      quota,
      ai: { isAvailable: () => true, stream: wrapped },
      knowledge: deps.knowledge,
      records: deps.records,
      findTarotCard: deps.findTarotCard,
      market: deps.market,
      news,
      canUseStock: () => true,
      models: routed ? {} : { standard: model.slug, strong: model.slug, fallback: model.slug },
      now: now ? () => new Date(now) : () => new Date(),
      sendLimiter: pass,
      createLimiter: pass,
      feedbackLimiter: pass,
    }),
  )
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening))
  })
  const base = `http://127.0.0.1:${server.address().port}/api/assistant`
  const request = async (url, body) => {
    const response = await fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const text = await response.text()
    const ndjson = (response.headers.get('content-type') || '').includes('ndjson')
    const data = ndjson ? text.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((event) => event.type !== 'ping') : text ? JSON.parse(text) : null
    return { status: response.status, data }
  }
  return {
    calls,
    // OpenRouter 回報的費用（含上網查）；每題一個 app，所以就是這一題的
    spent: () => calls.reduce((sum, call) => sum + (Number(call.usage?.cost) || 0), 0),
    newConversation: async () => (await request('/conversations', {})).data.conversation.id,
    async ask(conversationId, content, context) {
      const from = calls.length
      const res = await request(`/conversations/${conversationId}/messages`, { content, context: context ?? undefined })
      const events = Array.isArray(res.data) ? res.data : []
      const done = events.find((event) => event.type === 'done')
      const failed = events.find((event) => event.type === 'error') || (res.status >= 400 ? { message: res.data?.message || `HTTP ${res.status}` } : null)
      const rounds = calls.slice(from)
      // 出錯時用 OpenRouter 原本的訊息（路由給使用者的是通用說明），才分得出找不到服務商
      const error = failed ? rounds.map((round) => round.error).filter(Boolean).at(-1) || failed.message : null
      return { message: done?.message || null, statuses: events.filter((event) => event.type === 'status').map((event) => event.label), rounds, error }
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

/** 跑一個模型的一題（有 before 的先在同一個聊天室問完）。app 只給這一題用（呼叫紀錄與費用才不會和並行的題目混在一起） */
async function runCase({ item, model, app }) {
  const started = Date.now()
  const conversationId = await app.newConversation()
  const before = []
  for (const question of item.before || []) {
    const answer = await app.ask(conversationId, question, item.context ?? null)
    before.push({ question, text: answer.message?.content || '', error: answer.error })
  }
  const answer = await app.ask(conversationId, item.question, item.context ?? null)
  const rounds = answer.rounds
  const usage = answer.rounds.reduce(
    (sum, round) => ({
      prompt_tokens: sum.prompt_tokens + (round.usage?.prompt_tokens || 0),
      completion_tokens: sum.completion_tokens + (round.usage?.completion_tokens || 0),
      reasoning_tokens: sum.reasoning_tokens + (round.usage?.completion_tokens_details?.reasoning_tokens || 0),
    }),
    { prompt_tokens: 0, completion_tokens: 0, reasoning_tokens: 0 },
  )
  const message = answer.message || {}
  const error = answer.error || before.find((turn) => turn.error)?.error || null
  return {
    id: item.id,
    model: model.slug,
    answeredBy: [...new Set(rounds.map((round) => round.answeredBy || round.model).filter(Boolean))],
    before,
    text: message.content || '',
    toolsUsed: message.tools || [],
    toolCalls: rounds.flatMap((round) => round.toolCalls || []).map(({ name, arguments: args, output }) => ({ name, arguments: args, output })),
    suggestSearch: Boolean(message.suggestSearch),
    autoSearched: Boolean(message.autoSearched),
    citations: message.citations || [],
    statuses: answer.statuses,
    truncated: Boolean(message.truncated),
    usage,
    cost: app.spent(),
    ms: Date.now() - started,
    ...(error ? { error, noProvider: isNoProvider(error) } : {}),
  }
}

/**
 * 每題一個 app（記憶體資料庫），同一個模型的題目並行 concurrency 題。
 * cap（美元）：已花的、跑到一半的預留，加上這題的預留超過上限就不再開始，標成 skipped
 */
async function runEval({ models, cases, stream, deps, news = null, now = null, concurrency = CONCURRENCY, cap = Infinity, onProgress = () => {} }) {
  const results = []
  let spent = 0
  let reserved = 0
  for (const model of models) {
    let next = 0
    const worker = async () => {
      while (next < cases.length) {
        const item = cases[next++]
        const reserve = 0.006 * turnsOf(item) + searchesOf(item) * SEARCH_COST_GUESS
        let result
        if (spent + reserved + reserve > cap) {
          result = { id: item.id, model: model.slug, text: '', skipped: `快到費用上限 US$${cap}，沒有跑` }
        } else {
          reserved += reserve
          const app = await createEvalApp({ model, stream, deps, news, now })
          try {
            result = await runCase({ item, model, app })
          } finally {
            reserved -= reserve
            spent += app.spent()
            await app.close()
          }
        }
        result.problems = checkResult(item, result)
        results.push(result)
        onProgress(result, results.length, models.length * cases.length)
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, cases.length) }, worker))
  }
  return results
}

// 每個模型的彙整：通過題數、各項問題的題數、總費用、每 100 則的費用、平均時間；找不到服務商的另外標出
function summarize(results, models) {
  return models.map((model) => {
    const rows = results.filter((row) => row.model === model.slug)
    const answered = rows.filter((row) => !row.error && !row.skipped)
    const counts = {}
    for (const row of rows) for (const problem of row.problems || []) counts[problem.code] = (counts[problem.code] || 0) + 1
    const cost = rows.reduce((sum, row) => sum + (row.cost || 0), 0)
    return {
      slug: model.slug,
      name: model.name,
      cases: rows.length,
      passed: rows.filter((row) => !(row.problems || []).length).length,
      skipped: rows.filter((row) => row.skipped).length,
      noProvider: rows.length > 0 && rows.every((row) => row.noProvider),
      problems: counts,
      cost,
      per100: answered.length ? (cost / answered.length) * 100 : null,
      avgMs: answered.length ? Math.round(answered.reduce((sum, row) => sum + row.ms, 0) / answered.length) : null,
    }
  })
}

function printSummary(summary) {
  for (const row of summary) {
    if (row.noProvider) {
      console.log(`- ${row.name}（${row.slug}）：找不到符合「不保存資料」的服務商，不列入比較`)
      continue
    }
    const problems = Object.entries(row.problems).map(([code, n]) => `${code} ${n}`).join('、') || '無'
    const per100 = row.per100 === null ? '—' : `US$${row.per100.toFixed(4)}`
    console.log(`- ${row.name}：通過 ${row.passed}/${row.cases}，問題：${problems}；共 US$${row.cost.toFixed(4)}、每 100 題 ${per100}，平均 ${row.avgMs ?? '—'} ms`)
  }
}

const needsNews = (cases) => cases.some((item) => item.context?.refs?.news || (item.expectTools || []).includes('searchNews'))

async function main() {
  const args = process.argv.slice(2)
  const value = (name) => (args.find((arg) => arg.startsWith(`--${name}=`)) || '').slice(name.length + 3)
  const list = (name) => value(name).split(',').filter(Boolean)
  const recheck = value('recheck')

  if (recheck) {
    const saved = JSON.parse(fs.readFileSync(path.resolve(ROOT, recheck), 'utf8'))
    const byId = new Map(loadCases().map((item) => [item.id, item]))
    for (const row of saved.results) row.problems = byId.has(row.id) ? checkResult(byId.get(row.id), row) : row.problems
    printSummary(summarize(saved.results, saved.models))
    return
  }

  let cases = loadCases()
  const sets = list('set')
  const only = list('only')
  if (sets.length) cases = cases.filter((item) => sets.includes(item.set))
  if (only.length) cases = cases.filter((item) => only.includes(item.id))
  const slugs = list('models')
  const models = slugs.length ? slugs.map((slug) => (slug === 'routed' ? ROUTED : MODELS.find((model) => model.slug === slug) || { ...MODELS[0], slug, name: slug })) : MODELS
  const cap = value('cap') ? Number(value('cap')) : Infinity
  const estimate = estimateCost(models, cases)
  console.log(`題目 ${cases.length} 題（共問 ${estimate.turns} 次、預期上網查 ${estimate.searches} 次）× 模型 ${models.length} 個`)
  for (const row of estimate.rows) console.log(`- ${row.name}（${row.slug}）：每次約 US$${row.perAnswer.toFixed(5)}，小計約 US$${row.total.toFixed(4)}`)
  console.log(`預估總費用約 US$${estimate.total.toFixed(3)}${Number.isFinite(cap) ? `，上限 US$${cap}` : ''}（實際以 OpenRouter 回報的 cost 為準）`)
  const newsArg = value('news') || (needsNews(cases) ? 'live' : '')
  if (newsArg) console.log(`財經新聞：${newsArg === 'live' ? '抓一次公開來源並存成快照' : newsArg}`)

  if (!args.includes('--yes')) {
    console.log('沒有加 --yes：不呼叫 AI。要真的跑，先取得使用者同意，再加 --yes。')
    return
  }
  if (!process.env.OPENROUTER_API_KEY) {
    console.error('缺少 OPENROUTER_API_KEY。')
    process.exit(1)
  }
  fs.mkdirSync(RESULTS_DIR, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  let snapshot = null
  let newsFile = null
  if (newsArg === 'live') {
    snapshot = await fetchNewsSnapshot()
    newsFile = path.join(RESULTS_DIR, `news-${stamp}.json`)
    fs.writeFileSync(newsFile, JSON.stringify(snapshot))
    console.log(`新聞快照：${path.relative(ROOT, newsFile)}（${snapshot.rows.length} 則）`)
  } else if (newsArg) {
    snapshot = readNewsSnapshot(newsArg)
    newsFile = path.resolve(ROOT, newsArg)
  }
  const now = value('now') ? new Date(value('now')) : snapshot ? snapshot.fetchedAt : null
  const { streamChat } = require('../src/services/narrationService')
  const results = await runEval({
    models,
    cases,
    stream: streamChat,
    deps: fixtureDeps(),
    news: snapshot ? createSnapshotNews(snapshot) : null,
    now,
    cap,
    concurrency: Number(value('concurrency')) || CONCURRENCY,
    onProgress: (row, done, total) => console.log(`[${done}/${total}] ${row.model} ${row.id}${row.error ? ` 錯誤：${row.error}` : row.skipped ? ' 跳過（費用上限）' : ''}`),
  })
  const summary = summarize(results, models)
  const file = path.join(RESULTS_DIR, `assistant-${stamp}.json`)
  fs.writeFileSync(file, JSON.stringify({ createdAt: new Date().toISOString(), provider: PROVIDER, news: newsFile && path.relative(ROOT, newsFile), now, models, summary, results }, null, 2))
  printSummary(summary)
  console.log(`結果：${path.relative(ROOT, file)}`)
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}

module.exports = {
  MODELS,
  ROUTED,
  PROVIDER,
  loadCases,
  estimateCost,
  checkResult,
  skeletonProblems,
  createEvalApp,
  runCase,
  runEval,
  summarize,
  fixtureDeps,
  isNoProvider,
  readNewsSnapshot,
  createSnapshotNews,
  SIMPLIFIED_RE,
  ENGLISH_FILLERS,
}
