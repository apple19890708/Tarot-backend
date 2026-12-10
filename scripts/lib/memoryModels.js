// v32 AI 小助手的記憶體假 Model（Conversation、Message、AnswerCache、Feedback、用量紀錄都可以用）與假 AI 串流。
// 只實作小助手路由用到的查詢。test/assistant.test.js 與評測腳本（scripts/assistantModelEval.js）共用：
// 評測走真實的小助手路由，但資料庫全部在記憶體，不寫正式資料庫。
// 放在 scripts/lib 而不是 test/：node --test 會把 test/ 底下每個 .js 都當成測試檔執行。
const assert = require('node:assert/strict')
const mongoose = require('mongoose')

// ---- 假資料庫：只實作路由用到的查詢 ----

const isId = (value) => value instanceof mongoose.Types.ObjectId
const norm = (value) => (value instanceof Date ? value.getTime() : isId(value) ? String(value) : value)
const eq = (a, b) => (a === undefined || a === null ? b === undefined || b === null : String(norm(a)) === String(norm(b)) && typeof norm(a) === typeof norm(b)) || (isId(a) || isId(b) ? String(a) === String(b) : false)
const OPS = {
  $ne: (v, arg) => !eq(v, arg),
  $in: (v, arg) => arg.some((item) => eq(v, item)),
  $lt: (v, arg) => v !== undefined && v !== null && norm(v) < norm(arg),
  $lte: (v, arg) => v !== undefined && v !== null && norm(v) <= norm(arg),
  $gt: (v, arg) => v !== undefined && v !== null && norm(v) > norm(arg),
  $gte: (v, arg) => v !== undefined && v !== null && norm(v) >= norm(arg),
}
function matches(doc, filter) {
  return Object.entries(filter).every(([key, cond]) => {
    if (key === '$or') return cond.some((item) => matches(doc, item))
    const value = doc[key]
    if (cond && typeof cond === 'object' && !(cond instanceof Date) && !isId(cond) && !(cond instanceof RegExp) && Object.keys(cond).some((k) => k.startsWith('$'))) {
      return Object.entries(cond).every(([op, arg]) => OPS[op](value, arg))
    }
    return eq(value, cond)
  })
}
const copy = (doc) => (doc ? { ...doc, citations: doc.citations ? doc.citations.map((c) => ({ ...c })) : doc.citations } : doc)

