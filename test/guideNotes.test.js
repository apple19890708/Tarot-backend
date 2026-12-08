// 學習手冊的書籤、畫重點與筆記（2026-12-05）：欄位驗證、只動得到自己的、上限
const test = require('node:test')
const assert = require('node:assert')
const express = require('express')

const { createGuideNotesRouter, parseCreate, parseNote, CHAPTERS } = require('../src/routes/guideNotes')
const { USER_DATA_MODELS } = require('../src/services/accountDeletion')

const OWNER = '507f1f77bcf86cd799439011'
const OTHER = '507f1f77bcf86cd799439022'

const highlight = (extra = {}) => ({ guide: 'thoth', chapter: 'cards', kind: 'highlight', quote: '大牌是線，不是點', prefix: '這裡先記得：', suffix: '。', ...extra })

test('欄位：畫重點沒帶顏色是黃色；書籤沒有顏色', () => {
  assert.equal(parseCreate(highlight()).value.color, 'yellow')
  assert.equal(parseCreate(highlight({ color: 'pink', note: '考前再看' })).value.note, '考前再看')
  const bookmark = parseCreate({ guide: 'thoth', chapter: 'tree', kind: 'bookmark', quote: '十個質點', label: '十個質點逐一看' })
  assert.equal(bookmark.value.color, null)
  assert.equal(bookmark.value.label, '十個質點逐一看')
})

const doc = (...content) => ({ type: 'doc', content })
const para = (...content) => ({ type: 'paragraph', content })
const text = (value, marks) => (marks ? { type: 'text', text: value, marks: marks.map((type) => ({ type })) } : { type: 'text', text: value })

test('有格式的筆記：整理出純文字；空的＝拿掉；不在白名單、太長的拒絕', () => {
  const content = doc(para(text('和第 3 章'), text('一起看', ['bold'])), { type: 'bulletList', content: [{ type: 'listItem', content: [para(text('宮廷牌'))] }] })
  const parsed = parseNote({ noteContent: content })
  assert.equal(parsed.value.note, '和第 3 章一起看\n宮廷牌')
  assert.deepEqual(parsed.value.noteContent, content)
  assert.deepEqual(parseNote({ noteContent: doc(para()) }).value, { note: '', noteContent: null })
  assert.deepEqual(parseNote({ noteContent: null }).value, { note: '', noteContent: null })
  assert.equal(parseNote({}), undefined)
  // 舊的送法：純文字
  assert.deepEqual(parseNote({ note: ' 考前再看 ' }).value, { note: '考前再看', noteContent: null })
  const bad = [
    { noteContent: 'x' },
    { noteContent: { type: 'paragraph' } },
    { noteContent: doc({ type: 'image', attrs: { src: 'javascript:alert(1)' } }) },
    { noteContent: doc(para(text('x', ['link']))) },
    { noteContent: doc(para(text('字'.repeat(2001)))) },
    { noteContent: doc(...Array.from({ length: 400 }, () => para(text('字字字字字字字字字字')))) },
    { noteContent: doc(para(text('x'))), note: 'x' },
  ]
  for (const body of bad) assert.ok(parseNote(body).error, JSON.stringify(body).slice(0, 80))
  assert.match(parseNote({ noteContent: doc({ type: 'image' }) }).error, /筆記/)
  assert.ok(parseCreate(highlight({ noteContent: { type: 'nope' } })).error)
  assert.equal(parseCreate(highlight({ noteContent: content })).value.note, '和第 3 章一起看\n宮廷牌')
})

test('欄位：不認得的手冊、章節、種類、顏色，空白或太長的文字一律拒絕', () => {
  const bad = [
    highlight({ guide: 'lenormand' }),
    highlight({ chapter: 'nope' }),
    highlight({ chapter: '__proto__' }),
    highlight({ chapter: 'constructor' }),
    highlight({ kind: 'note' }),
    highlight({ color: 'red' }),
    highlight({ color: { $ne: 1 } }),
    highlight({ quote: '   ' }),
    highlight({ quote: undefined }),
    highlight({ quote: 123 }),
    highlight({ quote: '字'.repeat(1001) }),
    highlight({ prefix: '字'.repeat(65) }),
    highlight({ note: '字'.repeat(2001) }),
    highlight({ note: { $gt: '' } }),
    { guide: 'thoth', chapter: 'tree', kind: 'bookmark', quote: 'x', color: 'yellow' },
  ]
  for (const body of bad) assert.ok(parseCreate(body).error, JSON.stringify(body))
})

