// 學習手冊的書籤、畫重點與筆記（2026-12-05）：欄位驗證、只動得到自己的、上限
const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const mongoose = require('mongoose')

const { createGuideNotesRouter, parseCreate, parseNote, bytesOf, CHAPTERS, MAX_NOTES_PER_GUIDE, MAX_BYTES_PER_GUIDE } = require('../src/routes/guideNotes')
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

test('章節清單和前端的九章一致（2026-12-08 加 practice、ai-readings）；刪帳號會一起刪', () => {
  assert.deepEqual(CHAPTERS.thoth, ['start', 'elements', 'cards', 'tree', 'zodiac', 'example', 'practice', 'ai-readings', 'reference'])
  assert.ok(USER_DATA_MODELS.includes('GuideNote'))
})

// ---- API（假資料庫）----

// select：記下要的欄位，lean 時只回那些（確認列表不讀 user、bytes）
function query(result, calls) {
  let fields = null
  const q = {
    sort: () => q,
    limit: (n) => {
      calls.limit = n
      return q
    },
    select: (value) => {
      fields = value.split(' ')
      calls.select = value
      return q
    },
    lean: () => Promise.resolve(fields ? result.map((row) => Object.fromEntries(['_id', ...fields].filter((key) => key in row).map((key) => [key, row[key]]))) : result),
  }
  return q
}

