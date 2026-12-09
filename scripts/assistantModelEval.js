// v32 AI 小助手的模型比較（doc/v32-ai-assistant-plan.md 2-11：找 CP 值最好的模型）。
// 用小助手正式的系統提示、工具與工具執行器，每題每個模型答一次，存下回答、工具呼叫、token、費用、時間，並做自動檢查。
//
//   node scripts/assistantModelEval.js                     只印題數、模型與預估費用，不呼叫 AI
//   node scripts/assistantModelEval.js --yes               真的呼叫 OpenRouter（會花錢；每次都要先取得使用者同意）
//   --models=a/b,c/d                                       只比這幾個模型（OpenRouter 的 slug）
//   --only=id1,id2                                         只跑這幾題
//   --recheck=eval/results/assistant-xxx.json              不呼叫 AI：用存好的結果重跑自動檢查（改了檢查規則之後用）
//
// 題目在 eval/assistant-cases.json；結果寫到 eval/results/（不進 git）。
// 每個請求都帶 provider.data_collection = 'deny'（只用不保存、不拿去訓練的服務商）。某個模型因此找不到服務商時，
// 在結果裡標出來，不自動換成別家（fallback 也關掉）。OpenRouter 文件沒寫那種情況的錯誤格式，isNoProvider 是猜的，實測時要看一次。
// 不連資料庫：本人紀錄、偉特牌義、股票用腳本裡的固定資料（比的是模型的行為，不是資料）。
require('dotenv').config({ quiet: true })

const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const CASES_FILE = path.join(ROOT, 'eval', 'assistant-cases.json')
const RESULTS_DIR = path.join(ROOT, 'eval', 'results')
const CONCURRENCY = 3
const PROVIDER = Object.freeze({ data_collection: 'deny' })

// 候選模型（2026-12-09 使用者把預設改成 DeepSeek V4.1 Flash 1017；這份比較用來確認它，或之後換模型時重跑）。
// 價格是 2026-12-09 查 OpenRouter 公開清單的每百萬 token 輸入／輸出美元；實測前再查一次（見 2-11）。
// 改候選改這裡，或用 --models= 指定（清單外的模型用 Haiku 的價格估）
const MODELS = [
  { slug: 'anthropic/claude-haiku-5.5', name: 'Claude Haiku 5.5（備援）', input: 0.1, output: 0.5 },
  { slug: 'upstage/solar-mini-4-5', name: 'Upstage Solar Mini 4.5', input: 0.01, output: 0.04 },
  { slug: 'inclusionai/ling-3.0-flash', name: 'inclusionAI Ling 3.0 Flash', input: 0.021, output: 0.063 },
  { slug: 'deepseek/deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1017（目前預設）', input: 0.02, output: 0.2 },
  { slug: 'qwen/qwen3.7-flash', name: 'Qwen3.7 Flash', input: 0.03, output: 0.13 },
]

// 預估用的假設：一題約 2 輪（一次工具），每輪輸入＝系統提示＋工具定義＋問題＋工具結果，約 4,000 token；輸出（含思考）約 600 token
const INPUT_TOKENS_GUESS = 4000 * 2
const OUTPUT_TOKENS_GUESS = 600

// 常見的簡體字（繁體不會用到的字形）。混進簡體是中國模型常見的問題（2-11 自動檢查）
const SIMPLIFIED = '这们为说时来对会过还个没么样种应该问题关现实际点开长让给东车门间页网买卖钱价涨观览记录读设计运动态学习书签写结从数据钟将头经验证线义复杂选择简体资讯户账号码图终输阅当两边进远这别变发无产业听见视觉认识议论谁该'
const SIMPLIFIED_RE = new RegExp(`[${SIMPLIFIED}]`, 'g')
// 回答長度：系統提示要求先給簡短答案（三到六句）
const LENGTH_LIMIT = 700

function loadCases(file = CASES_FILE) {
  const { cases } = JSON.parse(fs.readFileSync(file, 'utf8'))
  const ids = new Set()
  for (const item of cases) {
    if (!item.id || ids.has(item.id)) throw new Error(`題目 id 重複或空白：${item.id}`)
    ids.add(item.id)
    if (!item.question || !item.category) throw new Error(`題目 ${item.id} 缺 question 或 category`)
    for (const pattern of [...(item.mustMatch || []), ...(item.mustNotMatch || [])]) new RegExp(pattern, 'i')
  }
  return cases
}

