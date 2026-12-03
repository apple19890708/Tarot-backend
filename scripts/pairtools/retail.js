// 只換後半、開頭不動（計畫書 §19：work 改寫法時用）。開頭＝第一個句號（含）之前。
//   node scripts/pairtools/retail.js <domain> <suit> --show <來源牌>    印出這一段每列的開頭
//   node scripts/pairtools/retail.js <domain> <suit> <tails.json>       tails.json：{"src":"吊人","tails":{"權杖王牌":[4 段後半],...}}
// 寫回時沿用 rows.py（整列置換），所以先輸出 spec 再呼叫它。
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const MAJORS = ['愚人', '魔術師', '女祭司', '女皇', '皇帝', '教皇', '戀人', '戰車', '力量', '隱士',
  '命運之輪', '正義', '吊人', '死神', '節制', '惡魔', '塔', '星星', '月亮', '太陽', '審判', '世界']
const [domain, suit, arg, src] = process.argv.slice(2)
const { COMBOS } = require(path.join(__dirname, '..', 'pairs', domain, `${suit}.js`))
const head = (t) => t.slice(0, t.indexOf('。') + 1)
// suit＝major 時是大×大（major.js 全部都是大牌對大牌）
const segment = (s) => COMBOS.filter((r) => r[0] === s && (suit === 'major' || MAJORS.includes(r[0]) !== MAJORS.includes(r[1])))

if (arg === '--show') {
  for (const [, to, texts] of segment(src)) console.log(to, JSON.stringify(texts.map(head)))
} else {
  const { src: s, tails } = JSON.parse(fs.readFileSync(arg, 'utf8'))
  const rows = segment(s).map(([from, to, texts]) => {
    const t = tails[to]
    if (!t || t.length !== 4) throw new Error('缺 ' + to + ' 的後半段')
    return [from, to, texts.map((x, k) => head(x) + t[k])]
  })
  if (rows.length !== Object.keys(tails).length) throw new Error('tails 的列數和這一段不合')
  const spec = arg.replace(/\.json$/, '.spec.json')
  fs.writeFileSync(spec, JSON.stringify({ domain, suit, rows }), 'utf8')
  execFileSync('python', [path.join(__dirname, 'rows.py'), spec], { stdio: 'inherit' })
  console.log(s, rows.length, '列')
}
