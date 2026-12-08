// 學習手冊的書籤、畫重點與筆記 API（2026-12-05 使用者要求：會員功能，登入後才能用）。
// 全部要登入，只看得到、只改得到自己的：
//   GET    /guide-notes?guide=thoth       這本手冊的全部書籤與畫重點（所有章節，依建立時間）
//   POST   /guide-notes                   新增 { guide, chapter, kind, quote, prefix?, suffix?, label?, color?, noteContent? }
//   PATCH  /guide-notes/:id               修改顏色或筆記 { color?, noteContent? }（位置與引用的文字不能改）
// 筆記：noteContent 是有格式的內容（Tiptap JSON，和占卜日記同一套白名單），伺服器整理出純文字存在 note；
// 送 null 或內容是空的＝拿掉筆記。舊的送法 note（純文字）也收，存成沒有格式的筆記
//   DELETE /guide-notes/:id
// 上限（2026-12-08 審查）：每人每本 500 筆，而且所有筆回傳時的 JSON 合計最多 1.5MB，列表回應最壞在 2MB 內。
// 超過回 409；同時送很多個新增或修改時，寫完再算一次，超過就撤回這一次，上限不會被同時送的請求擠破。
// 依賴可以注入，測試不必連資料庫
const express = require('express')
const mongoose = require('mongoose')
const { rateLimit } = require('express-rate-limit')

const GuideNoteModel = require('../models/GuideNote')
const { validateJournalContent } = require('../services/journalContent')
const { GUIDES, KINDS, COLORS, LIMITS, CHAPTERS, MAX_NOTES_PER_GUIDE, MAX_BYTES_PER_GUIDE } = GuideNoteModel

// 列表只讀回傳要用的欄位（不讀 user、bytes、__v）
const LIST_FIELDS = 'guide chapter kind quote prefix suffix label color note noteContent createdAt updatedAt'
const COUNT_FULL = `一本手冊最多 ${MAX_NOTES_PER_GUIDE} 筆書籤與畫重點，請先刪掉一些。`
const BYTES_FULL = '這本手冊的書籤、畫重點與筆記已經太多了，請先刪掉一些或縮短筆記。'
const CHANGED = '這一筆剛剛在別的地方改過，請重新整理後再試。'
const isVersionError = (error) => error?.name === 'VersionError'

// 列表的限速：依帳號計，每分鐘 30 次（前端開一次手冊只抓一次）；擋的是一直重抓整份列表
function defaultReadLimiter() {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => `guide-notes-read:${req.auth?.userId}`,
    message: { message: '讀取太頻繁了，請稍後再試。' },
  })
}

// 新增、修改、刪除的限速：依帳號計，每分鐘 60 次（連續畫重點也碰不到）；計數在記憶體，Cloud Run 多實例各算各的
function defaultWriteLimiter() {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => `guide-notes:${req.auth?.userId}`,
    message: { message: '存太多次了，請稍後再試。' },
  })
}

function viewOf(note) {
  return {
    id: String(note._id),
    guide: note.guide,
    chapter: note.chapter,
    kind: note.kind,
    quote: note.quote,
    prefix: note.prefix || '',
    suffix: note.suffix || '',
    label: note.label || '',
    color: note.color ?? null,
    note: note.note || '',
    noteContent: note.noteContent ?? null,
    createdAt: new Date(note.createdAt).toISOString(),
    updatedAt: new Date(note.updatedAt || note.createdAt).toISOString(),
  }
}

// 這一筆在列表裡的 JSON 大小。id、時間的長度固定，用佔位值算出來和實際回傳的一樣大
// source 可以是新增的欄位，也可以是 mongoose 文件（逐欄讀，不用展開：展開文件拿不到欄位）
const PLACEHOLDER = { _id: '0'.repeat(24), createdAt: new Date(0), updatedAt: new Date(0) }
const VIEW_FIELDS = ['guide', 'chapter', 'kind', 'quote', 'prefix', 'suffix', 'label', 'color', 'note', 'noteContent']
function bytesOf(source) {
  const fields = Object.fromEntries(VIEW_FIELDS.map((key) => [key, source[key]]))
  return Buffer.byteLength(JSON.stringify(viewOf({ ...fields, ...PLACEHOLDER })), 'utf8')
}

// 字串欄位：沒帶回 fallback；型別不對或太長回 error
function readText(value, { name, max, fallback = '' }) {
  if (value === undefined || value === null) return { value: fallback }
  if (typeof value !== 'string') return { error: `${name}格式不對。` }
  if (value.length > max) return { error: `${name}最多 ${max} 個字。` }
  return { value }
}

