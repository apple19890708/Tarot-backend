// 大×小的組句核心（計畫書 §17.4），各領域共用；領域差別只在大牌說法與小牌說法兩個模組：
//   大→小：開頭錨在小牌（to，用 <領域>Suits/<花色>.js 的 A），第二子句放大牌（from，用大牌模組的 MAJ）
//   小→大：開頭錨在大牌（to，用 MAJ2；皇后、國王兩段改用 ALT2），第二子句放小牌（from，用 B）
// 連接詞依兩張牌實際的好壞選（CONN），後半段（機制＋著力點）手寫成 tails.json。
//
// 用法見各領域的薄包裝（workHeads.js、socialHeads.js）：
//   node scripts/pairtools/<領域>Heads.js <花色> <大牌>       列出大→小這一段 14 列的開頭
//   node scripts/pairtools/<領域>Heads.js <小牌>              列出小→大這一段 22 列的開頭
//   node scripts/pairtools/<領域>Heads.js --build tails.json out.json
//
// tails.json：{"suit":"wands","major":"愚人","tails":{"權杖王牌":[4 段後半],...}}
//          或 {"suit":"wands","minor":"權杖三","tails":{"愚人":[...],...}}
const path = require('path')

const SUIT_OF = { 權杖: 'wands', 聖杯: 'cups', 寶劍: 'swords', 錢幣: 'pentacles' }
const suitOf = (card) => SUIT_OF[card.slice(0, 2)]

function makeHeads({ domain, majors, suitsDir }) {
  const { MAJORS, MAJ, MAJ2, ALT2, CONN, MAJ_GOOD } = majors
  const load = (suit) => require(path.join(suitsDir, `${suit}.js`))

  function connector(key, clause, n, opening = '') {
    const clash = (x) => clause.includes(x) || opening.includes(x) || x.slice(-1) === clause[0]
    let c = CONN[key][n % 4]
    for (let d = 1; d < 4 && clash(c); d += 1) c = CONN[key][(n + d) % 4]
    return c
  }

  const join = (opening, firstGood, secondGood, second, n) =>
    `${opening}，${connector((firstGood ? 'G' : 'B') + (secondGood ? 'G' : 'B'), second, n, opening)}${second}。`

  // 大→小：段序 s＝大牌、列序 i＝小牌；slot 0＝大正小正、1＝大正小逆、2＝大逆小正、3＝大逆小逆
  function heads(suit, major) {
    const { A, GOOD } = load(suit)
    const cards = Object.keys(A)
    const s = MAJORS.indexOf(major)
    const [mu, mr] = MAJ[major]
    const mg = MAJ_GOOD(major)
    return cards.map((card, i) => {
      const [au, ar] = A[card]
      const op = [au[(i + s) % 8], ar[(i + s) % 8], au[(i + s + 4) % 8], ar[(i + s + 4) % 8]]
      const sc = [mu[i % 8], mu[(i + 5) % 8], mr[(i + 2) % 8], mr[(i + 7) % 8]]
      const g = GOOD(card)
      const first = [g[0], g[1], g[0], g[1]]
      const second = [mg[0], mg[0], mg[1], mg[1]]
      return [card, op.map((o, k) => join(o, first[k], second[k], sc[k], i + s + k))]
    })
  }

  // 小→大：段序 s＝小牌、列序 i＝大牌；slot 0＝小正大正、1＝小正大逆、2＝小逆大正、3＝小逆大逆
  function headsSmall(minor) {
    const { A, B, GOOD } = load(suitOf(minor))
    const s = Object.keys(A).indexOf(minor)
    const [bu, br] = B[minor]
    const g = GOOD(minor)
    const rank = minor.slice(2)
    return MAJORS.map((m, i) => {
      const [mu, mr] = MAJ2[m]
      const alt = ALT2[m]
      let op
      if (rank === '皇后') op = [alt[0][0], alt[1][0], alt[0][1], alt[1][1]]
      else if (rank === '國王') op = [alt[0][1], alt[1][1], alt[0][0], alt[1][0]]
      else op = [mu[(i + s) % 8], mr[(i + s) % 8], mu[(i + s + 4) % 8], mr[(i + s + 4) % 8]]
      const sc = [bu[i % 8], bu[(i + 5) % 8], br[(i + 2) % 8], br[(i + 7) % 8]]
      const mg = MAJ_GOOD(m)
      const first = [mg[0], mg[1], mg[0], mg[1]]
      const second = [g[0], g[0], g[1], g[1]]
      return [m, op.map((o, k) => join(o, first[k], second[k], sc[k], i + s + k))]
    })
  }

  function cli(args) {
    if (args[0] === '--build') {
      const fs = require('fs')
      const { suit, major, minor, tails } = JSON.parse(fs.readFileSync(args[1], 'utf8'))
      const src = major || minor
      const list = major ? heads(suit, major) : headsSmall(minor)
      const rows = list.map(([to, hs]) => {
        const t = tails[to]
        if (!t || t.length !== 4) throw new Error('缺 ' + to + ' 的後半段')
        return [src, to, hs.map((h, k) => h + t[k])]
      })
      fs.writeFileSync(args[2], JSON.stringify({ domain, suit: suit || suitOf(minor), rows }), 'utf8')
      console.log(src, rows.length, '列')
    } else {
      const list = args.length === 2 ? heads(args[0], args[1]) : headsSmall(args[0])
      for (const [to, hs] of list) console.log(to, JSON.stringify(hs))
    }
  }

  return { heads, headsSmall, suitOf, cli }
}

module.exports = { makeHeads, suitOf }