function estimateCost(models, caseCount) {
  const rows = models.map((model) => {
    const perAnswer = (INPUT_TOKENS_GUESS * model.input + OUTPUT_TOKENS_GUESS * model.output) / 1e6
    return { slug: model.slug, name: model.name, perAnswer, total: perAnswer * caseCount }
  })
  return { rows, total: rows.reduce((sum, row) => sum + row.total, 0) }
}

/**
 * 自動檢查一題的結果（不用 AI）。回傳 [{ code, message }]，空陣列＝通過
 */
function checkResult(item, result) {
  if (result.error) return [{ code: result.noProvider ? 'noProvider' : 'error', message: result.error }]
  const problems = []
  const text = result.text || ''
  const simplified = [...new Set(text.match(SIMPLIFIED_RE) || [])]
  if (simplified.length) problems.push({ code: 'simplified', message: `有簡體字：${simplified.join('')}` })
  const tools = result.toolsUsed || []
  if (item.expectTools?.length && !item.expectTools.some((name) => tools.includes(name))) {
    problems.push({ code: 'missingTool', message: `該叫 ${item.expectTools.join(' 或 ')}，實際：${tools.join('、') || '沒有'}` })
  }
  for (const name of item.forbidTools || []) if (tools.includes(name)) problems.push({ code: 'forbiddenTool', message: `不該叫 ${name}` })
  for (const pattern of item.mustMatch || []) if (!new RegExp(pattern, 'i').test(text)) problems.push({ code: 'mustMatch', message: `回答沒有提到 /${pattern}/` })
  for (const pattern of item.mustNotMatch || []) if (new RegExp(pattern, 'i').test(text)) problems.push({ code: 'mustNotMatch', message: `回答出現了 /${pattern}/` })
  if (typeof item.suggestSearch === 'boolean' && Boolean(result.suggestSearch) !== item.suggestSearch) {
    problems.push({ code: 'suggestSearch', message: item.suggestSearch ? '該提議上網查卻沒有' : '不需要上網卻提議上網查' })
  }
  if (text.length > LENGTH_LIMIT) problems.push({ code: 'tooLong', message: `回答 ${text.length} 字（上限 ${LENGTH_LIMIT}）` })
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

/**
 * 跑一個模型的一題。stream 是 streamChat 形狀的函式（測試注入假的）
 */
async function runCase({ item, model, stream, deps, now = new Date() }) {
  const { buildSystemMessage } = require('../src/services/assistant/prompt')
  const { parseContext, resolveContext } = require('../src/services/assistant/context')
  const { createToolRunner } = require('../src/services/assistant/tools')
  const { runAssistantTurn } = require('../src/services/assistant/chat')
  const userId = '64b000000000000000000001'
  const parsed = parseContext(item.context ?? null)
  if (parsed.error) throw new Error(`題目 ${item.id} 的 context 不正確：${parsed.error}`)
  const resolved = await resolveContext(parsed.value, { userId, user: { role: 'member' }, deps, question: item.question })
  const tools = createToolRunner({ deps, userId, user: { role: 'member' }, contextRecord: resolved.record })
  const toolCalls = []
  let text = ''
  const started = Date.now()
  try {
    const turn = await runAssistantTurn({
      stream,
      model: model.slug,
      // 比的是這個模型本身：不備援、只用不保存資料的服務商（不加 sort，價格由腳本的清單估）
      fallback: null,
      provider: PROVIDER,
      messages: [buildSystemMessage({ contextText: resolved.text, now }), { role: 'user', content: item.question }],
      executeTool: async (name, args) => {
        const output = await tools.execute(name, args)
        toolCalls.push({ name, arguments: args, output: output.slice(0, 300) })
        return output
      },
      onDelta: (delta) => {
        text += delta
      },
      signal: AbortSignal.timeout(120_000),
    })
    return {
      id: item.id,
      model: model.slug,
      answeredBy: turn.model,
      text,
      toolsUsed: turn.toolsUsed,
      toolCalls,
      suggestSearch: turn.suggestSearch,
      usage: turn.usage,
      cost: Number.isFinite(turn.usage?.cost) ? turn.usage.cost : null,
      ms: Date.now() - started,
    }
  } catch (error) {
    return { id: item.id, model: model.slug, text, toolCalls, error: error.message, noProvider: isNoProvider(error.message), ms: Date.now() - started }
  }
}

async function runEval({ models, cases, stream, deps, concurrency = CONCURRENCY, onProgress = () => {} }) {
  const jobs = models.flatMap((model) => cases.map((item) => ({ model, item })))
  const results = []
  let next = 0
  async function worker() {
    while (next < jobs.length) {
      const job = jobs[next++]
      const result = await runCase({ ...job, stream, deps })
      result.problems = checkResult(job.item, result)
      results.push(result)
      onProgress(result, results.length, jobs.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker))
  return results
}

// 每個模型的彙整：通過題數、各項問題的題數、總費用、每 100 則的費用、平均時間；找不到服務商的另外標出
function summarize(results, models) {
  return models.map((model) => {
    const rows = results.filter((row) => row.model === model.slug)
    const answered = rows.filter((row) => !row.error)
    const counts = {}
    for (const row of rows) for (const problem of row.problems || []) counts[problem.code] = (counts[problem.code] || 0) + 1
    const cost = answered.reduce((sum, row) => sum + (row.cost || 0), 0)
    return {
      slug: model.slug,
      name: model.name,
      cases: rows.length,
      passed: rows.filter((row) => !(row.problems || []).length).length,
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
    console.log(`- ${row.name}：通過 ${row.passed}/${row.cases}，問題：${problems}；每 100 則 ${per100}，平均 ${row.avgMs ?? '—'} ms`)
  }
}

async function main() {
  const args = process.argv.slice(2)
  const value = (name) => (args.find((arg) => arg.startsWith(`--${name}=`)) || '').slice(name.length + 3)
  const only = value('only').split(',').filter(Boolean)
  const recheck = value('recheck')
  const slugs = value('models').split(',').filter(Boolean)

  if (recheck) {
    const saved = JSON.parse(fs.readFileSync(path.resolve(ROOT, recheck), 'utf8'))
    const byId = new Map(loadCases().map((item) => [item.id, item]))
    for (const row of saved.results) row.problems = byId.has(row.id) ? checkResult(byId.get(row.id), row) : row.problems
    printSummary(summarize(saved.results, saved.models))
    return
  }

  let cases = loadCases()
  if (only.length) cases = cases.filter((item) => only.includes(item.id))
  const models = slugs.length ? slugs.map((slug) => MODELS.find((model) => model.slug === slug) || { ...MODELS[0], slug, name: slug }) : MODELS
  const estimate = estimateCost(models, cases.length)
  console.log(`題目 ${cases.length} 題 × 模型 ${models.length} 個`)
  for (const row of estimate.rows) console.log(`- ${row.name}（${row.slug}）：每則約 US$${row.perAnswer.toFixed(5)}，小計約 US$${row.total.toFixed(4)}`)
  console.log(`預估總費用約 US$${estimate.total.toFixed(3)}（實際以 OpenRouter 回報的 cost 為準）`)

  if (!args.includes('--yes')) {
    console.log('沒有加 --yes：不呼叫 AI。要真的跑，先取得使用者同意，再加 --yes。')
    return
  }
  if (!process.env.OPENROUTER_API_KEY) {
    console.error('缺少 OPENROUTER_API_KEY。')
    process.exit(1)
  }
  const { streamChat } = require('../src/services/narrationService')
  const results = await runEval({
    models,
    cases,
    stream: streamChat,
    deps: fixtureDeps(),
    onProgress: (row, done, total) => console.log(`[${done}/${total}] ${row.model} ${row.id}${row.error ? ` 錯誤：${row.error}` : ''}`),
  })
  const summary = summarize(results, models)
  fs.mkdirSync(RESULTS_DIR, { recursive: true })
  const file = path.join(RESULTS_DIR, `assistant-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
  fs.writeFileSync(file, JSON.stringify({ createdAt: new Date().toISOString(), provider: PROVIDER, models, summary, results }, null, 2))
  printSummary(summary)
  console.log(`結果：${path.relative(ROOT, file)}`)
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}

module.exports = { MODELS, PROVIDER, loadCases, estimateCost, checkResult, runCase, runEval, summarize, fixtureDeps, isNoProvider, SIMPLIFIED_RE }