test('章節清單和前端的八章一致；刪帳號會一起刪', () => {
  assert.deepEqual(CHAPTERS.thoth, ['start', 'elements', 'cards', 'tree', 'zodiac', 'example', 'practice', 'reference'])
  assert.ok(USER_DATA_MODELS.includes('GuideNote'))
})

// ---- API（假資料庫）----

function query(result) {
  const q = { sort: () => q, limit: () => q, lean: () => Promise.resolve(result) }
  return q
}

let nextId = 1
function fakeModel(rows = []) {
  const match = (row, filter) => Object.entries(filter).every(([key, value]) => String(row[key]) === String(value))
  return {
    rows,
    find: (filter) => query(rows.filter((row) => match(row, filter))),
    findOne: async (filter) => {
      const row = rows.find((r) => match(r, filter))
      return row ? Object.assign(row, { async save() { row.updatedAt = new Date() } }) : null
    },
    countDocuments: async (filter) => rows.filter((row) => match(row, filter)).length,
    create: async (data) => {
      const row = { _id: `5f0000000000000000000${String(nextId++).padStart(3, '0')}`, createdAt: new Date(), updatedAt: new Date(), ...data }
      rows.push(row)
      return row
    },
    deleteOne: async (filter) => {
      const index = rows.findIndex((row) => match(row, filter))
      if (index < 0) return { deletedCount: 0 }
      rows.splice(index, 1)
      return { deletedCount: 1 }
    },
  }
}

function appWith(GuideNote) {
  const app = express()
  app.use(express.json())
  const requireAuth = (req, res, next) => {
    const user = req.get('x-user')
    if (!user) return res.status(401).json({ message: '請先登入。' })
    req.auth = { userId: user }
    next()
  }
  const writeLimiter = (_req, _res, next) => next()
  app.use('/api', createGuideNotesRouter({ ensureDatabase: () => true, requireAuth, GuideNote, writeLimiter }))
  return app
}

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

const send = (user, body, method = 'POST') => ({ method, headers: { 'Content-Type': 'application/json', ...(user ? { 'x-user': user } : {}) }, body: JSON.stringify(body) })

test('沒登入一律 401（訪客不能用）', async () => {
  await withServer(appWith(fakeModel()), async (base) => {
    assert.equal((await fetch(`${base}/api/guide-notes?guide=thoth`)).status, 401)
    assert.equal((await fetch(`${base}/api/guide-notes`, send(null, highlight()))).status, 401)
  })
})

test('新增、列出、改顏色與筆記、刪除自己的', async () => {
  const model = fakeModel()
  await withServer(appWith(model), async (base) => {
    const created = await fetch(`${base}/api/guide-notes`, send(OWNER, highlight({ color: 'green' })))
    assert.equal(created.status, 201)
    const { note } = await created.json()
    assert.equal(note.color, 'green')
    assert.equal(note.quote, '大牌是線，不是點')
    assert.equal(model.rows[0].user, OWNER)

    const list = await (await fetch(`${base}/api/guide-notes?guide=thoth`, { headers: { 'x-user': OWNER } })).json()
    assert.deepEqual(list.notes.map((n) => n.id), [note.id])

    const updated = await (await fetch(`${base}/api/guide-notes/${note.id}`, send(OWNER, { color: 'blue', note: '和第 3 章一起看' }, 'PATCH'))).json()
    assert.equal(updated.note.color, 'blue')
    assert.equal(updated.note.note, '和第 3 章一起看')
    // 引用的文字與位置不能改
    await fetch(`${base}/api/guide-notes/${note.id}`, send(OWNER, { note: '', quote: '別的字', chapter: 'tree' }, 'PATCH'))
    assert.equal(model.rows[0].quote, '大牌是線，不是點')
    assert.equal(model.rows[0].chapter, 'cards')
    assert.equal(model.rows[0].note, '')
    // 有格式的筆記
    const rich = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '重點', marks: [{ type: 'highlight' }] }] }] }
    const richUpdated = await (await fetch(`${base}/api/guide-notes/${note.id}`, send(OWNER, { noteContent: rich }, 'PATCH'))).json()
    assert.equal(richUpdated.note.note, '重點')
    assert.deepEqual(richUpdated.note.noteContent, rich)
    assert.equal((await fetch(`${base}/api/guide-notes/${note.id}`, send(OWNER, { noteContent: { type: 'doc', content: [{ type: 'script' }] } }, 'PATCH'))).status, 400)
    const cleared = await (await fetch(`${base}/api/guide-notes/${note.id}`, send(OWNER, { noteContent: null }, 'PATCH'))).json()
    assert.equal(cleared.note.noteContent, null)
    assert.equal(cleared.note.note, '')

    assert.equal((await fetch(`${base}/api/guide-notes/${note.id}`, { method: 'DELETE', headers: { 'x-user': OWNER } })).status, 200)
    assert.equal(model.rows.length, 0)
  })
})

