// 學習手冊筆記的 bytes 補值（2026-12-08 審查後加上限，api-reviewer 建議）。
// 2026-12-08 以前建立的書籤、畫重點沒有 bytes：加總時用 BSON 大小估，控制字元、引號在 BSON 只佔 1 個位元組，
// 在 JSON 要 2～6 個，可能低估。這支照列表實際回傳的 JSON 大小（routes/guideNotes.js 的 bytesOf）補上，
// 並列出筆數或大小已經超過上限的帳號（超過 500 筆的，列表只回最早的 500 筆）。
//
// 用法（在 Tbackend 根目錄，讀 MONGO_URI）：
//   node scripts/backfillGuideNoteBytes.js          只列出會補幾筆、哪些帳號超過上限，不寫入
//   node scripts/backfillGuideNoteBytes.js --write  真的寫入 bytes
// 可以重複執行：只補沒有 bytes 的；條件帶上 bytes 不存在，期間使用者自己改過（已經有 bytes）的不會被蓋掉。
// 不花 AI 費用。
const { bytesOf, MAX_NOTES_PER_GUIDE, MAX_BYTES_PER_GUIDE } = require('../src/routes/guideNotes')

const FIELDS = '_id user guide chapter kind quote prefix suffix label color note noteContent bytes'

async function backfillGuideNoteBytes({ GuideNote, dryRun = false, log = console }) {
  const notes = await GuideNote.find({}).select(FIELDS).lean()
  const usage = new Map()
  let filled = 0
  for (const note of notes) {
    const bytes = note.bytes ?? bytesOf(note)
    const key = `${note.user}:${note.guide}`
    const sum = usage.get(key) || { user: String(note.user), guide: note.guide, count: 0, bytes: 0 }
    sum.count += 1
    sum.bytes += bytes
    usage.set(key, sum)
    if (note.bytes !== undefined && note.bytes !== null) continue
    if (!dryRun) await GuideNote.updateOne({ _id: note._id, bytes: { $exists: false } }, { $set: { bytes } })
    filled += 1
  }
  const over = [...usage.values()].filter((u) => u.count > MAX_NOTES_PER_GUIDE || u.bytes > MAX_BYTES_PER_GUIDE)
  log.log(`[手冊筆記] 共 ${notes.length} 筆、${usage.size} 本（帳號×手冊）；${dryRun ? '會補' : '已補'} ${filled} 筆的 bytes${dryRun ? '（試算，沒有寫入）' : ''}`)
  const largest = [...usage.values()].sort((a, b) => b.bytes - a.bytes)[0]
  if (largest) log.log(`[手冊筆記] 最大的一本：${largest.count} 筆、${(largest.bytes / 1024).toFixed(1)} KB`)
  for (const u of over) log.log(`[手冊筆記] 超過上限：帳號 ${u.user}（${u.guide}）${u.count} 筆、${(u.bytes / 1024).toFixed(1)} KB`)
  return { total: notes.length, filled, over }
}

async function main() {
  require('dotenv').config()
  const mongoose = require('mongoose')
  const mongoUri = process.env.MONGO_URI
  if (!mongoUri) {
    console.error('MONGO_URI 未設定。')
    process.exitCode = 1
    return
  }
  const dryRun = !process.argv.includes('--write')
  await mongoose.connect(mongoUri, { dbName: process.env.MONGO_DB_NAME || 'tarot-divination' })
  try {
    await backfillGuideNoteBytes({ GuideNote: require('../src/models/GuideNote'), dryRun })
    if (dryRun) console.log('加上 --write 才會真的寫入。')
  } finally {
    await mongoose.disconnect()
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}

module.exports = { backfillGuideNoteBytes }
