// work 領域大×小的組句工具（計畫書 §17.4）：核心在 headsCore.js，這裡只接上 work 的大牌與小牌說法。
//   node scripts/pairtools/workHeads.js wands 愚人       列出 work/wands 大→小「愚人」這一段 14 列的開頭
//   node scripts/pairtools/workHeads.js 權杖三           列出小→大「權杖三」這一段 22 列的開頭
//   node scripts/pairtools/workHeads.js --build tails.json out.json
const path = require('path')
const { makeHeads } = require('./headsCore')

const tool = makeHeads({ domain: 'work', majors: require('./workMajors'), suitsDir: path.join(__dirname, 'workSuits') })

module.exports = tool

if (require.main === module) tool.cli(process.argv.slice(2))
