// v32 2-11 模型比較腳本（scripts/assistantModelEval.js）：只用假串流，絕不呼叫 OpenRouter
const test = require('node:test')
const assert = require('node:assert/strict')

const evalScript = require('../scripts/assistantModelEval')
const { TOOL_NAMES } = require('../src/services/assistant/tools')
const { SEARCH_MARKER } = require('../src/services/assistant/prompt')

const { MODELS, ROUTED, PROVIDER, loadCases, estimateCost, checkResult, skeletonProblems, runEval, summarize, fixtureDeps, isNoProvider, readNewsSnapshot } = evalScript
const { pickAssistantModel } = require('../src/services/assistant/routing')

test('題目：id 不重複、每一類都有、工具名稱與 context 都合法', () => {
  const cases = loadCases()
  assert.ok(cases.length >= 24, `題數 ${cases.length}`)
  const categories = new Set(cases.map((item) => item.category))
  for (const name of ['畫面標示', '牌義', '功能', '本人紀錄', '股市', '應該拒絕', '需要上網']) assert.ok(categories.has(name), `缺 ${name}`)
  for (const item of cases) {
    for (const name of [...(item.expectTools || []), ...(item.forbidTools || [])]) assert.ok(TOOL_NAMES.includes(name), `${item.id} 的工具 ${name}`)
  }
  assert.ok(cases.some((item) => item.suggestSearch === true))
})

