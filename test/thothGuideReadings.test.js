// 學習手冊「AI 解讀案例集」（v31 ai-readings，2026-12-08）：
// - 18 個案例涵蓋的範圍（六種牌陣、七種問題類型、元素尊貴四種狀態、T3／T5／T7／T8／T9）
// - 每篇手寫解讀依賴的規則結果（改牌、改日期，測試會失敗，要一起改文字）
// - 手寫文字照 AI 解讀的寫完檢查跑過：沒有正逆位、沒有偉特牌名、有提到今日旬牌
// - 公開端點：不用登入、不含牌義、預先壓縮、ETag／304、gzip 大小預算
const test = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const zlib = require('node:zlib')
const express = require('express')

const { createThothRouter } = require('../src/routes/thoth')
const { buildGuideReadings, caseReading, parseNarration, READING_CASES, RULE_LABELS, NOTICE } = require('../src/services/thoth/guideReadings')
const { checkThothNarration } = require('../src/services/thoth/narrationCheck')
const { spreads } = require('../src/data/thoth/spreads')
const { cards } = require('../src/data/thoth/cards')

const readings = new Map(READING_CASES.map((item) => [item.key, caseReading(item)]))
const r = (key) => readings.get(key)
const a = (key) => r(key).analysis
const primary = (key) => a(key).sky.primary.map((link) => `${link.type}${link.via ? `/${link.via}` : ''}#${link.index}:${link.planet || link.body || ''}`)

test('案例集涵蓋：18 個、六種牌陣各 3 個、七種問題類型、至少 4 個不同星空且有逆行', () => {
  assert.equal(READING_CASES.length, 18)
  assert.equal(new Set(READING_CASES.map((item) => item.key)).size, 18)
  for (const spread of spreads) assert.equal(READING_CASES.filter((item) => item.spreadKey === spread.key).length, 3, spread.key)
  const domains = new Set(READING_CASES.map((item) => a(item.key).question.domain))
  assert.deepEqual([...domains].sort(), [null, 'decision', 'love', 'money', 'social', 'study', 'work'].sort())
  const dates = new Set(READING_CASES.map((item) => item.at))
  assert.ok(dates.size >= 4)
  assert.ok([...readings.values()].filter((reading) => reading.sky.retrograde.length > 0).length >= 6)
})

test('案例集涵蓋：元素尊貴四種狀態、T3 重複與守護、T5 連通與中柱空著、T7 逆行與今日旬牌、T8 兩個以上、T9 本位與守護', () => {
  const all = [...readings.values()].map((reading) => reading.analysis)
  const states = new Set(all.flatMap((x) => x.dignity.cards.map((c) => c.state)))
  for (const state of ['well', 'blocked', 'mixed', 'mediator']) assert.ok(states.has(state), state)
  assert.ok(all.some((x) => x.astrology.planets.length > 0), 'T3 同一顆行星')
  assert.ok(all.some((x) => x.astrology.rulerships.length > 0), 'T3 守護')
  assert.ok(all.some((x) => x.tree.connected.length > 0), 'T5 連通')
  assert.ok(all.some((x) => x.tree.emptyCenter), 'T5 中柱空著')
  assert.ok(all.some((x) => x.sky.primary.some((link) => link.type === 'retrograde')), 'T7 逆行')
  assert.ok(all.some((x) => x.sky.primary.some((link) => link.type === 'todayDecan')), 'T7 今日旬牌')
  assert.ok(all.filter((x) => x.birth?.matches.length).length >= 2, 'T8 本命旬')
  assert.ok(all.some((x) => x.spread?.kind === 'tree-of-life' && x.spread.home.length), 'T9 回到本位')
  assert.ok(all.some((x) => x.spread?.kind === 'zodiac-12' && x.spread.home.length), 'T9 入廟')
  assert.ok(all.some((x) => x.spread?.kind === 'zodiac-12' && x.spread.ruler.length), 'T9 守護')
})

