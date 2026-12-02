// 同一組牌四句之內的子句重複稽核（v11 §16）。
// 用「，；。：」切開子句，同一組四句裡任一子句出現兩次以上就報出來。
// 只讀原始檔，不連資料庫。
//   node scripts/auditPairClauses.js            五個領域的小×小
//   node scripts/auditPairClauses.js --all      連大牌組合一起算
//   node scripts/auditPairClauses.js love -v    列出 love 的每一筆
//   node scripts/auditPairClauses.js --freq     跨組：同一子句在一個領域出現幾次（前 20 名、最大值、超過 50 次的種數）
const { rowClauseRepeats, clausesOf } = require('./pairs/_phrases/clauses')

const MAJORS = new Set(['愚人', '魔術師', '女祭司', '女皇', '皇帝', '教皇', '戀人', '戰車', '力量', '隱士', '命運之輪',
  '正義', '吊人', '死神', '節制', '惡魔', '塔', '星星', '月亮', '太陽', '審判', '世界'])
const args = process.argv.slice(2)
const all = args.includes('--all')
const verbose = args.includes('-v')
const freq = args.includes('--freq')
const LIMIT = 50
const named = args.filter((arg) => !arg.startsWith('-'))
const domains = named.length ? named : ['love', 'work', 'money', 'social', 'study']

let total = 0
for (const domain of domains) {
  const { COMBOS } = require(`./pairs/${domain}.js`)
  const rows = COMBOS.filter(([from, to]) => all || (!MAJORS.has(from) && !MAJORS.has(to)))
  if (freq) {
    const count = new Map()
    rows.forEach(([, , texts]) => texts.forEach((t) => clausesOf(t).forEach((c) => count.set(c, (count.get(c) || 0) + 1))))
    const sorted = [...count].sort((a, b) => b[1] - a[1])
    const over = sorted.filter(([, n]) => n > LIMIT)
    console.log(`=== ${domain}：${count.size} 種子句，最大 ${sorted[0][1]} 次，超過 ${LIMIT} 次的 ${over.length} 種`)
    sorted.slice(0, 20).forEach(([c, n], i) => console.log(`  ${String(i + 1).padStart(2)}. ${n}　${c}`))
    total = Math.max(total, sorted[0][1])
    continue
  }
  let hits = 0
  for (const [from, to, texts] of rows) {
    const repeats = rowClauseRepeats(texts)
    if (!repeats.length) continue
    hits += 1
    if (verbose) console.log(`${from}→${to}　${repeats.map((r) => `【${r}】`).join('')}`)
  }
  total += hits
  console.log(`${domain}　${rows.length} 組，同組子句重複 ${hits} 組`)
}
console.log(freq ? `五領域最大 ${total} 次` : `合計 ${total} 組`)