test('看不到、改不到、刪不到別人的；壞 id 當成不存在', async () => {
  const model = fakeModel()
  await withServer(appWith(model), async (base) => {
    const { note } = await (await fetch(`${base}/api/guide-notes`, send(OWNER, highlight()))).json()
    const list = await (await fetch(`${base}/api/guide-notes?guide=thoth`, { headers: { 'x-user': OTHER } })).json()
    assert.deepEqual(list.notes, [])
    assert.equal((await fetch(`${base}/api/guide-notes/${note.id}`, send(OTHER, { color: 'pink' }, 'PATCH'))).status, 404)
    assert.equal((await fetch(`${base}/api/guide-notes/${note.id}`, { method: 'DELETE', headers: { 'x-user': OTHER } })).status, 404)
    assert.equal((await fetch(`${base}/api/guide-notes/not-an-id`, { method: 'DELETE', headers: { 'x-user': OWNER } })).status, 404)
    assert.equal(model.rows.length, 1)
    assert.equal(model.rows[0].color, 'yellow')
  })
})

test('修改：書籤不能上色、顏色要在清單裡、沒東西要改是 400', async () => {
  const model = fakeModel()
  await withServer(appWith(model), async (base) => {
    const bookmark = (await (await fetch(`${base}/api/guide-notes`, send(OWNER, { guide: 'thoth', chapter: 'tree', kind: 'bookmark', quote: '十個質點' }))).json()).note
    assert.equal((await fetch(`${base}/api/guide-notes/${bookmark.id}`, send(OWNER, { color: 'yellow' }, 'PATCH'))).status, 400)
    // 書籤可以寫筆記
    assert.equal((await fetch(`${base}/api/guide-notes/${bookmark.id}`, send(OWNER, { note: '下次從這裡讀' }, 'PATCH'))).status, 200)
    const mark = (await (await fetch(`${base}/api/guide-notes`, send(OWNER, highlight()))).json()).note
    assert.equal((await fetch(`${base}/api/guide-notes/${mark.id}`, send(OWNER, { color: 'red' }, 'PATCH'))).status, 400)
    assert.equal((await fetch(`${base}/api/guide-notes/${mark.id}`, send(OWNER, {}, 'PATCH'))).status, 400)
    assert.equal((await fetch(`${base}/api/guide-notes?guide=nope`, { headers: { 'x-user': OWNER } })).status, 400)
  })
})

test('一本手冊最多 2000 筆', async () => {
  const rows = Array.from({ length: 2000 }, (_, i) => ({ _id: `r${i}`, user: OWNER, guide: 'thoth', createdAt: new Date() }))
  await withServer(appWith(fakeModel(rows)), async (base) => {
    assert.equal((await fetch(`${base}/api/guide-notes`, send(OWNER, highlight()))).status, 409)
    // 別人不受影響
    assert.equal((await fetch(`${base}/api/guide-notes`, send(OTHER, highlight()))).status, 201)
  })
})
