// 同一組牌四句之內的子句重複稽核（v11 §16）。
// 用「，；。：」切開子句，同一組四句裡任一子句出現兩次以上就報出來。
// 只讀原始檔，不連資料庫。
//   node scripts/auditPairClauses.js            五個領域的小×小
//   node scripts/auditPairClauses.js --all      連大牌組合一起算
//   node scripts/auditPairClauses.js love -v    列出 love 的每一筆
const { rowClauseRepeats } = require('./pairs/_phrases/clauses')

const MAJORS = new Set(['愚人', '魔術師', '女祭司', '女皇', '皇帝', '教皇', '戀人', '戰車', '力量', '隱士', '命運之輪',
  '正義', '吊人', '死神', '節制', '惡魔', '塔', '星星', '月亮', '太陽', '審判', '世界'])
const args = process.argv.slice(2)
const all = args.includes('--all')
const verbose = args.includes('-v')
const named = args.filter((arg) => !arg.startsWith('-'))
const domains = named.length ? named : ['love', 'work', 'money', 'social', 'study']

let total = 0
for (const domain of domains) {
  const { COMBOS } = require(`./pairs/${domain}.js`)
  const rows = COMBOS.filter(([from, to]) => all || (!MAJORS.has(from) && !MAJORS.has(to)))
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
console.log(`合計 ${total} 組`)
