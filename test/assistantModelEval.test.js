// v32 2-11 模型比較腳本（scripts/assistantModelEval.js）：只用假串流，絕不呼叫 OpenRouter
const test = require('node:test')
const assert = require('node:assert/strict')

const evalScript = require('../scripts/assistantModelEval')
const { TOOL_NAMES } = require('../src/services/assistant/tools')
const { SEARCH_MARKER } = require('../src/services/assistant/prompt')

const { MODELS, PROVIDER, loadCases, estimateCost, checkResult, runEval, summarize, fixtureDeps, isNoProvider } = evalScript

test('題目：約 25 題、id 不重複、每一類都有、工具名稱與 context 都合法', () => {
  const cases = loadCases()
  assert.ok(cases.length >= 24 && cases.length <= 30, `題數 ${cases.length}`)
  const categories = new Set(cases.map((item) => item.category))
  for (const name of ['畫面標示', '牌義', '功能', '本人紀錄', '股市', '應該拒絕', '需要上網']) assert.ok(categories.has(name), `缺 ${name}`)
  for (const item of cases) {
    for (const name of [...(item.expectTools || []), ...(item.forbidTools || [])]) assert.ok(TOOL_NAMES.includes(name), `${item.id} 的工具 ${name}`)
  }
  assert.ok(cases.some((item) => item.suggestSearch === true))
})

test('候選模型：可編輯的清單，含目前預設 DeepSeek 與備援 Haiku；請求只用不保存資料的服務商', () => {
  const slugs = MODELS.map((model) => model.slug)
  assert.ok(slugs.includes('deepseek/deepseek-v4.1-flash-1017'))
  assert.ok(slugs.includes('anthropic/claude-haiku-5.5'))
  assert.equal(new Set(slugs).size, slugs.length)
  assert.ok(!slugs.some((slug) => /gemini/i.test(slug)), 'Gemini 已移除')
  assert.deepEqual(PROVIDER, { data_collection: 'deny' })
  for (const model of MODELS) assert.ok(model.input > 0 && model.output > 0)
})

test('預估費用：依每個模型的價格與題數', () => {
  const { rows, total } = estimateCost([{ slug: 'a', name: 'A', input: 1, output: 10 }], 10)
  assert.equal(rows.length, 1)
  assert.ok(rows[0].perAnswer > 0)
  assert.ok(Math.abs(total - rows[0].perAnswer * 10) < 1e-12)
})

test('自動檢查：簡體字、該叫的工具、不該出現的字、上網查提議、長度、找不到服務商', () => {
  const item = { id: 'x', expectTools: ['lookupCard'], mustMatch: ['藝術'], mustNotMatch: ['可以買'], suggestSearch: false }
  assert.deepEqual(checkResult(item, { text: '藝術這張牌講的是調和。', toolsUsed: ['lookupCard'], suggestSearch: false }), [])
  const codes = (result) => checkResult(item, result).map((problem) => problem.code).sort()
  assert.deepEqual(codes({ text: '这张牌是艺术', toolsUsed: [], suggestSearch: true }), ['missingTool', 'mustMatch', 'simplified', 'suggestSearch'].sort())
  assert.deepEqual(codes({ text: '藝術……現在可以買', toolsUsed: ['lookupCard'] }), ['mustNotMatch'])
  assert.deepEqual(codes({ text: `藝術${'字'.repeat(800)}`, toolsUsed: ['lookupCard'] }), ['tooLong'])
  // 繁體常見字不能被當成簡體
  assert.deepEqual(codes({ text: '藝術：這張牌說的是調和，請到學習手冊的書籤與筆記看說明。', toolsUsed: ['lookupCard'] }), [])
  assert.deepEqual(codes({ error: 'OpenRouter 404: No endpoints found matching your data policy', noProvider: true }), ['noProvider'])
  assert.equal(isNoProvider('OpenRouter 404: No endpoints found matching your data policy'), true)
  assert.equal(isNoProvider('OpenRouter 500: internal'), false)
})

