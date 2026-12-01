// 小→大寫後半段之前，把每列的開頭和「大→小同一組牌那句」並排印出來（計畫書 §15.10 坑 3）。
// slot 對應 0↔0、1↔2、2↔1、3↔3。寫的時候避開鏡像那句用過的著力點，checkMirror 才不會撞。
//   node scripts/pairtools/mirrorCtx.js loveWandsHeads.js 權杖三 love wands > ctx.txt
const path = require('path')
const [toolFile, source, domain, suit] = process.argv.slice(2)
const tool = require(path.join(__dirname, toolFile))
const { COMBOS } = require(path.join(__dirname, '..', 'pairs', domain, `${suit}.js`))
const MIR = [0, 2, 1, 3]
for (const [major, heads] of tool.headsSmall(source)) {
  const mirror = COMBOS.find((row) => row[0] === major && row[1] === source)
  console.log(`## ${major}`)
  heads.forEach((head, k) => console.log(`${k} ${head}\n   鏡：${mirror ? mirror[2][MIR[k]] : '-'}`))
}