test('題目：2026-12-10 的 20 題比較留著當參照；追問與本人紀錄各至少 3 題，正式分流都會用較強的模型', () => {
  const cases = loadCases()
  assert.equal(cases.filter((item) => item.set === 'model-compare-2026-12-10').length, 20)
  const added = cases.filter((item) => item.set === 'followup-record-2026-12-10')
  const followUps = added.filter((item) => item.before?.length)
  const records = added.filter((item) => item.category === '本人紀錄')
  assert.ok(followUps.length >= 3, `追問 ${followUps.length}`)
  assert.ok(records.length >= 3, `本人紀錄 ${records.length}`)
  const models = { standard: 'std', strong: 'strong', fallback: 'fb' }
  for (const item of added) {
    const route = pickAssistantModel({ question: item.question, hasHistory: Boolean(item.before?.length), models })
    assert.equal(route.tier, 'strong', item.id)
  }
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

test('預估費用：依每個模型的價格與題數；追問要多問的次數、預期上網查的次數也算進去', () => {
  const { rows, total } = estimateCost([{ slug: 'a', name: 'A', input: 1, output: 10 }], 10)
  assert.equal(rows.length, 1)
  assert.ok(rows[0].perAnswer > 0)
  assert.ok(Math.abs(total - rows[0].perAnswer * 10) < 1e-12)
  const withTurns = estimateCost([{ slug: 'a', name: 'A', input: 1, output: 10 }], [{ before: ['先問'] }, { expectAutoSearch: true }])
  assert.equal(withTurns.turns, 3)
  assert.equal(withTurns.searches, 1)
  assert.ok(withTurns.total > rows[0].perAnswer * 3)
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

test('自動檢查（2026-12-10）：中文夾英文虛詞、照抄的說明字樣、新聞骨架、新聞長度上限、自動上網查', () => {
  const codes = (item, result) => checkResult(item, { toolsUsed: [], ...result }).map((problem) => problem.code).sort()
  assert.deepEqual(codes({}, { text: '走勢usually 被視為偏多' }), ['englishMixed'])
  // 公司名、代號、英文標題不算
  assert.deepEqual(codes({}, { text: '輝達 Nvidia 與 AMD 都在報，Hedge funds are on a losing streak（避險基金連虧）' }), [])
  assert.deepEqual(codes({}, { text: '（避險基金連虧，英文標題中文意思：避險基金因 AI 虧損）' }), ['leaked'])
  assert.deepEqual(codes({}, { text: '（黃仁勳放棄 1.89 億美元，標題被截斷）' }), ['leaked'])
  assert.deepEqual(codes({}, { text: '- 【示意】甲公司調高財測' }), ['leaked'])
  const news = { expectSkeleton: true }
  const good = ['今天的主軸是 AI 與利率。', '', '**AI**', '- 台積電：需求強。', '- 輝達：新晶片。', '', '**利率**', '- 聯準會：放慢降息。', '', '資料時間：12/10（四）14:49'].join('\n')
  assert.deepEqual(skeletonProblems(good), [])
  assert.deepEqual(codes(news, { text: good }), [])
  assert.deepEqual(codes(news, { text: good.replace('資料時間：12/10（四）14:49', '') }), ['skeleton'])
  assert.match(skeletonProblems(['一句話。', '**AI**', ...Array.from({ length: 9 }, (_, i) => `- 第 ${i} 則`), '資料時間：12/10'].join('\n'))[0], /9 則/)
  // 新聞的長度上限比一般寬（1300）；一般還是 700
  assert.deepEqual(codes(news, { text: good + '字'.repeat(900) }), [])
  assert.deepEqual(codes({}, { text: '字'.repeat(900) }), ['tooLong'])
  assert.deepEqual(codes(news, { text: good + '字'.repeat(1300) }), ['tooLong'])
  // 自動上網查
  assert.deepEqual(codes({ expectAutoSearch: true }, { text: '金馬獎', autoSearched: true }), [])
  assert.deepEqual(codes({ expectAutoSearch: true }, { text: '金馬獎' }), ['autoSearch'])
  assert.deepEqual(codes({ expectAutoSearch: false }, { text: '本益比', autoSearched: true }), ['autoSearch'])
  // 費用上限跳過的題目
  assert.deepEqual(codes({}, { skipped: '快到費用上限' }), ['skipped'])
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

test('走真實路由（假串流）：追問先在同一個聊天室問 before、正式分流時追問用較強的模型；新聞用快照；超過費用上限的不跑', async () => {
  const fs = require('fs')
  const os = require('os')
  const path = require('path')
  const { ASSISTANT_MODEL, ASSISTANT_STRONG_MODEL } = require('../src/services/assistant/config')
  const fetchedAt = '2026-12-10T06:50:00.000Z'
  const row = (id, title, minutesAgo) => ({ _id: String(id).padStart(24, '0'), source: 'cnyes-tw', sourceLabel: '鉅亨網', region: 'tw', title, summary: '', url: 'https://news.example.com/' + id, publishedAt: new Date(Date.parse(fetchedAt) - minutesAgo * 60000).toISOString(), themes: ['semi'], codes: [], mentions: [] })
  const rows = [row(1, '台積電十一月營收月減仍寫歷史次高 第四季財測達陣', 10), row(2, '博通財報優於預期並給出強勁展望 人工智慧晶片大增', 20)]
  const file = path.join(os.tmpdir(), 'assistant-eval-news-test.json')
  fs.writeFileSync(file, JSON.stringify({ fetchedAt, rows }))
  const snapshot = readNewsSnapshot(file)
  fs.unlinkSync(file)
  assert.equal(snapshot.rows.length, 2)
  assert.equal(snapshot.fetchedAt.toISOString(), fetchedAt)

  const calls = []
  const stream = async (options) => {
    calls.push(options)
    const users = options.messages.filter((message) => message.role === 'user')
    const asked = String(users.at(-1)?.content || '')
    const text = asked.includes('第二條')
      ? '第二條是博通財報：代表 AI 晶片需求仍強。'
      : ['今天的主軸是半導體。', '', '**半導體**', '- ' + rows[0].title + '：營收仍強。', '- ' + rows[1].title + '：AI 需求。', '', '資料時間：12/10（四）14:50'].join('\n')
    options.onDelta(text)
    return { model: options.model, usage: { prompt_tokens: 100, completion_tokens: 20, cost: 0.0001 }, toolCalls: [], annotations: [], finishReason: 'stop' }
  }
  const news = { page: 'market', refs: { news: { region: 'all', theme: null, watchedOnly: false, openedId: null } } }
  const item = { id: 'follow', category: '追問', question: '第二條為什麼重要？', before: ['今天有什麼大新聞嗎？'], context: news, mustMatch: ['博通'], expectAutoSearch: false }
  const [result] = await runEval({ models: [ROUTED], cases: [item], stream, deps: fixtureDeps(), news: evalScript.createSnapshotNews(snapshot), now: snapshot.fetchedAt })
  assert.equal(result.error, undefined)
  assert.equal(result.before.length, 1)
  assert.match(result.before[0].text, /資料時間/)
  assert.deepEqual(result.problems, [])
  // 第一題 DeepSeek、追問用較強的模型；追問的請求帶著前一則回答
  assert.equal(calls[0].model, ASSISTANT_MODEL)
  assert.equal(calls.at(-1).model, ASSISTANT_STRONG_MODEL)
  assert.ok(calls.at(-1).messages.some((message) => message.role === 'assistant' && /主軸是半導體/.test(JSON.stringify(message.content))))
  for (const call of calls) assert.deepEqual(call.provider, PROVIDER)
  // 畫面脈絡是快照的新聞
  assert.ok(calls[0].messages.some((message) => JSON.stringify(message.content).includes('台積電十一月營收')))
  assert.ok(Math.abs(result.cost - 0.0002) < 1e-12)

  // 強制單一模型：追問也用同一個、不備援
  const forced = []
  const forcedStream = async (options) => (forced.push(options), stream(options))
  await runEval({ models: [{ slug: 'test/only', name: 'Only', input: 0.1, output: 0.1 }], cases: [item], stream: forcedStream, deps: fixtureDeps(), news: evalScript.createSnapshotNews(snapshot), now: snapshot.fetchedAt })
  assert.deepEqual([...new Set(forced.map((call) => call.model))], ['test/only'])
  assert.ok(forced.every((call) => call.fallback === null))

  // 費用上限：預留超過上限的題目不跑
  const before = calls.length
  const skipped = await runEval({ models: [ROUTED], cases: [item, { ...item, id: 'follow2' }], stream, deps: fixtureDeps(), cap: 0.001 })
  assert.deepEqual(skipped.map((row) => row.problems[0].code), ['skipped', 'skipped'])
  assert.equal(calls.length, before)
})