// 筆記：body 沒帶回 undefined（不改）；否則回 { value: { note, noteContent } } 或 { error }
function parseNote(body) {
  if (body.noteContent !== undefined && body.note !== undefined) return { error: '筆記只能用一種格式送。' }
  if (body.noteContent === undefined) {
    if (body.note === undefined) return undefined
    const parsed = readText(body.note, { name: '筆記', max: LIMITS.note, fallback: '' })
    if (parsed.error) return parsed
    return { value: { note: parsed.value.trim(), noteContent: null } }
  }
  if (body.noteContent === null) return { value: { note: '', noteContent: null } }
  // 先擋大小再逐層檢查；錯誤訊息沿用日記的白名單，字眼換成「筆記」
  let size
  try {
    size = Buffer.byteLength(JSON.stringify(body.noteContent), 'utf8')
  } catch {
    return { error: '筆記格式不對。' }
  }
  if (size > LIMITS.noteBytes) return { error: '筆記太長了。' }
  const checked = validateJournalContent(body.noteContent)
  if (checked.error) return { error: checked.error.replace(/日記/g, '筆記') }
  if (checked.text.length > LIMITS.note) return { error: `筆記最多 ${LIMITS.note} 個字。` }
  // 只有空段落（全部刪掉）＝拿掉筆記
  if (!checked.text) return { value: { note: '', noteContent: null } }
  return { value: { note: checked.text, noteContent: checked.content } }
}

// 新增的欄位全部檢查完才回傳；第一個錯誤就停
function parseCreate(body) {
  const guide = body.guide
  if (!GUIDES.includes(guide)) return { error: '不認得這本手冊。' }
  if (!CHAPTERS[guide].includes(body.chapter)) return { error: '不認得這一章。' }
  if (!KINDS.includes(body.kind)) return { error: '只能是書籤或畫重點。' }
  const quote = readText(body.quote, { name: '引用的文字', max: LIMITS.quote })
  if (quote.error) return quote
  if (!quote.value.trim()) return { error: '沒有選到文字。' }
  const fields = {}
  for (const [key, name, max] of [['prefix', '前文', LIMITS.context], ['suffix', '後文', LIMITS.context], ['label', '標題', LIMITS.label]]) {
    const parsed = readText(body[key], { name, max })
    if (parsed.error) return parsed
    fields[key] = parsed.value
  }
  const note = parseNote(body)
  if (note?.error) return note
  Object.assign(fields, note?.value ?? { note: '', noteContent: null })
  // 畫重點一定有顏色（沒帶是黃色）；書籤沒有顏色
  let color = null
  if (body.kind === 'highlight') {
    color = body.color === undefined || body.color === null ? 'yellow' : body.color
    if (!COLORS.includes(color)) return { error: '顏色只能是黃、綠、藍、粉紅。' }
  } else if (body.color !== undefined && body.color !== null) {
    return { error: '書籤沒有顏色。' }
  }
  return { value: { guide, chapter: body.chapter, kind: body.kind, quote: quote.value, color, ...fields } }
}

