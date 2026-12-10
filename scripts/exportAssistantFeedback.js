// AI 小助手的回饋匯出（2026-12-10）：讀 AssistantFeedback，印成 JSON，給開發者校正提示詞與行為。
// 只讀資料庫、不呼叫 AI、不印 email 或帳號名稱（只有帳號 id 的雜湊，用來看是不是同一人重複回報）。
//
//   node scripts/exportAssistantFeedback.js              最近 30 天、全部
//   node scripts/exportAssistantFeedback.js 7 down       最近 7 天、只看「沒幫助」
//   node scripts/exportAssistantFeedback.js 90 > fb.json 存成檔案（含使用者的問題與回答，不要 commit）
require('dotenv').config()
const crypto = require('crypto')
const mongoose = require('mongoose')
const AssistantFeedback = require('../src/models/AssistantFeedback')
const { FEEDBACK_REASONS } = AssistantFeedback

function parseArgs(argv) {
  const days = Math.max(1, Math.min(365, Number.parseInt(argv[0] || '30', 10) || 30))
  const rating = argv[1] === 'up' || argv[1] === 'down' ? argv[1] : null
  return { days, rating }
}

function toRow(item) {
  return {
    at: item.updatedAt,
    who: crypto.createHash('sha256').update(String(item.user)).digest('hex').slice(0, 8),
    rating: item.rating,
    reasons: (item.reasons || []).map((key) => FEEDBACK_REASONS[key] || key),
    comment: item.comment || '',
    ...item.snapshot,
  }
}

async function main() {
  const { days, rating } = parseArgs(process.argv.slice(2))
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI 沒有設定')
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || 'tarot-divination' })
  const filter = { updatedAt: { $gte: new Date(Date.now() - days * 86400000) } }
  if (rating) filter.rating = rating
  const items = await AssistantFeedback.find(filter).sort({ updatedAt: -1 }).lean()
  const up = items.filter((item) => item.rating === 'up').length
  console.error(`最近 ${days} 天的小助手回饋 ${items.length} 則（有幫助 ${up}、沒幫助 ${items.length - up}）`)
  console.log(JSON.stringify(items.map(toRow), null, 2))
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error(error.message)
      process.exitCode = 1
    })
    .finally(() => mongoose.disconnect())
}

module.exports = { parseArgs, toRow }