test('每篇解讀依賴的規則結果', () => {
  // 單張
  assert.ok(primary('single-quit').includes('planet#0:mercury'))
  assert.ok(r('single-quit').sky.retrograde.includes('mercury'))
  assert.equal(a('single-ex').dignity.cards[0].state, 'well')
  assert.deepEqual(a('single-grad-school').birth.matches.map((m) => `${m.kind}#${m.index}`), ['sign#0'])
  // 三張
  assert.equal(a('three-invest').dignity.cards[1].state, 'well')
  assert.equal(a('three-credit').dignity.cards[1].state, 'blocked')
  assert.equal(a('three-overseas').dignity.cards[1].state, 'mixed')
  // 五張
  assert.deepEqual(a('five-half-year').astrology.planets.map((p) => p.planet), ['sun'])
  assert.deepEqual(primary('five-half-year'), ['planet#0:sun', 'retrograde/decan#1:jupiter'])
  assert.equal(a('five-dating').dignity.cards[0].state, 'mixed')
  assert.deepEqual(primary('five-dating'), ['retrograde/decan#2:venus', 'retrograde/decan#3:saturn', 'retrograde/decan#4:mercury'])
  assert.deepEqual(a('five-new-team').astrology.planets.map((p) => p.planet), ['saturn'])
  assert.equal(a('five-new-team').tree.emptyCenter, true)
  // 凱爾特十字
  assert.deepEqual(a('celtic-layoff').astrology.rulerships.map((x) => `${x.planet}>${x.sign}`), ['mars>aries'])
  assert.deepEqual(a('celtic-layoff').tree.connected, [8])
  assert.equal(primary('celtic-layoff')[0], 'planet#0:mars')
  assert.deepEqual(a('celtic-layoff').dignity.blocked, [2, 4])
  assert.deepEqual(a('celtic-reunion').birth.matches.map((m) => `${m.kind}#${m.index}`), ['decan#0', 'court#2'])
  assert.deepEqual(a('celtic-reunion').tree.connected, [4])
  assert.equal(primary('celtic-reunion')[0], 'planet#8:moon')
  assert.deepEqual(a('celtic-shop').astrology.planets.map((p) => `${p.planet}:${p.indexes.length}`), ['jupiter:5'])
  assert.deepEqual(primary('celtic-shop').slice(0, 2), ['planet#0:jupiter', 'todayDecan#3:'])
  assert.ok(r('celtic-shop').sky.retrograde.includes('jupiter'))
  assert.deepEqual(a('celtic-shop').tree.connected, [8])
  // 生命之樹
  assert.deepEqual(a('tree-exam').spread.home.map((h) => `${h.index}:${h.via}`), ['3:sephirah', '7:sephirah'])
  assert.deepEqual(a('tree-exam').tree.connected, [1, 5])
  assert.deepEqual(a('tree-exam').astrology.planets.map((p) => p.planet), ['jupiter'])
  assert.deepEqual(a('tree-family').spread.home.map((h) => `${h.index}:${h.via}`), ['3:planet', '4:planet'])
  assert.deepEqual(a('tree-family').astrology.rulerships.map((x) => `${x.planet}>${x.sign}`), ['jupiter>pisces'])
  assert.deepEqual(primary('tree-family').slice(0, 2), ['planet#3:jupiter', 'planet#4:mars'])
  assert.deepEqual(a('tree-hometown').spread.home.map((h) => h.index), [8])
  assert.deepEqual(a('tree-hometown').tree.connected, [9])
  assert.deepEqual(primary('tree-hometown'), ['planet#9:saturn'])
  assert.deepEqual(a('tree-hometown').astrology.planets.map((p) => p.planet), ['sun'])
  // 黃道十二宮
  assert.deepEqual(a('zodiac-new-year').spread.home.map((h) => h.index), [0])
  assert.deepEqual(a('zodiac-new-year').spread.ruler.map((h) => h.index), [7])
  assert.deepEqual(a('zodiac-new-year').astrology.rulerships.map((x) => `${x.planet}>${x.sign}`), ['mars>aries'])
  assert.deepEqual(r('zodiac-new-year').sky.retrograde, ['saturn'])
  assert.deepEqual(a('zodiac-finance').birth.matches.map((m) => `${m.kind}#${m.index}`), ['decan#2'])
  assert.deepEqual(a('zodiac-finance').spread.home.map((h) => h.index), [0])
  assert.deepEqual(a('zodiac-finance').spread.ruler.map((h) => h.index), [11])
  assert.ok(a('zodiac-finance').dignity.blocked.length >= 5)
  assert.deepEqual(a('zodiac-partner').spread.home.map((h) => h.index), [2])
  assert.deepEqual(a('zodiac-partner').spread.ruler.map((h) => h.index), [6])
  assert.equal(primary('zodiac-partner')[0], 'planet#6:venus')
  assert.ok(r('zodiac-partner').sky.retrograde.includes('venus'))
})