function createFakeModel({ clock }) {
  const rows = []
  const query = (run) => {
    const state = { sort: null, limit: null, select: null }
    const chain = {
      select: (spec) => ((state.select = spec), chain),
      lean: () => chain,
      sort: (spec) => ((state.sort = spec), chain),
      limit: (n) => ((state.limit = n), chain),
      then: (resolve, reject) => Promise.resolve().then(() => run(state)).then(resolve, reject),
    }
    return chain
  }
  const sorted = (list, spec) => {
    if (!spec) return list
    return [...list].sort((a, b) => {
      for (const [key, dir] of Object.entries(spec)) {
        const x = norm(a[key])
        const y = norm(b[key])
        if (x < y) return -dir
        if (x > y) return dir
      }
      return 0
    })
  }
  // 和 Mongoose 一樣：select('a b') 只留 _id 與列出的欄位（不處理 -x、+x）
  const project = (doc, spec) => {
    if (!doc || typeof spec !== 'string' || /(^|\s)[-+]/.test(spec)) return doc
    const out = { _id: doc._id }
    for (const field of spec.split(/\s+/).filter(Boolean)) if (field in doc) out[field] = doc[field]
    return out
  }
  function applyUpdate(doc, update) {
    for (const [key, value] of Object.entries(update.$set || {})) doc[key] = value
    for (const [key, value] of Object.entries(update.$inc || {})) doc[key] = (doc[key] || 0) + value
    doc.updatedAt = new Date(clock())
  }
  return {
    rows,
    async create(data) {
      const at = new Date(clock())
      const doc = { _id: data._id || new mongoose.Types.ObjectId(), createdAt: at, updatedAt: at, ...data }
      if (!doc._id) doc._id = new mongoose.Types.ObjectId()
      rows.push(doc)
      return copy(doc)
    },
    findOne(filter) {
      return query((state) => project(copy(sorted(rows.filter((row) => matches(row, filter)), state.sort)[0] || null), state.select))
    },
    find(filter) {
      return query((state) => {
        const list = sorted(rows.filter((row) => matches(row, filter)), state.sort)
        return (state.limit ? list.slice(0, state.limit) : list).map((row) => project(copy(row), state.select))
      })
    },
    async countDocuments(filter) {
      return rows.filter((row) => matches(row, filter)).length
    },
    async deleteOne(filter) {
      const index = rows.findIndex((row) => matches(row, filter))
      if (index < 0) return { deletedCount: 0 }
      rows.splice(index, 1)
      return { deletedCount: 1 }
    },
    async deleteMany(filter) {
      const before = rows.length
      for (let i = rows.length - 1; i >= 0; i--) if (matches(rows[i], filter)) rows.splice(i, 1)
      return { deletedCount: before - rows.length }
    },
    async updateOne(filter, update, options = {}) {
      const doc = rows.find((row) => matches(row, filter))
      if (doc) {
        applyUpdate(doc, update)
        return { matchedCount: 1 }
      }
      if (options.upsert) {
        await this.create({ ...update.$setOnInsert, ...update.$set })
        return { matchedCount: 0, upsertedCount: 1 }
      }
      return { matchedCount: 0 }
    },
    findOneAndUpdate(filter, update, options = {}) {
      return query(() => {
        const doc = rows.find((row) => matches(row, filter))
        if (!doc) {
          if (!options.upsert) return null
          // 和 Mongoose 一樣：條件裡的相等欄位加上 $set 變成新的一筆
          const base = Object.fromEntries(Object.entries(filter).filter(([key, value]) => !key.startsWith('$') && (typeof value !== 'object' || value === null || isId(value))))
          const at = new Date(clock())
          const created = { _id: new mongoose.Types.ObjectId(), createdAt: at, updatedAt: at, ...base, ...update.$setOnInsert, ...update.$set }
          rows.push(created)
          return copy(created)
        }
        applyUpdate(doc, update)
        return copy(doc)
      })
    },
    // 月預算的加總：$match＋$group 加總 cost。user 一定要是 ObjectId（aggregate 不會自動轉型）
    async aggregate(pipeline) {
      const match = pipeline[0].$match
      if (match.user !== undefined) assert.ok(isId(match.user), 'aggregate 的 user 要轉成 ObjectId')
      const cost = rows.filter((row) => matches(row, match)).reduce((sum, row) => sum + (row.cost || 0), 0)
      return [{ _id: null, cost }]
    },
  }
}

function createClock(start = Date.parse('2026-12-09T06:00:00Z')) {
  let t = start
  const clock = () => (t += 1)
  clock.set = (ms) => (t = ms)
  return clock
}

// ---- 假 AI 串流：每次呼叫照順序吐一段劇本 ----

function scriptedStream(rounds) {
  const calls = []
  const stream = async (options) => {
    if (stream.override) return stream.override(options)
    calls.push(options)
    const round = rounds[calls.length - 1] || rounds[rounds.length - 1]
    if (round.error) throw Object.assign(new Error(round.error), round.errorUsage ? { usage: round.errorUsage } : {})
    // delay：出第一個字之前先等（模擬推理中、還沒有文字）；等的期間被中斷就丟錯
    if (round.delay) {
      await new Promise((resolve) => setTimeout(resolve, round.delay))
      if (options.signal?.aborted) throw new Error('aborted')
    }
    for (const piece of round.text || []) {
      if (options.signal?.aborted) throw new Error('aborted')
      options.onDelta(piece)
      if (round.wait) await new Promise((resolve) => setTimeout(resolve, round.wait))
    }
    if (round.failAfterText) throw new Error(round.failAfterText)
    return { model: 'fake/haiku', usage: round.usage || { prompt_tokens: 100, completion_tokens: 20, cost: 0.001 }, toolCalls: round.toolCalls || [], annotations: round.annotations || [], finishReason: round.finishReason || 'stop' }
  }
  stream.calls = calls
  return stream
}

module.exports = { createFakeModel, createClock, scriptedStream, isId }