let nextId = 1
// onCreate：新增寫入後、再算一次之前呼叫，用來模擬同時送來的另一個請求
function fakeModel(rows = [], { onCreate } = {}) {
  const match = (row, filter) => Object.entries(filter).every(([key, value]) => String(row[key]) === String(value))
  const calls = {}
  return {
    rows,
    calls,
    find: (filter) => query(rows.filter((row) => match(row, filter)), calls),
    // 只支援 usageOf 的 $match + $group；沒有 bytes 的舊資料用整筆 JSON 大小代替 $bsonSize
    aggregate: async ([{ $match }, { $group }]) => {
      // aggregate 不會自動轉型：user 傳字串的話線上永遠對不到，用量算成 0，上限整個失效
      assert.ok($match.user instanceof mongoose.Types.ObjectId, 'aggregate 的 user 要轉成 ObjectId')
      assert.ok($group.bytes.$sum.$ifNull, '舊資料沒有 bytes 也要算進去')
      const mine = rows.filter((row) => match(row, $match))
      if (!mine.length) return []
      const bytes = mine.reduce((sum, row) => sum + (row.bytes ?? Buffer.byteLength(JSON.stringify(row))), 0)
      return [{ _id: null, count: mine.length, bytes }]
    },
    findOne: async (filter) => {
      // 和 mongoose 一樣：拿到的是副本，save 才寫回（沒 save 的修改不會留下）
      const row = rows.find((r) => match(r, filter))
      if (!row) return null
      return {
        ...row,
        // optimisticConcurrency：讀出之後有人先寫了（__v 不同）就丟 VersionError
        async save() {
          const { save: _save, ...data } = this
          if ((row.__v ?? 0) !== (data.__v ?? 0)) throw Object.assign(new Error('No matching document'), { name: 'VersionError' })
          Object.assign(row, data, { updatedAt: new Date(), __v: (row.__v ?? 0) + 1 })
          this.__v = row.__v
        },
      }
    },
    countDocuments: async (filter) => rows.filter((row) => match(row, filter)).length,
    create: async (data) => {
      const row = { _id: `5f0000000000000000000${String(nextId++).padStart(3, '0')}`, createdAt: new Date(), updatedAt: new Date(), __v: 0, ...data }
      rows.push(row)
      await onCreate?.(rows)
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

function appWith(GuideNote, { readLimiter = (_req, _res, next) => next() } = {}) {
  const app = express()
  app.use(express.json())
  const requireAuth = (req, res, next) => {
    const user = req.get('x-user')
    if (!user) return res.status(401).json({ message: '請先登入。' })
    req.auth = { userId: user }
    next()
  }
  const writeLimiter = (_req, _res, next) => next()
  app.use('/api', createGuideNotesRouter({ ensureDatabase: () => true, requireAuth, GuideNote, writeLimiter, readLimiter }))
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

test('一本手冊最多 500 筆（2026-12-08 從 2000 降下來）', async () => {
  const rows = Array.from({ length: MAX_NOTES_PER_GUIDE }, (_, i) => ({ _id: `r${i}`, user: OWNER, guide: 'thoth', createdAt: new Date(), bytes: 300 }))
  assert.equal(MAX_NOTES_PER_GUIDE, 500)
  await withServer(appWith(fakeModel(rows)), async (base) => {
    const full = await fetch(`${base}/api/guide-notes`, send(OWNER, highlight()))
    assert.equal(full.status, 409)
    assert.match((await full.json()).message, /500 筆/)
    // 別人不受影響
    assert.equal((await fetch(`${base}/api/guide-notes`, send(OTHER, highlight()))).status, 201)
  })
})

// 最壞的一筆：每個欄位都塞滿控制字元（JSON 裡一個字 6 個位元組），筆記 2000 字
const C = '\u0001'
const worstNote = () => ({
  guide: 'thoth',
  chapter: 'reference',
  kind: 'highlight',
  quote: C.repeat(1000),
  prefix: C.repeat(64),
  suffix: C.repeat(64),
  label: C.repeat(100),
  noteContent: doc(para(text(C.repeat(2000)))),
})

test('最壞情況：一直塞最大的筆，被 409 擋下時列表回應仍在 2MB 內（原本 2000 筆 × 約 32KB ＝ 60MB 以上）', async () => {
  const model = fakeModel()
  await withServer(appWith(model), async (base) => {
    const one = bytesOf(parseCreate(worstNote()).value)
    assert.ok(one > 30 * 1024, `一筆 ${one} bytes`)
    let created = 0
    for (;;) {
      const res = await fetch(`${base}/api/guide-notes`, send(OWNER, worstNote()))
      if (res.status === 409) {
        assert.match((await res.json()).message, /太多/)
        break
      }
      assert.equal(res.status, 201)
      created++
      assert.ok(created < MAX_NOTES_PER_GUIDE, '位元組上限沒有擋下來')
    }
    // 存下的 bytes 和實際回傳的大小一致
    const res = await fetch(`${base}/api/guide-notes?guide=thoth`, { headers: { 'x-user': OWNER } })
    const raw = Buffer.from(await res.arrayBuffer())
    const { notes } = JSON.parse(raw)
    assert.equal(notes.length, created)
    for (const note of notes) assert.equal(Buffer.byteLength(JSON.stringify(note)), one)
    assert.ok(raw.length <= 2 * 1024 * 1024, `列表 ${raw.length} bytes`)
    assert.ok(raw.length > MAX_BYTES_PER_GUIDE - one, '應該塞到接近上限才擋')
    // 列表不讀、不回傳 user 與 bytes
    assert.deepEqual(model.calls.select.split(' ').sort(), ['chapter', 'color', 'createdAt', 'guide', 'kind', 'label', 'note', 'noteContent', 'prefix', 'quote', 'suffix', 'updatedAt'])
    assert.equal(model.calls.limit, MAX_NOTES_PER_GUIDE)
    assert.equal(notes[0].user, undefined)
    assert.equal(notes[0].bytes, undefined)
  })
})

test('舊資料沒有 bytes 也算進上限；同時送來的請求擠破上限時撤回這一筆', async () => {
  // 舊資料（2026-12-08 前建立，沒有 bytes）：用整筆大小估
  // 52 筆 × 約 30KB，再加最大的一筆（約 31KB）就超過 1.5MB
  const legacy = Array.from({ length: 52 }, (_, i) => ({ _id: `old${i}`, user: OWNER, guide: 'thoth', createdAt: new Date(), quote: C.repeat(5000) }))
  await withServer(appWith(fakeModel(legacy)), async (base) => {
    assert.equal((await fetch(`${base}/api/guide-notes`, send(OWNER, worstNote()))).status, 409)
  })

  // 寫入前檢查通過，但寫入時另一個請求也塞了一大筆：寫完再算一次，超過就刪掉自己這筆
  const model = fakeModel([], {
    onCreate: (rows) => {
      if (rows.length === 1) rows.push({ _id: 'concurrent', user: OWNER, guide: 'thoth', createdAt: new Date(), bytes: MAX_BYTES_PER_GUIDE })
    },
  })
  await withServer(appWith(model), async (base) => {
    const res = await fetch(`${base}/api/guide-notes`, send(OWNER, highlight()))
    assert.equal(res.status, 409)
    assert.deepEqual(model.rows.map((row) => row._id), ['concurrent'])
  })
})

test('修改：筆記變長超過上限回 409，內容（含顏色）照舊；變短不擋', async () => {
  const model = fakeModel()
  await withServer(appWith(model), async (base) => {
    const { note } = await (await fetch(`${base}/api/guide-notes`, send(OWNER, highlight({ note: '短' })))).json()
    assert.equal(model.rows[0].bytes, bytesOf(model.rows[0]))
    // 其他筆把額度用到只剩一點點
    model.rows.push({ _id: 'filler', user: OWNER, guide: 'thoth', createdAt: new Date(), bytes: MAX_BYTES_PER_GUIDE - model.rows[0].bytes - 100 })
    const long = await fetch(`${base}/api/guide-notes/${note.id}`, send(OWNER, { color: 'pink', noteContent: doc(para(text('字'.repeat(500)))) }, 'PATCH'))
    assert.equal(long.status, 409)
    assert.equal(model.rows[0].note, '短')
    assert.equal(model.rows[0].color, 'yellow')
    assert.equal(model.rows[0].bytes, bytesOf(model.rows[0]))
    // 改顏色（大小不變或變短）照常
    assert.equal((await fetch(`${base}/api/guide-notes/${note.id}`, send(OWNER, { color: 'pink', note: '' }, 'PATCH'))).status, 200)
    assert.equal(model.rows[0].color, 'pink')

    // 寫入時被同時的修改擠破：改回原本的內容
    model.rows[1].bytes = MAX_BYTES_PER_GUIDE - model.rows[0].bytes - 1000
    const findOne = model.findOne
    let saves = 0
    model.findOne = async (filter) => {
      const copy = await findOne(filter)
      const save = copy.save
      copy.save = async function () {
        saves++
        await save.call(this)
        if (saves === 1) model.rows[1].bytes += 900
      }
      return copy
    }
    const raced = await fetch(`${base}/api/guide-notes/${note.id}`, send(OWNER, { color: 'green', note: '字'.repeat(100) }, 'PATCH'))
    assert.equal(raced.status, 409)
    assert.equal(model.rows[0].note, '')
    assert.equal(model.rows[0].color, 'pink')
    assert.equal(model.rows[0].bytes, bytesOf(model.rows[0]))
    assert.equal(saves, 2)
  })
})

test('同一筆同時被改（api-reviewer 2026-12-08）：讀出後被別人先寫了回 409、不寫入；撤回時被改過，只還原筆記、留下對方的顏色', async () => {
  const model = fakeModel()
  await withServer(appWith(model), async (base) => {
    const { note } = await (await fetch(`${base}/api/guide-notes`, send(OWNER, highlight()))).json()
    const row = model.rows[0]
    const findOne = model.findOne

    // 1. 只改顏色的請求讀出後，另一個請求先把筆記改長：這次不能用舊的小 bytes 蓋上去
    model.findOne = async (filter) => {
      const copy = await findOne(filter)
      Object.assign(row, { note: '字'.repeat(300), color: 'blue', __v: row.__v + 1 })
      row.bytes = bytesOf(row)
      return copy
    }
    const stale = await fetch(`${base}/api/guide-notes/${note.id}`, send(OWNER, { color: 'green' }, 'PATCH'))
    assert.equal(stale.status, 409)
    assert.match((await stale.json()).message, /重新整理/)
    assert.equal(row.color, 'blue')
    assert.equal(row.bytes, bytesOf(row))

    // 2. 筆記改長、寫完發現超過上限；撤回前另一個請求改了顏色：只還原筆記，顏色留給對方
    model.findOne = findOne
    model.rows.push({ _id: 'filler', user: OWNER, guide: 'thoth', createdAt: new Date(), bytes: 0 })
    const before = { note: row.note, bytes: row.bytes }
    let saves = 0
    model.findOne = async (filter) => {
      const copy = await findOne(filter)
      const save = copy.save
      copy.save = async function () {
        saves++
        if (saves === 2) {
          // 撤回的那一次：前一刻有人改了顏色
          Object.assign(row, { color: 'pink', __v: row.__v + 1 })
        }
        await save.call(this)
        if (saves === 1) model.rows[1].bytes = MAX_BYTES_PER_GUIDE
      }
      return copy
    }
    const grown = await fetch(`${base}/api/guide-notes/${note.id}`, send(OWNER, { note: '字'.repeat(600) }, 'PATCH'))
    assert.equal(grown.status, 409)
    model.findOne = findOne
    assert.equal(row.note, before.note)
    assert.equal(row.bytes, before.bytes)
    assert.equal(row.color, 'pink')
    // 寫入、撤回（版本衝突）、重新讀出後還原
    assert.equal(saves, 3)
  })
})

test('列表有自己的限速（預設每分鐘 30 次，可注入）；章節在 Model 也有 enum', async () => {
  let reads = 0
  const readLimiter = (_req, res, next) => (++reads > 2 ? res.status(429).json({ message: '讀取太頻繁了' }) : next())
  await withServer(appWith(fakeModel(), { readLimiter }), async (base) => {
    const get = () => fetch(`${base}/api/guide-notes?guide=thoth`, { headers: { 'x-user': OWNER } })
    assert.equal((await get()).status, 200)
    assert.equal((await get()).status, 200)
    assert.equal((await get()).status, 429)
  })
  const GuideNote = require('../src/models/GuideNote')
  const bad = new GuideNote({ user: OWNER, guide: 'thoth', chapter: 'nope', kind: 'bookmark', quote: 'x' })
  assert.ok(bad.validateSync()?.errors.chapter)
  const good = new GuideNote({ user: OWNER, guide: 'thoth', chapter: 'tree', kind: 'bookmark', quote: 'x', bytes: 10 })
  assert.equal(good.validateSync(), undefined)
})

test('補 bytes 的腳本：試算不寫入；--write 只補沒有 bytes 的；列出超過上限的帳號', async () => {
  const { backfillGuideNoteBytes } = require('../scripts/backfillGuideNoteBytes')
  const base = { guide: 'thoth', chapter: 'cards', kind: 'highlight', quote: C.repeat(1000), color: 'yellow', note: '', noteContent: null }
  const rows = [
    { _id: 'a', user: OWNER, ...base },
    { _id: 'b', user: OWNER, ...base, bytes: MAX_BYTES_PER_GUIDE },
    { _id: 'c', user: OTHER, ...base },
  ]
  const updates = []
  const GuideNote = {
    find: () => ({ select: () => ({ lean: async () => rows.map((row) => ({ ...row })) }) }),
    updateOne: async (filter, update) => updates.push({ filter, update }),
  }
  const quiet = { log() {} }
  const dry = await backfillGuideNoteBytes({ GuideNote, dryRun: true, log: quiet })
  assert.equal(dry.filled, 2)
  assert.equal(updates.length, 0)
  // 控制字元在 JSON 裡 6 個位元組：用 JSON 大小補，不是 BSON 估的 1 個位元組
  const expected = bytesOf(rows[0])
  assert.ok(expected > 6000)
  assert.deepEqual(dry.over.map((u) => u.user), [OWNER])

  await backfillGuideNoteBytes({ GuideNote, log: quiet })
  assert.deepEqual(updates.map((u) => u.filter._id), ['a', 'c'])
  assert.deepEqual(updates[0].filter.bytes, { $exists: false })
  assert.equal(updates[0].update.$set.bytes, expected)
})
