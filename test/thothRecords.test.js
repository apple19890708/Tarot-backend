// 托特紀錄（v30 階段 7，3-9、3-16）：保存、列表、詳情（用存下的抽牌時間重算）、刪除（連同日記）、
// 只看自己的、上限 100 筆、抽牌時間的範圍、月曆 deck、日記 target、刪帳號清單。全部用假的 model，不連資料庫
const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')

const ThothReading = require('../src/models/ThothReading')
const { MAX_THOTH_READINGS_PER_USER, thothSummary } = ThothReading
const { createThothRouter } = require('../src/routes/thoth')
const { createDailyCardRouter } = require('../src/routes/dailyCard')
const { createJournalRouter } = require('../src/routes/journal')
const { USER_DATA_MODELS } = require('../src/services/accountDeletion')
const JournalEntry = require('../src/models/JournalEntry')
const { cardById } = require('../src/data/thoth/cards')
const { spreads } = require('../src/data/thoth/spreads')
const { skyAt } = require('../src/lib/astro/sky')

const OWNER = '507f1f77bcf86cd799439011'
const OTHER = '507f1f77bcf86cd799439012'
const NOW = new Date('2026-12-04T04:03:00Z')
const spreadName = (key) => spreads.find((s) => s.key === key).name

async function withServer(app, run) {
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance))
  })
  try {
    await run(`http://127.0.0.1:${server.address().port}`)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
}

// 查詢物件：可以接 sort／skip／limit／select／lean，也可以直接 await
function query(rows, single = false) {
  const state = { skip: 0, limit: Infinity, sort: null }
  const run = () => {
    let list = Array.isArray(rows) ? [...rows] : rows
    if (single) return list
    if (state.sort) list.sort((a, b) => b.createdAt - a.createdAt || String(b._id).localeCompare(String(a._id)))
    return list.slice(state.skip, state.skip + state.limit)
  }
  const q = {
    sort: (spec) => ((state.sort = spec), q),
    skip: (n) => ((state.skip = n), q),
    limit: (n) => ((state.limit = n), q),
    select: () => q,
    lean: () => q,
    then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
  }
  return q
}

function matches(doc, filter) {
  return Object.entries(filter).every(([key, value]) => {
    if (key === 'createdAt') return doc.createdAt >= value.$gte && doc.createdAt < value.$lt
    if (value && typeof value === 'object' && Array.isArray(value.$in)) return value.$in.map(String).includes(String(doc[key]))
    return String(doc[key]) === String(value)
  })
}

// 用真的 mongoose model 建文件（會跑 schema 驗證），存在記憶體
function fakeThothReadings() {
  const rows = []
  let clock = Date.UTC(2026, 11, 4, 0, 0, 0)
  return {
    rows,
    async create(data) {
      const doc = new ThothReading(data)
      await doc.validate()
      doc.createdAt = new Date(clock)
      clock += 1000
      rows.push(doc)
      return doc
    },
    countDocuments: async (filter) => rows.filter((doc) => matches(doc, filter)).length,
    find: (filter) => query(rows.filter((doc) => matches(doc, filter))),
    findOne: (filter) => query(rows.find((doc) => matches(doc, filter)) || null, true),
    async deleteOne(filter) {
      const index = rows.findIndex((doc) => matches(doc, filter))
      if (index < 0) return { deletedCount: 0 }
      rows.splice(index, 1)
      return { deletedCount: 1 }
    },
    async deleteMany(filter) {
      const before = rows.length
      for (let i = rows.length - 1; i >= 0; i -= 1) if (matches(rows[i], filter)) rows.splice(i, 1)
      return { deletedCount: before - rows.length }
    },
  }
}

function fakeJournal() {
  const calls = []
  return { calls, deleteMany: async (filter) => (calls.push(filter), { deletedCount: 1 }) }
}

function recordsApp({ readings = fakeThothReadings(), journal = fakeJournal(), now = () => NOW, ensureDatabase } = {}) {
  const app = express()
  app.use(express.json())
  const requireAuth = (req, res, next) => {
    const user = req.get('x-user')
    if (!user) return res.status(401).json({ message: '請先登入。' })
    req.auth = { userId: user, role: 'member' }
    next()
  }
  app.use('/api/thoth', createThothRouter({ requireAuth, rng: () => 0, now, ThothReading: readings, JournalEntry: journal, ...(ensureDatabase ? { ensureDatabase } : {}) }))
  return { app, readings, journal }
}

