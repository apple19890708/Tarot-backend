// 學習手冊的書籤、畫重點與筆記 API（2026-12-05 使用者要求：會員功能，登入後才能用）。
// 全部要登入，只看得到、只改得到自己的：
//   GET    /guide-notes?guide=thoth       這本手冊的全部書籤與畫重點（所有章節，依建立時間）
//   POST   /guide-notes                   新增 { guide, chapter, kind, quote, prefix?, suffix?, label?, color?, noteContent? }
//   PATCH  /guide-notes/:id               修改顏色或筆記 { color?, noteContent? }（位置與引用的文字不能改）
// 筆記：noteContent 是有格式的內容（Tiptap JSON，和占卜日記同一套白名單），伺服器整理出純文字存在 note；
// 送 null 或內容是空的＝拿掉筆記。舊的送法 note（純文字）也收，存成沒有格式的筆記
//   DELETE /guide-notes/:id
// 依賴可以注入，測試不必連資料庫
const express = require('express')
const mongoose = require('mongoose')
const { rateLimit } = require('express-rate-limit')

const GuideNoteModel = require('../models/GuideNote')
const { validateJournalContent } = require('../services/journalContent')
const { GUIDES, KINDS, COLORS, LIMITS } = GuideNoteModel

// 每本手冊的章節（和前端 lib/thoth/guideContent 的 GUIDE_CHAPTERS 一致）
const CHAPTERS = { thoth: ['start', 'elements', 'cards', 'tree', 'zodiac', 'example', 'practice', 'reference'] }
// 一個人一本手冊最多幾筆（認真讀完全本也用不到這麼多，只是擋灌資料）
const MAX_NOTES_PER_GUIDE = 2000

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

function createGuideNotesRouter({ ensureDatabase, requireAuth, GuideNote = GuideNoteModel, writeLimiter = defaultWriteLimiter() }) {
  const router = express.Router()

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

  router.get('/guide-notes', requireAuth, async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const guide = req.query.guide
      if (!GUIDES.includes(guide)) {
        res.status(400).json({ message: '不認得這本手冊。' })
        return
      }
      const notes = await GuideNote.find({ user: req.auth.userId, guide }).sort({ createdAt: 1 }).limit(MAX_NOTES_PER_GUIDE).lean()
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
      const count = await GuideNote.countDocuments({ user: userId, guide: parsed.value.guide })
      if (count >= MAX_NOTES_PER_GUIDE) {
        res.status(409).json({ message: `一本手冊最多 ${MAX_NOTES_PER_GUIDE} 筆書籤與畫重點，請先刪掉一些。` })
        return
      }
      const note = await GuideNote.create({ user: userId, ...parsed.value })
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
      await note.save()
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

module.exports = { createGuideNotesRouter, parseCreate, parseNote, CHAPTERS, MAX_NOTES_PER_GUIDE }
