// study 領域大×小的組句工具（計畫書 §20）：核心在 headsCore.js，這裡只接上 study 的大牌與小牌說法。
//   node scripts/pairtools/studyHeads.js wands 愚人       列出 study/wands 大→小「愚人」這一段 14 列的開頭
//   node scripts/pairtools/studyHeads.js 權杖三           列出小→大「權杖三」這一段 22 列的開頭
//   node scripts/pairtools/studyHeads.js --build tails.json out.json
const path = require('path')
const { makeHeads } = require('./headsCore')

const tool = makeHeads({ domain: 'study', majors: require('./studyMajors'), suitsDir: path.join(__dirname, 'studySuits') })

module.exports = tool

if (require.main === module) tool.cli(process.argv.slice(2))
