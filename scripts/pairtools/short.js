// 列出某段最短的 n 句，逐句看後半是不是只在重述開頭（計畫書 §15.12 第一點）。
//   node scripts/pairtools/short.js <領域> <花色> <來源牌> [n]
//   例：node scripts/pairtools/short.js love pentacles 錢幣王牌 15
const path = require('path')

const [domain, suit, src, n] = process.argv.slice(2)
if (!domain || !suit || !src) {
  console.error('用法：node scripts/pairtools/short.js <領域> <花色> <來源牌> [n]')
  process.exit(1)
}
const { COMBOS } = require(path.join(__dirname, '..', 'pairs', domain, `${suit}.js`))
COMBOS.filter((r) => r[0] === src)
  .flatMap((r) => r[2].map((t, i) => [r[1], i, t]))
  .sort((a, b) => [...a[2]].length - [...b[2]].length)
  .slice(0, Number(n || 12))
  .forEach(([to, slot, text]) => console.log([...text].length, to, slot, text))