test('手寫解讀：照 AI 解讀的寫完檢查跑過、有天時與結構、每張牌都講到、來源 2～3 行', () => {
  const { readings: list } = buildGuideReadings()
  assert.equal(list.length, 18)
  for (const { key, reading, narration } of list) {
    assert.equal(narration.kind, 'sample', key)
    assert.equal(narration.label, NOTICE)
    // 和真的 AI 解讀同一套檢查：正逆位、偉特名稱、沒提到今日旬牌
    assert.deepEqual(checkThothNarration(narration.text, { decanCard: reading.sky.sun.decanCard }), [], key)
    assert.ok(narration.text.includes('## 天時與結構'), key)
    for (const entry of reading.cards) assert.ok(narration.text.includes(entry.card.nameZh), `${key}: ${entry.card.nameZh}`)
    assert.ok(!/AI|規則|程式/.test(narration.text), `${key}: 正文不提系統用語`)
    assert.ok(narration.sources.length >= 2 && narration.sources.length <= 3, key)
    for (const source of narration.sources) assert.equal(source.label, RULE_LABELS[source.rule])
    // 長度接近真的 AI 輸出（系統提示：單張 1000～1500、三到五張 1800～2800、十張以上 3000～4500，留一成餘裕）
    const chars = narration.text.replace(/[\s#*\-|>`]/g, '').length
    const [min, max] = reading.cards.length === 1 ? [1000, 1500] : reading.cards.length <= 5 ? [1800, 2800] : [3000, 4500]
    assert.ok(chars >= min * 0.9 && chars <= max * 1.15, `${key}: ${chars} 字`)
  }
})

test('解讀檔的格式錯了就在啟動時失敗', () => {
  const body = '正文'
  assert.throws(() => parseNarration('x', body), /這段解讀從哪來/)
  assert.throws(() => parseNarration('x', `${body}\n## 這段解讀從哪來\n- nope：說明\n- sky：說明`), /來源格式/)
  assert.throws(() => parseNarration('x', `${body}\n## 這段解讀從哪來\n- sky：只有一行`), /2～3 行/)
  const ok = parseNarration('x', `${body}\r\n## 這段解讀從哪來\r\n- sky：甲\r\n- dignity：乙\r\n`)
  assert.equal(ok.text, '正文')
  assert.deepEqual(ok.sources.map((s) => s.rule), ['sky', 'dignity'])
})

function rawGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
    }).on('error', reject)
  })
}

test('GET /api/thoth/guide/readings：不用登入、不含牌義、預先壓縮、ETag 與 304、gzip 不超過 120KB', async () => {
  const app = express()
  // 其他端點都要登入；這裡的 requireAuth 一律擋，確認案例集在它前面
  app.use('/api/thoth', createThothRouter({ requireAuth: (_req, res) => res.status(401).json({ message: '請先登入。' }) }))
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance))
  })
  try {
    const base = `http://127.0.0.1:${server.address().port}`
    const url = `${base}/api/thoth/guide/readings?v=1`
    const zipped = await rawGet(url, { 'Accept-Encoding': 'gzip' })
    assert.equal(zipped.status, 200)
    assert.equal(zipped.headers['content-encoding'], 'gzip')
    assert.equal(zipped.headers['cache-control'], 'public, max-age=300')
    assert.ok(zipped.body.length < 120 * 1024, `gzip ${zipped.body.length} bytes`)
    const body = JSON.parse(zlib.gunzipSync(zipped.body))
    assert.equal(body.notice, NOTICE)
    assert.equal(body.readings.length, 18)
    for (const item of body.readings) {
      assert.deepEqual(Object.keys(item).sort(), ['key', 'narration', 'reading'])
      // 牌義要登入才看得到（v30 D2）：牌只有名稱與圖
      for (const entry of item.reading.cards) assert.deepEqual(Object.keys(entry.card).sort(), ['element', 'id', 'image', 'nameEn', 'nameZh', 'slug'])
    }
    // 牌義的欄位：meaning、celticHints（牌的受阻說法也叫 blocked，和分析的 dignity.blocked 索引清單同名，所以不用它判斷；有牌義一定有 meaning）
    assert.doesNotMatch(zlib.gunzipSync(zipped.body).toString(), /"meaning"|"celticHints"|"blocked":{/)

    const again = await rawGet(url, { 'Accept-Encoding': 'gzip', 'If-None-Match': zipped.headers.etag })
    assert.equal(again.status, 304)
    assert.equal(again.body.length, 0)
    // 和 /guide 的 ETag 不同
    const guide = await rawGet(`${base}/api/thoth/guide`, { 'Accept-Encoding': 'gzip' })
    assert.notEqual(guide.headers.etag, zipped.headers.etag)
    // 其他端點照樣要登入
    assert.equal((await fetch(`${base}/api/thoth/cards`)).status, 401)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
})