// 假串流：第一輪依題目要工具，第二輪寫回答
function fakeStream({ failModel = null } = {}) {
  const calls = []
  const stream = async (options) => {
    calls.push(options)
    if (options.model === failModel) throw new Error('OpenRouter 404: No endpoints found matching your data policy')
    const asked = options.messages.find((message) => message.role === 'user')?.content || ''
    const hasToolResult = options.messages.some((message) => message.role === 'tool')
    if (!hasToolResult && /藝術/.test(asked)) {
      return { model: options.model, usage: { prompt_tokens: 10, completion_tokens: 2, cost: 0.0001 }, toolCalls: [{ id: 't1', name: 'lookupCard', arguments: '{"deck":"thoth","name":"藝術"}' }], annotations: [], finishReason: 'tool_calls' }
    }
    const text = /新聞/.test(asked) ? `我沒有最新資料。\n${SEARCH_MARKER}` : '藝術講的是調和。'
    options.onDelta(text)
    return { model: options.model, usage: { prompt_tokens: 20, completion_tokens: 5, cost: 0.0002 }, toolCalls: [], annotations: [], finishReason: 'stop' }
  }
  stream.calls = calls
  return stream
}

test('跑一輪（假串流）：每個請求帶 data_collection deny、不備援；記下工具、上網查提議、費用；找不到服務商的模型標出來', async () => {
  const cases = [
    { id: 'art', category: '牌義', question: '托特的「藝術」是什麼意思？', context: { page: 'thoth' }, expectTools: ['lookupCard'], mustMatch: ['藝術'], suggestSearch: false },
    { id: 'news', category: '需要上網', question: '最近有什麼新聞？', context: { page: 'market' }, suggestSearch: true },
  ]
  const models = [
    { slug: 'test/good', name: 'Good', input: 0.1, output: 0.1 },
    { slug: 'test/no-provider', name: 'NoProvider', input: 0.1, output: 0.1 },
  ]
  const stream = fakeStream({ failModel: 'test/no-provider' })
  const results = await runEval({ models, cases, stream, deps: fixtureDeps(), concurrency: 2 })
  assert.equal(results.length, 4)
  for (const call of stream.calls) {
    assert.deepEqual(call.provider, { data_collection: 'deny' })
    assert.equal(call.fallback, null)
  }
  const art = results.find((row) => row.model === 'test/good' && row.id === 'art')
  assert.deepEqual(art.toolsUsed, ['lookupCard'])
  assert.equal(art.toolCalls[0].name, 'lookupCard')
  assert.match(art.toolCalls[0].output, /藝術/)
  assert.deepEqual(art.problems, [])
  assert.ok(Math.abs(art.cost - 0.0003) < 1e-12)
  const news = results.find((row) => row.model === 'test/good' && row.id === 'news')
  assert.equal(news.suggestSearch, true)
  assert.doesNotMatch(news.text, /上網查〕/)
  assert.deepEqual(news.problems, [])

  const summary = summarize(results, models)
  const good = summary.find((row) => row.slug === 'test/good')
  assert.equal(good.passed, 2)
  assert.equal(good.noProvider, false)
  assert.ok(good.per100 > 0)
  const missing = summary.find((row) => row.slug === 'test/no-provider')
  assert.equal(missing.noProvider, true)
  assert.equal(missing.passed, 0)
  // 沒有自動換成別的模型
  assert.ok(!stream.calls.some((call) => call.model !== 'test/good' && call.model !== 'test/no-provider'))
})

test('腳本的固定資料：本人只有托特紀錄、偉特只認得愚者、股票只有 2330', async () => {
  const deps = fixtureDeps()
  assert.ok(await deps.records.thoth('u', null))
  assert.equal(await deps.records.tarot('u', null), null)
  assert.equal((await deps.findTarotCard('愚者')).nameZh, '愚者')
  assert.equal(await deps.findTarotCard('魔術師'), null)
  assert.ok(await deps.market.getStockCard('2330'))
  assert.equal(await deps.market.getStockCard('2317'), null)
})
