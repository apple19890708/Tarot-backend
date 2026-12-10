// AI 寫的中文送出前的修正（src/lib/zhText.js，2026-12-10 小助手 20 題比較後新增）
const test = require('node:test')
const assert = require('node:assert/strict')
const { toTraditional, fixEnglishFillers, cleanAiText, TO_TRADITIONAL } = require('../src/lib/zhText')

test('簡體字換成繁體：2026-12-10 真實回答漏出來的「过热」「牵動」', () => {
  assert.equal(toTraditional('資料中心投資过热可能帶來風險'), '資料中心投資過熱可能帶來風險')
  assert.equal(toTraditional('這會牵動 AI 晶片的出口規範'), '這會牽動 AI 晶片的出口規範')
  assert.equal(toTraditional('这个问题没有'), '這個問題沒有')
  // 單字表不收的字（系、里、后、着）：在一定是簡體的詞裡，寫完時一起換
  assert.equal(cleanAiText('这个没有关系，这里之后会接着说'), '這個沒有關係，這裡之後會接著說')
  // 繁體的「體系」「皇后」「顯著」不動
  assert.equal(cleanAiText('估值體系、皇后、顯著'), '估值體系、皇后、顯著')
})

test('簡體字：繁體也在用的字不換（里、后、台、干、只、才、面、系、着…），拮据的据不換', () => {
  const traditional = '三公里外的皇后、台股、干預、只有、才能、表面、系統、斗篷、余光中、人云亦云、茶几、范仲淹、准許、杰出、采納、山谷、馥郁'
  assert.equal(toTraditional(traditional), traditional)
  for (const char of '里后台干只才面系斗余云几范准着杰采谷郁并复历钟签冲尽坛筑赞') assert.equal(TO_TRADITIONAL.has(char), false, char)
  assert.equal(toTraditional('手頭拮据，根据報導'), '手頭拮据，根據報導')
  // 串流分段：上一段最後一個字是「拮」
  assert.equal(toTraditional('据', '拮'), '据')
  assert.equal(toTraditional('据', '根'), '據')
})

test('英文虛詞：夾在中文中間才換（「走勢usually 被視為」）；公司名、代號、術語、英文標題不動', () => {
  assert.equal(fixEnglishFillers('走勢usually 被視為偏多'), '走勢通常被視為偏多')
  assert.equal(fixEnglishFillers('營收成長 but 毛利下滑'), '營收成長但毛利下滑')
  for (const text of [
    'Jensen Huang’s Nvidia pay is now just $1 — while his fellow executives get big bonuses',
    '「TSMC’s November sales jump as AI chip demand stays strong」（台積電 11 月營收大增）',
    'AI 晶片需求強勁、ETF 資金流入、KD 黃金交叉',
    '輝達 Nvidia 和超微 AMD 都在報',
    // 後面接的是英文（公司名），不是中文：不換
    '輝達 and AMD 都上漲',
    'Hedge funds are on a losing streak amid AI volatility',
  ]) {
    assert.equal(fixEnglishFillers(text), text, text)
  }
})

test('全部一起：換完變成重複的括號「過熱（過熱）」拿掉；繁體的文字原樣不變', () => {
  assert.equal(cleanAiText('講的是資料中心投資过热（過熱）可能帶來的風險'), '講的是資料中心投資過熱可能帶來的風險')
  const normal = '今天的主軸是 AI 與利率（推估）：台積電（2330）營收創高，Fed（美國聯準會）暗示續升息。\n\n資料時間：12/10（四）14:49'
  assert.equal(cleanAiText(normal), normal)
  // 原本就一樣的括號不動（學習手冊：太陽牌對應太陽）
  assert.equal(cleanAiText('高塔（火星）、太陽（太陽）、宇宙（土星）'), '高塔（火星）、太陽（太陽）、宇宙（土星）')
})

test('「胜」只在一定是簡體的詞裡換（胜利→勝利）；台灣的「胜肽」不動（2026-12-10 審查）', () => {
  assert.equal(cleanAiText('这次胜利了'), '這次勝利了')
  assert.equal(cleanAiText('胜肽保養品'), '胜肽保養品')
  assert.equal(TO_TRADITIONAL.has('胜'), false)
})

test('先解讀、後保存：存的是前端手上的 AI 文字，一樣修掉簡體字與英文虛詞（塔羅、雷諾曼、托特共用 resolveNarration）', () => {
  const { resolveNarration } = require('../src/routes/readings')
  assert.equal(resolveNarration({ text: '投資过热（過熱），走勢usually 被視為偏多' }).narration.text, '投資過熱，走勢通常被視為偏多')
  assert.equal(resolveNarration({ text: '正常的繁體解讀。' }).narration.text, '正常的繁體解讀。')
})

test('streamAiResponse（五條 AI 路徑共用）：串流逐字換成繁體，onComplete 拿到整篇修好的文字', async () => {
  const express = require('express')
  const { streamAiResponse } = require('../src/services/aiStream')
  let completed = null
  const app = express()
  app.get('/x', (req, res) =>
    streamAiResponse({
      res,
      usage: { record: () => null, report: null, refund: async () => {} },
      run: async ({ onStart, onDelta }) => {
        onStart()
        for (const part of ['投資过', '热（過熱），走勢usually ', '被視為偏多']) onDelta(part)
        return { model: 'm', usage: {} }
      },
      onComplete: async ({ text }) => ((completed = text), {}),
    }),
  )
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening))
  })
  try {
    const body = await (await fetch('http://127.0.0.1:' + server.address().port + '/x')).text()
    const streamed = body.trim().split('\n').map((line) => JSON.parse(line)).filter((event) => event.type === 'delta').map((event) => event.text).join('')
    assert.doesNotMatch(streamed, /[过热]/)
    assert.equal(completed, '投資過熱，走勢通常被視為偏多')
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})
