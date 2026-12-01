// 檢查 work 一個花色的兩套說法（A／B）有沒有互抄：同一張牌同一正逆，最長共同子字串 ≥ 6 字就列出（計畫書 §17.4）。
//   node scripts/pairtools/workOverlap.js <花色>
const path = require('path')
const suit = process.argv[2]
const { A, B } = require(path.join(__dirname, 'workSuits', `${suit}.js`))
const lcs = (a, b) => {
  let best = 0
  for (let i = 0; i < a.length; i += 1) for (let j = 0; j < b.length; j += 1) {
    let k = 0
    while (a[i + k] && a[i + k] === b[j + k]) k += 1
    if (k > best) best = k
  }
  return best
}
let bad = 0
for (const card of Object.keys(A)) {
  for (const o of [0, 1]) {
    if (A[card][o].length !== 8 || B[card][o].length !== 8) console.log('長度不是 8：', card, o)
    for (const p of A[card][o]) for (const q of B[card][o]) {
      const l = lcs([...p], [...q])
      if (l >= 6) { bad += 1; console.log(card, o ? '逆' : '正', `A「${p}」B「${q}」`, l) }
    }
  }
}
console.log('A／B 重疊 ≥ 6 字：', bad)
