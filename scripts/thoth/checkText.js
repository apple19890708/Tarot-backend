// 托特牌文字的檢查（v30 3-2）：欄位齊全、長度、和筆記的重複片段（不可照抄）。
//   node scripts/thoth/checkText.js <major|wands|cups|swords|disks> [最長可接受的共同片段，預設 8]
// 共同片段：去掉標點空白後，和那張牌的筆記共用的最長連續字串。專有名詞（Yesod、射手座）會自然出現，
// 所以門檻不是 0；超過門檻的列出來逐句改寫。
const fs = require('fs')
const path = require('path')

const GROUPS = {
  major: { dir: '01-大阿爾克那', slugs: ['fool', 'magus', 'priestess', 'empress', 'emperor', 'hierophant', 'lovers', 'chariot', 'adjustment', 'hermit', 'fortune', 'lust', 'hanged-man', 'death', 'art', 'devil', 'tower', 'star', 'moon', 'sun', 'aeon', 'universe'] },
}
const RANKS = ['ace', '02', '03', '04', '05', '06', '07', '08', '09', '10', 'princess', 'prince', 'queen', 'knight']
const SUIT_DIR = { wands: '1-權杖-Wands', cups: '2-聖杯-Cups', swords: '3-寶劍-Swords', disks: '4-圓盤-Disks' }
for (const [s, d] of Object.entries(SUIT_DIR)) GROUPS[s] = { dir: path.join('02-小阿爾克那', d), slugs: RANKS.map((r) => `${s}-${r}`) }

const ASPECTS = ['core', 'love', 'career', 'money', 'social', 'spirit']
const CELTIC = ['present', 'challenge', 'foundation', 'past', 'conscious', 'near-future', 'self', 'environment', 'hopes-fears', 'outcome']
const LEN = { meaning: [25, 110], blocked: [20, 100], celticHints: [12, 60], correspondenceNote: [20, 90] }

const [group, maxArg] = process.argv.slice(2)
const MAX = Number(maxArg || 8)
const g = GROUPS[group]
if (!g) { console.error('用法：node scripts/thoth/checkText.js <major|wands|cups|swords|disks> [門檻]'); process.exit(1) }
const NOTES = path.join(__dirname, '..', '..', '..', 'Tfontend', 'doc', '托特塔羅', g.dir)
const files = fs.readdirSync(NOTES).filter((f) => f.endsWith('.md')).sort()
const text = require(path.join(__dirname, '..', '..', 'src', 'data', 'thoth', 'text', `${group}.js`))
// 專有名詞（質點名，可帶括號裡的譯名）先換成一個記號，不算進共同片段：「Tiphareth」本身就 9 個字母
const PROPER = /(Kether|Chokmah|Binah|Chesed|Geburah|Tiphareth|Netzach|Hod|Yesod|Malkuth|Atziluth|Briah|Yetzirah|Assiah)(\s*[（(][^）)]{1,12}[）)])?/g
const strip = (s) => s.replace(PROPER, '§').replace(/[\s，。、；：「」『』（）()！？…—\-*|>#_\[\]／/]/g, '')
const lcs = (a, b) => {
  let best = ''
  for (let i = 0; i < a.length; i++) {
    for (let j = i + best.length + 1; j <= a.length; j++) {
      const piece = a.slice(i, j)
      if (b.includes(piece)) best = piece
      else break
    }
  }
  return best
}
const len = (s) => [...s].length
let problems = 0
const report = (msg) => { problems++; console.log('  ' + msg) }
g.slugs.forEach((slug, i) => {
  const t = text[slug]
  if (!t) { report(`${slug}：沒有資料`); return }
  const note = strip(fs.readFileSync(path.join(NOTES, files[i]), 'utf8'))
  if (!Array.isArray(t.keywords) || t.keywords.length < 3) report(`${slug}：keywords 少於 3 個`)
  const fields = []
  for (const k of ['meaning', 'blocked']) for (const a of ASPECTS) fields.push([`${k}.${a}`, t[k] && t[k][a], LEN[k]])
  for (const c of CELTIC) fields.push([`celticHints.${c}`, t.celticHints && t.celticHints[c], LEN.celticHints])
  fields.push(['correspondenceNote', t.correspondenceNote, LEN.correspondenceNote])
  for (const [name, s, [lo, hi]] of fields) {
    if (typeof s !== 'string' || !s.trim()) { report(`${slug} ${name}：缺`); continue }
    if (len(s) < lo || len(s) > hi) report(`${slug} ${name}：${len(s)} 字（應 ${lo}～${hi}）`)
    if (/[A-Za-z]{2,}/.test(s.replace(/Kether|Chokmah|Binah|Chesed|Geburah|Tiphareth|Netzach|Hod|Yesod|Malkuth/g, ''))) report(`${slug} ${name}：有英文`)
    const c = lcs(strip(s), note)
    if (len(c) > MAX) report(`${slug} ${name}：和筆記共用「${c}」（${len(c)} 字）`)
  }
})
const extra = Object.keys(text).filter((k) => !g.slugs.includes(k))
if (extra.length) report('多出的 slug：' + extra.join('、'))
console.log(`${group}：${g.slugs.length} 張，問題 ${problems} 項`)
process.exitCode = problems ? 1 : 0