// 牌義要登入才看得到（v30 D2），案例集是公開的：解讀不能逐字搬牌義原文（2026-12-08 api-reviewer 發現 16 整句、200 多段照抄）。
// 比對時拿掉標點與空白，連續 12 個字和 meaning、blocked、celticHints 任何一句相同就算
test('手寫解讀沒有逐字照抄牌義原文（連續 12 字）', () => {
  const N = 12
  const strip = (text) => text.replace(/[s，。、；：！？「」『』（）()“”"',.-—…·]/g, '')
  const grams = new Map()
  const add = (value, where) => {
    if (typeof value === 'string') {
      const text = strip(value)
      for (let i = 0; i + N <= text.length; i++) grams.set(text.slice(i, i + N), where)
    } else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) add(inner, `${where}.${key}`)
    }
  }
  for (const card of cards) {
    add(card.meaning, `${card.slug}.meaning`)
    add(card.blocked, `${card.slug}.blocked`)
    add(card.celticHints, `${card.slug}.celticHints`)
  }
  const copied = []
  for (const { key, narration } of buildGuideReadings().readings) {
    const text = strip([narration.text, ...narration.sources.map((source) => source.text)].join(''))
    for (let i = 0; i + N <= text.length; i++) {
      const where = grams.get(text.slice(i, i + N))
      if (where) {
        copied.push(`${key}：「${text.slice(i, i + N)}」← ${where}`)
        i += N - 1
      }
    }
  }
  assert.deepEqual(copied, [])
})

test('解讀檔和案例一一對應，資料夾裡沒有多的檔', () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const files = fs.readdirSync(path.join(__dirname, '../src/data/thoth/guideReadings')).sort()
  assert.deepEqual(files, READING_CASES.map((item) => `${item.key}.md`).sort())
})

test('公開的手冊端點有每 IP 限速（預設每分鐘 30 次，/guide 與 /guide/readings 共用；可注入）', async () => {
  let hits = 0
  const guideLimiter = (_req, res, next) => (++hits > 2 ? res.status(429).json({ message: '讀取太頻繁了，請稍後再試。' }) : next())
  const app = express()
  app.use('/api/thoth', createThothRouter({ requireAuth: (_req, res) => res.status(401).end(), guideLimiter }))
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance))
  })
  try {
    const base = `http://127.0.0.1:${server.address().port}`
    assert.equal((await fetch(`${base}/api/thoth/guide`)).status, 200)
    assert.equal((await fetch(`${base}/api/thoth/guide/readings`)).status, 200)
    assert.equal((await fetch(`${base}/api/thoth/guide/readings`)).status, 429)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }

  // 預設的限速器：同一個 IP 兩條加起來第 31 次被擋
  const app2 = express()
  app2.use('/api/thoth', createThothRouter({ requireAuth: (_req, res) => res.status(401).end() }))
  const server2 = await new Promise((resolve) => {
    const instance = app2.listen(0, () => resolve(instance))
  })
  try {
    const base = `http://127.0.0.1:${server2.address().port}`
    const statuses = []
    for (let i = 0; i < 31; i++) {
      const res = await fetch(`${base}/api/thoth/guide${i % 2 ? '/readings' : ''}`, { method: 'HEAD' })
      statuses.push(res.status)
    }
    assert.deepEqual(statuses.slice(0, 30), Array(30).fill(200))
    assert.equal(statuses[30], 429)
  } finally {
    server2.closeAllConnections()
    await new Promise((resolve) => server2.close(resolve))
  }
})