const as = (user, method = 'GET', body) => ({
  method,
  headers: { ...(user ? { 'x-user': user } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {}),
})

test('保存 → 列表 → 詳情（用抽牌時間重算，和 manual 的回應相同）→ 刪除（連同日記）', async () => {
  const { app, journal, readings } = recordsApp()
  await withServer(app, async (base) => {
    const input = { question: '工作要不要換', spreadKey: 'dignity-3', cards: [16, 40, 71], birthDecan: 24, birthDecanAlt: 25 }
    const drawn = await (await fetch(`${base}/api/thoth/readings/manual`, as(OWNER, 'POST', input))).json()
    assert.equal(drawn.at, '2026-12-04T04:00:00.000Z')

    // 前端把抽牌回應的 at 送回來；分析、文字一概不收
    const saved = await fetch(`${base}/api/thoth/readings`, as(OWNER, 'POST', { ...input, mode: 'draw', at: drawn.at, analysis: 'fake', overview: 'fake' }))
    assert.equal(saved.status, 201)
    const { id, createdAt } = await saved.json()
    assert.match(id, /^[a-f0-9]{24}$/)
    assert.ok(createdAt)
    const stored = readings.rows[0]
    assert.equal(stored.skyAt.toISOString(), drawn.at)
    assert.equal(stored.birthDecan, 24)
    assert.equal(stored.birthDecanAlt, 25)
    assert.equal(stored.domain, null, '使用者沒選類型就存 null，讀取時再看關鍵詞')
    assert.equal(stored.analysis, undefined)

    const list = await (await fetch(`${base}/api/thoth/readings`, as(OWNER))).json()
    assert.equal(list.total, 1)
    assert.equal(list.page, 1)
    assert.equal(list.pageSize, 20)
    assert.deepEqual(list.readings[0], {
      id,
      question: '工作要不要換',
      domain: null,
      spreadKey: 'dignity-3',
      spreadName: spreadName('dignity-3'),
      cardCount: 3,
      cards: [16, 40, 71].map((cardId) => ({ id: cardId, nameZh: cardById.get(cardId).nameZh })),
      hasNarration: false,
      skyAt: drawn.at,
      createdAt: list.readings[0].createdAt,
    })

    const detail = await (await fetch(`${base}/api/thoth/readings/${id}`, as(OWNER))).json()
    assert.equal(detail.id, id)
    assert.equal(detail.narration, null)
    assert.equal(detail.mode, 'draw')
    const { id: _id, createdAt: _c, narration: _n, mode: _m, ...rest } = detail
    const { mode: _dm, ...expected } = drawn
    assert.deepEqual(rest, expected, '詳情和當時抽牌的回應一樣（星空、本命旬、分析、文字）')

    assert.equal((await fetch(`${base}/api/thoth/readings/${id}`, as(OWNER, 'DELETE'))).status, 200)
    assert.deepEqual(journal.calls, [{ user: OWNER, targetKind: 'thoth', targetId: id }])
    assert.equal((await fetch(`${base}/api/thoth/readings/${id}`, as(OWNER))).status, 404)
    assert.equal((await (await fetch(`${base}/api/thoth/readings`, as(OWNER))).json()).total, 0)
  })
})

test('詳情的星空用存下的抽牌時間，不是讀取的時間', async () => {
  const readings = fakeThothReadings()
  let clock = NOW
  const { app } = recordsApp({ readings, now: () => clock })
  await withServer(app, async (base) => {
    const { id } = await (await fetch(`${base}/api/thoth/readings`, as(OWNER, 'POST', { spreadKey: 'single', cards: [0] }))).json()
    // 沒送 at：當成現在
    assert.equal(readings.rows[0].skyAt.getTime(), NOW.getTime())
    clock = new Date('2027-03-01T00:00:00Z')
    const detail = await (await fetch(`${base}/api/thoth/readings/${id}`, as(OWNER))).json()
    assert.deepEqual(detail.sky, JSON.parse(JSON.stringify(skyAt(NOW))))
    assert.notEqual(detail.sky.sun.sign, skyAt(clock).sun.sign)
    assert.equal(detail.companion.card.slug, detail.sky.sun.decanCard, '單張牌陣的今日旬牌也是抽牌那天的')
  })
})

test('保存的驗證：和 manual 相同（牌號、張數、問題、類型、本命旬）、抽牌方式、抽牌時間的範圍', async () => {
  const { app, readings } = recordsApp()
  await withServer(app, async (base) => {
    const post = (body) => fetch(`${base}/api/thoth/readings`, as(OWNER, 'POST', body))
    const ok = { spreadKey: 'dignity-3', cards: [1, 2, 3] }
    assert.equal((await post({ ...ok, cards: [1, 2] })).status, 400)
    assert.equal((await post({ ...ok, cards: [1, 1, 2] })).status, 400)
    assert.equal((await post({ ...ok, cards: [1, 2, 78] })).status, 400)
    assert.equal((await post({ ...ok, cards: [1, 2, '3'] })).status, 400)
    assert.equal((await post({ ...ok, spreadKey: 'nope' })).status, 400)
    assert.equal((await post({ ...ok, domain: 'stock' })).status, 400)
    assert.equal((await post({ ...ok, question: 'x'.repeat(501) })).status, 400)
    assert.equal((await post({ ...ok, birthDecan: 36 })).status, 400)
    assert.equal((await post({ ...ok, birthDecan: 3, birthDecanAlt: 5 })).status, 400)
    assert.equal((await post({ ...ok, birthDecanAlt: 5 })).status, 400)
    assert.equal((await post({ ...ok, mode: 'fan' })).status, 400)
    // 抽牌時間：要含時區的 ISO、不能晚於現在 5 分鐘以上、不能早於 7 天前
    for (const at of ['2026-12-04', '2026-12-04T04:00:00', 1764820800000, '2026-02-30T00:00:00Z', 'now']) {
      const res = await post({ ...ok, at })
      assert.equal(res.status, 400, String(at))
    }
    const tooLate = await post({ ...ok, at: '2026-12-04T04:09:00Z' })
    assert.equal(tooLate.status, 400)
    assert.equal((await tooLate.json()).message, 'at 要是這 7 天內的抽牌時間。')
    assert.equal((await post({ ...ok, at: '2026-11-27T04:02:00Z' })).status, 400)
    assert.equal(readings.rows.length, 0, '驗證沒過的都沒有寫入')

    assert.equal((await post({ ...ok, at: '2026-12-04T04:07:00Z' })).status, 201, '時鐘差 5 分鐘內可以')
    assert.equal((await post({ ...ok, at: '2026-11-27T04:04:00+00:00' })).status, 201, '7 天內可以')
    assert.equal((await post({ ...ok, at: null, mode: null })).status, 201, 'null 當成沒送')
    // 先解讀、後保存（階段 8）：文字照存，checks 由後端算（「逆位」→ orientation），前端送的 checks 不收
    assert.equal((await post({ ...ok, narration: { text: 'x'.repeat(20001) } })).status, 400)
    assert.equal((await post({ ...ok, narration: { text: '聖杯五逆位，今日旬牌也提醒你', model: 'm', checks: ['fake'] } })).status, 201)
  })
  assert.deepEqual(
    readings.rows.map((doc) => doc.skyAt.toISOString()),
    ['2026-12-04T04:07:00.000Z', '2026-11-27T04:04:00.000Z', NOW.toISOString(), NOW.toISOString()],
  )
  assert.deepEqual(
    readings.rows.map((doc) => doc.mode),
    ['manual', 'manual', 'manual', 'manual'],
  )
  assert.ok(readings.rows.slice(0, 3).every((doc) => doc.narration === null))
  const withAi = readings.rows[3].narration
  assert.equal(withAi.text, '聖杯五逆位，今日旬牌也提醒你')
  assert.equal(withAi.model, 'm')
  assert.deepEqual([...withAi.checks], ['orientation'])
})

test('只看得到、刪得到自己的；id 格式不對一律 404；沒登入 401', async () => {
  const { app } = recordsApp()
  await withServer(app, async (base) => {
    const { id } = await (await fetch(`${base}/api/thoth/readings`, as(OWNER, 'POST', { spreadKey: 'single', cards: [5] }))).json()
    assert.equal((await fetch(`${base}/api/thoth/readings/${id}`, as(OTHER))).status, 404)
    assert.equal((await fetch(`${base}/api/thoth/readings/${id}`, as(OTHER, 'DELETE'))).status, 404)
    assert.equal((await (await fetch(`${base}/api/thoth/readings`, as(OTHER))).json()).total, 0)
    for (const bad of ['abc', '507f1f77bcf8', `${id}0`, 'draw']) {
      assert.equal((await fetch(`${base}/api/thoth/readings/${bad}`, as(OWNER))).status, 404, bad)
      assert.equal((await fetch(`${base}/api/thoth/readings/${bad}`, as(OWNER, 'DELETE'))).status, 404, bad)
    }
    assert.equal((await fetch(`${base}/api/thoth/readings`, as(null))).status, 401)
    assert.equal((await fetch(`${base}/api/thoth/readings`, as(null, 'POST', { spreadKey: 'single', cards: [5] }))).status, 401)
    assert.equal((await fetch(`${base}/api/thoth/readings/${id}`, as(null))).status, 401)
    assert.equal((await fetch(`${base}/api/thoth/readings/${id}`, as(null, 'DELETE'))).status, 401)
    assert.equal((await fetch(`${base}/api/thoth/readings/${id}`, as(OWNER))).status, 200)
  })
})

test('列表分頁：新到舊、pageSize 上限 50、頁碼不合法當第 1 頁', async () => {
  const { app } = recordsApp()
  await withServer(app, async (base) => {
    for (let i = 0; i < 3; i += 1) await fetch(`${base}/api/thoth/readings`, as(OWNER, 'POST', { spreadKey: 'single', cards: [i], question: `第 ${i} 筆` }))
    const page2 = await (await fetch(`${base}/api/thoth/readings?page=2&pageSize=2`, as(OWNER))).json()
    assert.deepEqual([page2.page, page2.pageSize, page2.total], [2, 2, 3])
    assert.deepEqual(
      page2.readings.map((r) => r.question),
      ['第 0 筆'],
    )
    const first = await (await fetch(`${base}/api/thoth/readings?page=-1&pageSize=999`, as(OWNER))).json()
    assert.deepEqual([first.page, first.pageSize], [1, 50])
    assert.deepEqual(
      first.readings.map((r) => r.question),
      ['第 2 筆', '第 1 筆', '第 0 筆'],
    )
  })
})

test('每人最多 100 筆：超過從最舊的刪，連同它們的日記；別人的不受影響', async () => {
  const { app, readings, journal } = recordsApp()
  await withServer(app, async (base) => {
    await fetch(`${base}/api/thoth/readings`, as(OWNER, 'POST', { spreadKey: 'single', cards: [1] }))
    await fetch(`${base}/api/thoth/readings`, as(OTHER, 'POST', { spreadKey: 'single', cards: [1] }))
    for (let i = 0; i < MAX_THOTH_READINGS_PER_USER; i += 1) {
      await fetch(`${base}/api/thoth/readings`, as(OWNER, 'POST', { spreadKey: 'single', cards: [2] }))
    }
  })
  assert.equal(readings.rows.filter((doc) => String(doc.user) === OWNER).length, MAX_THOTH_READINGS_PER_USER)
  assert.equal(readings.rows.filter((doc) => String(doc.user) === OTHER).length, 1)
  assert.ok(readings.rows.every((doc) => !(String(doc.user) === OWNER && doc.cards[0] === 1)), '最舊那筆應該被刪')
  const trimCall = journal.calls.find((call) => call.targetKind === 'thoth' && call.targetId?.$in)
  assert.ok(trimCall)
  assert.equal(trimCall.targetId.$in.length, 1)
})

test('存下的資料不完整（牌陣張數對不上、星空時間超出範圍）回 409，不是 500', async () => {
  const readings = fakeThothReadings()
  // 直接塞進記憶體，模擬之後牌陣改版或資料被改壞
  const broken = [
    new ThothReading({ user: OWNER, spreadKey: 'dignity-3', cards: [1, 2], skyAt: NOW }),
    new ThothReading({ user: OWNER, spreadKey: 'single', cards: [1], skyAt: new Date('1800-01-01T00:00:00Z') }),
  ]
  for (const doc of broken) {
    doc.createdAt = NOW
    readings.rows.push(doc)
  }
  const { app } = recordsApp({ readings })
  await withServer(app, async (base) => {
    for (const doc of broken) {
      const res = await fetch(`${base}/api/thoth/readings/${doc._id}`, as(OWNER))
      assert.equal(res.status, 409)
      assert.equal((await res.json()).message, '這筆紀錄的資料不完整，無法重新解讀。')
    }
  })
})

test('資料庫沒連上：紀錄端點走 ensureDatabase，抽牌不受影響', async () => {
  const ensureDatabase = (res) => (res.status(503).json({ message: '資料庫尚未連線。' }), false)
  const { app } = recordsApp({ ensureDatabase })
  await withServer(app, async (base) => {
    assert.equal((await fetch(`${base}/api/thoth/readings`, as(OWNER, 'POST', { spreadKey: 'single', cards: [1] }))).status, 503)
    assert.equal((await fetch(`${base}/api/thoth/readings`, as(OWNER))).status, 503)
    assert.equal((await fetch(`${base}/api/thoth/readings/507f1f77bcf86cd799439099`, as(OWNER))).status, 503)
    assert.equal((await fetch(`${base}/api/thoth/readings/507f1f77bcf86cd799439099`, as(OWNER, 'DELETE'))).status, 503)
    assert.equal((await fetch(`${base}/api/thoth/readings/draw`, as(OWNER, 'POST', { spreadKey: 'single' }))).status, 200)
  })
})

test('ThothReading schema：牌號範圍與重複、牌陣、類型、旬編號、抽牌時間必填；索引', async () => {
  const base = { user: OWNER, spreadKey: 'dignity-3', cards: [1, 2, 3], skyAt: NOW }
  await new ThothReading(base).validate()
  await new ThothReading({ ...base, spreadKey: 'zodiac-12', cards: Array.from({ length: 12 }, (_, i) => i + 66), birthDecan: 35, birthDecanAlt: 0 }).validate()
  const bad = [
    { cards: [1, 1, 2] },
    { cards: [1, 2, 78] },
    { cards: [-1, 2, 3] },
    { cards: [] },
    { cards: Array.from({ length: 13 }, (_, i) => i) },
    { spreadKey: 'nope' },
    { domain: 'stock' },
    { birthDecan: 36 },
    { birthDecan: 1.5 },
    { birthDecanAlt: -1 },
    { mode: 'fan' },
    { skyAt: undefined },
    { question: 'x'.repeat(501) },
  ]
  for (const patch of bad) {
    await assert.rejects(new ThothReading({ ...base, ...patch }).validate(), undefined, JSON.stringify(patch))
  }
  assert.deepEqual(
    ThothReading.schema.indexes().map(([fields]) => fields),
    [{ user: 1, createdAt: -1 }],
  )
})

test('列表摘要：只列前 5 張牌名；有 AI 解讀才 hasNarration', () => {
  const doc = { _id: 'x1', question: '', domain: null, spreadKey: 'zodiac-12', spreadName: '黃道', cards: Array.from({ length: 12 }, (_, i) => i), skyAt: NOW, createdAt: NOW }
  const summary = thothSummary(doc, cardById)
  assert.equal(summary.cardCount, 12)
  assert.deepEqual(
    summary.cards.map((c) => c.id),
    [0, 1, 2, 3, 4],
  )
  assert.equal(summary.cards[0].nameZh, cardById.get(0).nameZh)
  assert.equal(summary.hasNarration, false)
  assert.equal(thothSummary({ ...doc, narration: { text: '解讀' } }, cardById).hasNarration, true)
})

// ---- 月曆 ----

function calendarApp({ thothRows, user }) {
  const empty = { find: () => query([]), findOne: () => query(null, true) }
  const tarot = [{ _id: 't1', user: OWNER, question: '塔羅的', spreadName: '時間之流', createdAt: new Date('2026-12-04T03:00:00Z'), cards: [{ nameZh: '愚人', orientation: 'upright' }] }]
  const journals = [
    { _id: 'j1', user: OWNER, targetKind: 'thoth', targetId: 'abc', title: '托特日記', text: '', outcome: null, entryDate: '2026-12-04' },
    { _id: 'j2', user: OWNER, targetKind: 'lenormand', targetId: 'def', title: '雷諾曼日記', text: '', outcome: null, entryDate: '2026-12-04' },
  ]
  const app = express()
  const auth = (req, _res, next) => {
    req.auth = { userId: OWNER, role: user.role }
    req.user = user
    next()
  }
  app.use(
    '/api',
    createDailyCardRouter({
      ensureDatabase: () => true,
      requireAuth: auth,
      optionalAuth: auth,
      DailyCard: empty,
      Card: { find: () => query([]), findById: () => query(null, true) },
      Reading: { find: (filter) => query(tarot.filter((doc) => matches(doc, filter))) },
      JournalEntry: { find: (filter) => query(journals.filter((doc) => doc.entryDate >= filter.entryDate.$gte && filter.targetKind.$in.includes(doc.targetKind))) },
      LenormandReading: { find: () => query([]) },
      ThothReading: { find: (filter) => query(thothRows.filter((doc) => matches(doc, filter))) },
      now: () => new Date('2026-12-04T08:00:00Z'),
    }),
  )
  return app
}

test('月曆：托特紀錄帶 deck thoth、列前 5 張牌名，和塔羅依時間混排；沒有雷諾曼權限也列托特紀錄與日記', async () => {
  const thothRows = [
    { _id: 'h1', user: OWNER, question: '托特的', spreadName: '元素尊貴三張', createdAt: new Date('2026-12-04T05:00:00Z'), cards: [16, 40, 71] },
    { _id: 'h2', user: OWNER, question: '黃道', spreadName: '黃道十二宮', createdAt: new Date('2026-12-04T01:00:00Z'), cards: Array.from({ length: 12 }, (_, i) => i + 22) },
    { _id: 'h3', user: OTHER, question: '別人的', spreadName: '單張', createdAt: new Date('2026-12-04T02:00:00Z'), cards: [0] },
  ]
  const member = { role: 'member', lenormandAccess: false, canUseLenormand: () => false }
  await withServer(calendarApp({ thothRows, user: member }), async (base) => {
    const body = await (await fetch(`${base}/api/calendar?month=2026-12`)).json()
    const day = body.days.find((d) => d.date === '2026-12-04')
    assert.deepEqual(
      day.readings.map((r) => [r.id, r.deck]),
      [
        ['h1', 'thoth'],
        ['t1', 'tarot'],
        ['h2', 'thoth'],
      ],
    )
    assert.deepEqual(
      day.readings[0].cards,
      [16, 40, 71].map((id) => cardById.get(id).nameZh),
    )
    assert.equal(day.readings[2].cards.length, 5)
    assert.deepEqual(
      day.journals.map((j) => j.target),
      ['thoth:abc'],
    )
  })
})

// ---- 日記 ----

test('日記：thoth:<id> 要是本人的托特紀錄，不需要雷諾曼權限', async () => {
  const entries = []
  const match = (row, filter) => Object.entries(filter).every(([key, value]) => String(row[key]) === String(value))
  const Journal = {
    find: (filter) => query(entries.filter((row) => match(row, filter))),
    countDocuments: async (filter) => entries.filter((row) => match(row, filter)).length,
    create: async (data) => {
      const row = { _id: `5f00000000000000000000${String(entries.length + 1).padStart(2, '0')}`, createdAt: new Date(), updatedAt: new Date(), ...data }
      entries.push(row)
      return row
    },
  }
  const MINE = 'aaaaaaaaaaaaaaaaaaaaaaaa'
  const THEIRS = 'bbbbbbbbbbbbbbbbbbbbbbbb'
  const app = express()
  app.use(express.json())
  app.use(
    '/api',
    createJournalRouter({
      ensureDatabase: () => true,
      requireAuth: (req, _res, next) => {
        req.auth = { userId: OWNER }
        req.user = { role: 'member', canUseLenormand: () => false }
        next()
      },
      JournalEntry: Journal,
      Reading: { findOne: () => query(null, true) },
      LenormandReading: { findOne: () => query(null, true) },
      ThothReading: { findOne: (filter) => query(filter._id === MINE && String(filter.user) === OWNER ? { _id: MINE } : null, true) },
      MarketAnalysis: { find: () => query([]) },
      MarketWatch: { find: () => query([]) },
      writeLimiter: (_req, _res, next) => next(),
      now: () => new Date('2026-12-04T02:00:00Z'),
    }),
  )
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '後來換了工作' }] }] }
  await withServer(app, async (base) => {
    const post = (target) => fetch(`${base}/api/journal`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target, content: doc }) })
    const created = await post(`thoth:${MINE}`)
    assert.equal(created.status, 201)
    assert.equal((await created.json()).entry.target, `thoth:${MINE}`)
    assert.equal((await post(`thoth:${THEIRS}`)).status, 404)
    assert.equal((await post('thoth:abc')).status, 400)
    const list = await (await fetch(`${base}/api/journal?target=thoth:${MINE}`)).json()
    assert.equal(list.entries.length, 1)
  })
})

test('刪帳號清單有 ThothReading；日記的 targetKind 有 thoth', () => {
  assert.ok(USER_DATA_MODELS.includes('ThothReading'))
  assert.ok(JournalEntry.TARGET_KINDS.includes('thoth'))
})
