// 抓著力點寫成「作業」的句子（計畫書 §19，2026-12-02 使用者退件後補的工具）：
//   數字＋時間：三天、一週、半小時、兩個月……（任何數字都算，包含「一」）
//   數字＋份量：三點、兩件、五個步驟……（「一」不算：「先處理一件事」是方向，不是作業）
//   寫作業的字眼：清單、筆記、行事曆、寫成、列出……
// 只看開頭之後的部分（第一個句號之後）。數字當語氣用（「容易十倍」）不會被抓。
//
//   node scripts/pairtools/checkHomework.js <domain> <suit> [來源牌]   列出命中的句子（給來源牌時）與總數
const path = require('path')

const MAJORS = ['愚人', '魔術師', '女祭司', '女皇', '皇帝', '教皇', '戀人', '戰車', '力量', '隱士',
  '命運之輪', '正義', '吊人', '死神', '節制', '惡魔', '塔', '星星', '月亮', '太陽', '審判', '世界']
// 「某一天」「總有成功的一天」「這一年」是說法，不是期限，前面是某／的／這／那／哪就不算
const TIME = /(?<![某的這那哪])[一二兩三四五六七八九十半百0-9]+ ?個?(天|週|星期|月|小時|鐘頭|分鐘|年|晚|下午|早上|晚上)/
const QTY = /[二兩三四五六七八九十0-9]+ ?(個|件|點|條|次|頁|句|項|類|欄|步|樣|位|筆|成|段|種)/
const WORDS = /清單|筆記|行事曆|寫成|列出|列成|記下|寫下|打分|表格|範本|便條|貼在/

// 開頭本來就有的詞（「你在兩條路之間搖擺」後半再提「兩條路」）是在指涉牌面，不算作業。
function hits(text) {
  const i = text.indexOf('。')
  const head = text.slice(0, i)
  const tail = text.slice(i + 1)
  return [TIME, QTY, WORDS].map((re) => (tail.match(re) || [])[0]).filter((h) => h && !head.includes(h))
}

module.exports = { hits }

if (require.main === module) {
  const [domain, suit, only] = process.argv.slice(2)
  if (!domain || !suit) {
    console.error('用法：node scripts/pairtools/checkHomework.js <domain> <suit> [來源牌]')
    process.exit(1)
  }
  const { COMBOS } = require(path.join(__dirname, '..', 'pairs', domain, `${suit}.js`))
  const rows = COMBOS.filter((r) => suit === 'major' || MAJORS.includes(r[0]) !== MAJORS.includes(r[1]))
    .filter((r) => !only || r[0] === only)
  let total = 0
  let bad = 0
  for (const [from, to, texts] of rows) {
    texts.forEach((t, k) => {
      total += 1
      const h = hits(t)
      if (!h.length) return
      bad += 1
      if (only) console.log(`${to} ${k}　【${h.join('、')}】 ${t.slice(t.indexOf('。') + 1)}`)
    })
  }
  console.log(`${rows.length} 列 / ${total} 句，寫成作業 ${bad} 句`)
}
