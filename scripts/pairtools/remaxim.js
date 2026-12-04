// 只換「格言」：開頭（第一個句號之前）之後的第一句；開頭、機制、方向都不動（v11 §19.1）。
//   node scripts/pairtools/remaxim.js <domain> <suit> --show <來源牌>   印出這一段每句的開頭與格言
//   node scripts/pairtools/remaxim.js <domain> <suit> <maxims.json>     寫回
// maxims.json：{"src":"愚人","maxims":{"錢幣三":{"0":"新格言。","3":"新格言。"}}}
//   slot 0～3 ＝ 正正／正逆／逆正／逆逆，只列要換的句子；每句格言必須以「。」結尾且只有一個句號。
// --show 會在字面上同時碰到開頭兩個子句的格言前面標「＊」（checkRestate 的整句量法），
// 但是否「只講一邊」要看意思：沒有標記的也要逐句看。
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')
const { maximHits } = require('./checkRestate')

const MAJORS = ['愚人', '魔術師', '女祭司', '女皇', '皇帝', '教皇', '戀人', '戰車', '力量', '隱士',
  '命運之輪', '正義', '吊人', '死神', '節制', '惡魔', '塔', '星星', '月亮', '太陽', '審判', '世界']
const SLOT = ['正正', '正逆', '逆正', '逆逆']
const [domain, suit, arg, src] = process.argv.slice(2)
const { COMBOS } = require(path.join(__dirname, '..', 'pairs', domain, `${suit}.js`))
const segment = (s) => COMBOS.filter((r) => r[0] === s && (suit === 'major' || MAJORS.includes(r[0]) !== MAJORS.includes(r[1])))
const split = (t) => {
  const i = t.indexOf('。') + 1
  // 格言可能以「？」「！」結尾（2026-12-04 曾因只認「。」而把後面的機制句一起換掉）
  const j = t.slice(i).search(/[。？！]/) + i + 1
  return [t.slice(0, i), t.slice(i, j), t.slice(j)]
}

if (arg === '--show') {
  for (const [, to, texts] of segment(src)) {
    texts.forEach((t, k) => {
      const [h, m] = split(t)
      console.log(`${maximHits(t) ? '＊' : '　'}${to} ${k}${SLOT[k]}｜${h}｜${m}`)
    })
  }
} else {
  const { src: s, maxims } = JSON.parse(fs.readFileSync(arg, 'utf8'))
  const seg = segment(s)
  let n = 0
  const rows = seg.filter(([, to]) => maxims[to]).map(([from, to, texts]) => {
    return [from, to, texts.map((t, k) => {
      const m = maxims[to][k]
      if (m == null) return t
      if (!/[。？！]$/.test(m) || m.split(/[。？！]/).length !== 2) throw new Error(`${to} ${k}：格言要剛好一句、以句號結尾`)
      const [h, , rest] = split(t)
      n++
      return h + m + rest
    })]
  })
  const unknown = Object.keys(maxims).filter((to) => !seg.some((r) => r[1] === to))
  if (unknown.length) throw new Error('這一段沒有：' + unknown.join('、'))
  const spec = arg.replace(/\.json$/, '.spec.json')
  fs.writeFileSync(spec, JSON.stringify({ domain, suit, rows }), 'utf8')
  execFileSync('python', [path.join(__dirname, 'rows.py'), spec], { stdio: 'inherit' })
  console.log(s, '換了', n, '句格言')
}