function createGuideNotesRouter({ ensureDatabase, requireAuth, GuideNote = GuideNoteModel, writeLimiter = defaultWriteLimiter(), readLimiter = defaultReadLimiter() }) {
  const router = express.Router()

  // 這個人這本手冊目前幾筆、合計幾個位元組。舊資料沒有 bytes，用 BSON 大小估（字串、物件的大小和 JSON 相近）
  async function usageOf(userId, guide) {
    const [row] = await GuideNote.aggregate([
      { $match: { user: new mongoose.Types.ObjectId(String(userId)), guide } },
      { $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: { $ifNull: ['$bytes', { $bsonSize: '$$ROOT' }] } } } },
    ])
    return { count: row?.count ?? 0, bytes: row?.bytes ?? 0 }
  }

  // 撤回 PATCH：改回原本的內容。撤回前若又有人改了這一筆（VersionError），重新讀一次：
  // 筆記還是這次寫的就只還原筆記，不蓋掉對方改的顏色；筆記已經被換掉就不動（那次寫入有自己的檢查）
  async function restoreNote(req, note, previous) {
    const written = JSON.stringify([note.note, note.noteContent])
    Object.assign(note, previous)
    note.markModified?.('noteContent')
    try {
      await note.save()
      return
    } catch (error) {
      if (!isVersionError(error)) throw error
    }
    const fresh = await GuideNote.findOne({ _id: note._id, user: req.auth.userId })
    if (!fresh || JSON.stringify([fresh.note, fresh.noteContent]) !== written) return
    Object.assign(fresh, { note: previous.note, noteContent: previous.noteContent, bytes: previous.bytes })
    fresh.markModified?.('noteContent')
    await fresh.save()
  }

  // 不是有效的 id 或不是自己的，一律當成不存在
  async function findOwn(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) {
      res.status(404).json({ message: '找不到這一筆。' })
      return null
    }
    const note = await GuideNote.findOne({ _id: req.params.id, user: req.auth.userId })
    if (!note) res.status(404).json({ message: '找不到這一筆。' })
    return note
  }

  router.get('/guide-notes', requireAuth, readLimiter, async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const guide = req.query.guide
      if (!GUIDES.includes(guide)) {
        res.status(400).json({ message: '不認得這本手冊。' })
        return
      }
      const notes = await GuideNote.find({ user: req.auth.userId, guide }).sort({ createdAt: 1 }).limit(MAX_NOTES_PER_GUIDE).select(LIST_FIELDS).lean()
      res.json({ notes: notes.map(viewOf) })
    } catch (error) {
      next(error)
    }
  })

  router.post('/guide-notes', requireAuth, writeLimiter, async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const parsed = parseCreate(req.body || {})
      if (parsed.error) {
        res.status(400).json({ message: parsed.error })
        return
      }
      const userId = req.auth.userId
      const { guide } = parsed.value
      const bytes = bytesOf(parsed.value)
      const before = await usageOf(userId, guide)
      if (before.count >= MAX_NOTES_PER_GUIDE) return res.status(409).json({ message: COUNT_FULL })
      if (before.bytes + bytes > MAX_BYTES_PER_GUIDE) return res.status(409).json({ message: BYTES_FULL })
      const note = await GuideNote.create({ user: userId, ...parsed.value, bytes })
      // 同時送很多個時，大家都通過上面的檢查：寫完再算一次，超過就撤回這一筆
      const after = await usageOf(userId, guide)
      if (after.count > MAX_NOTES_PER_GUIDE || after.bytes > MAX_BYTES_PER_GUIDE) {
        await GuideNote.deleteOne({ _id: note._id, user: userId })
        return res.status(409).json({ message: after.count > MAX_NOTES_PER_GUIDE ? COUNT_FULL : BYTES_FULL })
      }
      res.status(201).json({ note: viewOf(note) })
    } catch (error) {
      next(error)
    }
  })

  router.patch('/guide-notes/:id', requireAuth, writeLimiter, async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const body = req.body || {}
      if (body.color === undefined && body.note === undefined && body.noteContent === undefined) {
        res.status(400).json({ message: '沒有要改的。' })
        return
      }
      const note = await findOwn(req, res)
      if (!note) return
      // 撤回用：要在改任何欄位之前記下來
      const previous = { color: note.color, note: note.note, noteContent: note.noteContent, bytes: note.bytes }
      if (body.color !== undefined) {
        if (note.kind !== 'highlight') {
          res.status(400).json({ message: '書籤沒有顏色。' })
          return
        }
        if (!COLORS.includes(body.color)) {
          res.status(400).json({ message: '顏色只能是黃、綠、藍、粉紅。' })
          return
        }
        note.color = body.color
      }
      const parsedNote = parseNote(body)
      if (parsedNote?.error) {
        res.status(400).json({ message: parsedNote.error })
        return
      }
      if (parsedNote) {
        note.note = parsedNote.value.note
        note.noteContent = parsedNote.value.noteContent
      }
      // 筆記變長也算進上限：舊資料沒有 bytes 時，加總用的是 BSON 估的大小，這裡當成 0（檢查只會更嚴）
      note.bytes = bytesOf(note)
      const grow = note.bytes - (previous.bytes ?? 0)
      if (grow > 0) {
        const before = await usageOf(req.auth.userId, note.guide)
        if (before.bytes + grow > MAX_BYTES_PER_GUIDE) return res.status(409).json({ message: BYTES_FULL })
      }
      // 同一筆同時被改（Model 開了 optimisticConcurrency）：讀出之後有人先寫了，這次不寫，回 409。
      // 否則 mongoose 只寫有改的欄位，「只改顏色」的請求會把舊的小 bytes 配到別人剛寫的長筆記上，上限就被繞過（2026-12-08 api-reviewer）
      try {
        await note.save()
      } catch (error) {
        if (isVersionError(error)) return res.status(409).json({ message: CHANGED })
        throw error
      }
      // 同時改很多筆時，寫完再算一次；超過就改回原本的內容
      if (grow > 0) {
        const after = await usageOf(req.auth.userId, note.guide)
        if (after.bytes > MAX_BYTES_PER_GUIDE) {
          await restoreNote(req, note, previous)
          return res.status(409).json({ message: BYTES_FULL })
        }
      }
      res.json({ note: viewOf(note) })
    } catch (error) {
      next(error)
    }
  })

  router.delete('/guide-notes/:id', requireAuth, writeLimiter, async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      if (!mongoose.isValidObjectId(req.params.id)) {
        res.status(404).json({ message: '找不到這一筆。' })
        return
      }
      const result = await GuideNote.deleteOne({ _id: req.params.id, user: req.auth.userId })
      if (!result?.deletedCount) {
        res.status(404).json({ message: '找不到這一筆。' })
        return
      }
      res.json({ ok: true })
    } catch (error) {
      next(error)
    }
  })

  return router
}

module.exports = { createGuideNotesRouter, parseCreate, parseNote, bytesOf, viewOf, CHAPTERS, MAX_NOTES_PER_GUIDE, MAX_BYTES_PER_GUIDE }
