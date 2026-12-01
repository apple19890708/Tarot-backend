// 量測牌對辭典的句型重複程度（唯讀，不寫資料庫，不呼叫 AI）。
//
// 用法：node scripts/auditPairStyle.js                 讀資料庫（已入庫的內容）
//       node scripts/auditPairStyle.js --files [--minor] 讀 scripts/pairs/ 原始檔（入庫前驗收，不連資料庫）
//
// 「造樣造句」要能量化才知道改了有沒有用。這裡看兩件事：
//   1. 句型骨架：整本辭典實際上只用了幾種句子形狀
//   2. 開頭重複：同一個開頭被幾條目共用（同一張牌配 42 個對象都講同一句）
require('dotenv').config({ quiet: true })

function frameOf(text) {
  if (/^既[^，]*也[^，]*，/.test(text)) return '既…也…，收尾'
  if (/，好在/.test(text)) return 'A，好在B'
  if (/，但/.test(text)) return 'A，但B'
  if (/^[^，。]+，[^，。]+。$/.test(text)) return 'A，B'
  return '其他'
}

// --files：直接讀 scripts/pairs/<領域>.js（入庫前的原始檔，不連資料庫）；可再加 --minor 只看小牌 × 小牌
function fromFiles(minorOnly) {
  const MAJORS = new Set(['愚人', '魔術師', '女祭司', '女皇', '皇帝', '教皇', '戀人', '戰車', '力量', '隱士', '命運之輪',
    '正義', '吊人', '死神', '節制', '惡魔', '塔', '星星', '月亮', '太陽', '審判', '世界'])
  const byDomain = {}
  for (const domain of ['love', 'money', 'social', 'study', 'work']) {
    const { COMBOS } = require(`./pairs/${domain}.js`)
    byDomain[domain] = COMBOS
      .filter(([from, to]) => !minorOnly || (!MAJORS.has(from) && !MAJORS.has(to)))
      .flatMap(([, , texts]) => texts.map((text) => ({ text })))
  }
  return byDomain
}

async function main() {
  const offline = process.argv.includes('--files')
  let byDomain
  let mongoose
  if (offline) {
    byDomain = fromFiles(process.argv.includes('--minor'))
    console.log('來源：scripts/pairs/ 原始檔')
  } else {
    mongoose = require('mongoose')
    await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || 'tarot-divination' })
    const CardPair = require('../src/models/CardPair')
    byDomain = {}
    for (const domain of await CardPair.distinct('domain')) {
      byDomain[domain] = await CardPair.find({ domain }).select('text').lean()
    }
    console.log('總筆數', await CardPair.countDocuments())
  }

  for (const domain of Object.keys(byDomain).sort()) {
    const rows = byDomain[domain]
    const frames = {}
    const heads = {}
    rows.forEach((row) => {
      const frame = frameOf(row.text)
      frames[frame] = (frames[frame] || 0) + 1
      const head = row.text.split(/[，。]/)[0]
      heads[head] = (heads[head] || 0) + 1
    })

    const total = rows.length
    console.log(`\n=== ${domain}（${total} 筆）===`)
    Object.entries(frames)
      .sort((a, b) => b[1] - a[1])
      .forEach(([frame, count]) => console.log(`  ${frame.padEnd(14)} ${String(count).padStart(6)}（${((count / total) * 100).toFixed(1)}%）`))
    console.log('  不重複開頭：', Object.keys(heads).length)
    console.log(
      '  最常見開頭：',
      Object.entries(heads)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([head, count]) => `${head}×${count}`)
        .join('、'),
    )
  }

  if (mongoose) await mongoose.disconnect()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
