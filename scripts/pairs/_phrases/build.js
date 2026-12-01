// 小牌 × 小牌牌對的組合器（v11 §5，人工撰寫的短語，未使用 AI）。
//
// 舊版只有四種句型（A，B／A，但B／A，好在B／既…也…），而且每張牌正逆位各一句，
// 同一張牌配 55 個對象開頭一字不差，讀起來像填空（v11 §1～§3）。這一版改成：
//
//   1. 敘事動作由「兩張牌的關係」決定（§5.1）：同花色＝疊加、元素相合＝互補、元素相剋＝拉扯、
//      元素無關＝分工、數字接續＝因果；再依兩邊的好壞（語意正負，不是正逆位）挑「共振／落差／補位／釐清」。
//   2. 每張牌的正逆位各 3 種說法（u／r），著力點各 3 種（uDo／rDo），依牌名雜湊選用（§5.2）：
//      同一組牌永遠得到同一句（可重現），不同對象會換句話說。
//   3. 極性保護照舊（§5.3）：連接詞與敘事動作看 uBad／rGood，逆位只衰減不翻轉。
//   4. 句子一律三段：兩張牌的狀態 → 湊在一起的機制 → 具體著力點（v11 §11 的深度標準）。
//
// 短語表格式（_phrases/<領域>.js）：
//   { THEMES: { wands: [名詞, 名詞], ... }, CARDS: { [牌名]: { u: [3], r: [3], uDo: [3], rDo: [3], uBad?, rGood? } } }
//   u／r     正位／逆位的狀態子句（可以單獨成句，也接得在連接詞後面）
//   uDo／rDo 這張牌在正位／逆位時的著力點（祈使子句，帶數量、期限或形式；不預設身分或關係階段）
//   THEMES   這個領域裡四個花色各代表什麼（填進機制句的 {F}／{T}）

const { clausesOf } = require('./clauses')

const SUITS = ['wands', 'cups', 'swords', 'pentacles']
const SUIT_CARDS = { wands: '權杖', cups: '聖杯', swords: '寶劍', pentacles: '錢幣' }
const RANKS = ['王牌', '二', '三', '四', '五', '六', '七', '八', '九', '十', '侍者', '騎士', '皇后', '國王']
const ELEMENT = { wands: 'fire', cups: 'water', swords: 'air', pentacles: 'earth' }

function cardName(suit, rankIndex) {
  return `${SUIT_CARDS[suit]}${RANKS[rankIndex]}`
}

// 穩定的字串雜湊（FNV-1a），讓同一組牌每次產生同一句
function hash(text) {
  let h = 2166136261
  for (const ch of text) {
    h ^= ch.codePointAt(0)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h
}

const pick = (list, n) => list[n % list.length]

// 同一組四句不得重用子句（v11 §16）：從雜湊選到的那一個往後找第一個「切開後的子句都還沒用過」的變體；
// 全部用過才退回原本那一個（稽核會報出來，代表該補變體）
function pickFresh(list, n, used) {
  for (let k = 0; k < list.length; k += 1) {
    const candidate = list[(n + k) % list.length]
    if (!clausesOf(candidate).some((clause) => used.has(clause))) return candidate
  }
  return pick(list, n)
}

function markUsed(text, used) {
  clausesOf(text).forEach((clause) => used.add(clause))
}

// 兩張牌的關係：同花色／相合（火風、水土）／相剋（火水、風土）／無關（火土、水風）；不同花色且數字往上接一號＝因果
function relationOf(fromSuit, fromRank, toSuit, toRank) {
  if (fromSuit === toSuit) return 'same'
  if (fromRank <= 8 && toRank === fromRank + 1) return 'step'
  const pair = [ELEMENT[fromSuit], ELEMENT[toSuit]].sort().join('-')
  if (pair === 'air-fire' || pair === 'earth-water') return 'ally'
  if (pair === 'fire-water' || pair === 'air-earth') return 'rival'
  return 'cross'
}

// 機制句：{F}＝前一張的花色主題、{T}＝後一張的花色主題。key＝前一張好壞 + 後一張好壞（g／b）
const MECHANISM = {
  same: {
    gg: [
      '同一股{F}疊了兩層，這件事正在成形',
      '兩張都在講{F}，勁道夠，方向也一致',
      '{F}一路順下來，最該小心的是順到不再檢查',
      '同樣的力量疊在一起，好處加倍，盲點也加倍',
      '{F}是這組最確定的東西，可以放心靠它',
      '{F}前後呼應，代表不是一時興起',
    ],
    gb: [
      '同一條線上前面還順、後面就卡，問題出在{F}的後段',
      '{F}起頭不錯，撐到後面卻走樣',
      '前一張的好沒能延續，{F}在半路漏了氣',
      '同一股{F}前後不一致，最容易讓人誤判情勢',
    ],
    bg: [
      '{F}前面卡過，後面已經在回穩',
      '同一條線上先跌後起，{F}正在自己修復',
      '前面的不順沒有一路延續，{F}找回了節奏',
      '最差的那段在前面，{F}正往回走',
    ],
    bb: [
      '同一種問題疊兩層，{F}的毛病被放大了',
      '{F}前後都卡，不是運氣，是同一個習慣在重複',
      '兩張都在講{F}出狀況，代表這不是偶發',
      '{F}一路往下，越晚處理越難收',
    ],
  },
  step: {
    gg: [
      '前一步的{F}做足了，{T}才接得上',
      '這是一步接一步的走法，順序對了',
      '{F}鋪好了路，{T}是自然的下一步',
      '{F}在前、{T}在後，先後順序剛好',
    ],
    gb: [
      '前一步走得好，下一步卻沒接穩',
      '{F}做到了，進到{T}這一關才卡',
      '{F}那一步沒問題，{T}是下一個要補的功課',
      '{F}給了起步的力氣，接到{T}時卻斷了線',
    ],
    bg: [
      '前一步沒走穩，下一步反而接住了',
      '{F}那一關沒過好，{T}給了第二次機會',
      '{F}的缺口留在前面，{T}已經往前走了',
      '{F}這一步跌了一下，{T}把路接了回來',
    ],
    bb: [
      '前一步沒做完就跳下一步，兩關一起卡',
      '{F}的功課沒交，{T}自然接不上',
      '{F}沒走穩就急著談{T}，順序亂了',
      '{F}還沒收好就往{T}跨，兩頭都懸著',
    ],
  },
  ally: {
    gg: [
      '{F}帶動{T}，兩邊互相供力',
      '{F}和{T}本來就互補，這組是順的',
      '有{F}撐著，{T}更放得開',
      '{F}點火、{T}接手，力氣不會白費',
      '{F}和{T}朝同一個方向使力',
      '{T}正好接住{F}，這種組合少見地省力',
    ],
    gb: [
      '缺的不是{F}，是{T}',
      '{F}到位了，{T}卻沒跟上，好處接不下去',
      '光有{F}撐不起{T}的缺口',
      '{F}越足，越看得出{T}那一塊的空',
    ],
    bg: [
      '{T}還撐著，{F}的缺口補得回來',
      '先別急著怪{F}，{T}其實接得住',
      '{T}是這組的底，{F}可以靠它慢慢回來',
      '{F}弱了一點，{T}正好補位',
    ],
    bb: [
      '不是{T}先出問題，是{F}先垮了，{T}跟著被拖下來',
      '{F}和{T}一起往下拉，拖越久越難收',
      '兩邊都卡的時候，先解{F}，{T}才會跟著鬆',
      '{F}和{T}本來互相撐，現在變成互相拖',
    ],
  },
  rival: {
    gg: [
      '{F}和{T}步調不同，好事也可能各走各的',
      '{F}要快、{T}要穩，兩邊都好卻不一定同拍',
      '最怕的是{F}跑在前面，{T}還沒跟上',
      '{F}和{T}會互相拉扯，好處是彼此牽制住了',
      '兩股好的力量方向不同，要有人來對拍',
      '{F}和{T}都夠，難的是讓它們不互相抵銷',
    ],
    gb: [
      '{F}越用力，{T}越容易被壓垮',
      '{F}和{T}本來就不同調，{T}一弱就更明顯',
      '拿{F}去推，只會讓{T}的問題更僵',
      '{F}是好的，用錯地方卻會讓{T}更糟',
    ],
    bg: [
      '{T}還穩，正好壓住{F}的亂',
      '{F}不在狀態，{T}反而不受干擾',
      '{F}弱下來，{T}才有空間發揮',
      '{T}撐得住，{F}的問題暫時不會擴大',
    ],
    bb: [
      '{F}和{T}互相抵銷，兩頭都使不上力',
      '最怕的是兩頭都想顧，結果兩頭都顧不到',
      '{F}和{T}各卡各的，不是同一個結，要分開解',
      '{F}的亂加上{T}的僵，這組最容易原地打轉',
    ],
  },
  cross: {
    gg: [
      '{F}顧前面，{T}顧後面，分工清楚就好',
      '{F}和{T}各管一塊，彼此不太干擾',
      '{F}和{T}都在線上，把兩件事排出先後就行',
      '兩股力量互不衝突，難的是別貪心同時全開',
    ],
    gb: [
      '{F}夠了，卡在{T}那一頭',
      '好的一半在{F}，壞的一半在{T}，別拿一邊去抵另一邊',
      '{F}再多，也補不了{T}的洞',
      '{T}的問題不會因為{F}好就自己消失',
    ],
    bg: [
      '{T}在線上，{F}的缺口不至於拖垮全局',
      '{F}卡住，{T}還在動，先靠能動的那一邊',
      '{T}是這組的出口，{F}的事可以慢一點處理',
      '問題在{F}，資源在{T}，把兩邊接起來就好',
    ],
    bb: [
      '{F}和{T}各有各的破口，一次只補一個',
      '不是{T}拖累{F}，是兩邊同時鬆掉',
      '{F}和{T}都卡，最忌諱一口氣全部翻修',
      '兩頭都出狀況，先挑影響最大的那一頭',
    ],
  },
}

// 兩個狀態子句之間的連接詞（依語意正負，不是正逆位）。不用「但」「好在」：那是舊模具的骨架
const CONNECTIVES = {
  gg: ['而', '加上', '同時', '剛好'],
  gb: ['可是', '偏偏', '只是', '不過'],
  bg: ['幸好', '還好', '至少', '不過'],
  bb: ['再加上', '而且', '偏偏', '同時'],
}

function connect(key, clause, n) {
  const list = CONNECTIVES[key]
  for (let k = 0; k < list.length; k += 1) {
    const word = list[(n + k) % list.length]
    // 避免「剛好時機剛好」「幸好好…」這種疊字
    if (clause.includes(word) || word.at(-1) === clause[0]) continue
    return `${word}${clause}`
  }
  return clause
}

function stateOf(entry, upright) {
  const good = upright ? !entry.uBad : Boolean(entry.rGood)
  return { clauses: upright ? entry.u : entry.r, levers: upright ? entry.uDo : entry.rDo, good }
}

const ORIENT = ['正位', '逆位']

// 八種句子骨架，開頭輪流落在：前一張的狀態、後一張的狀態、兩張牌名（v11 §9 的教訓：不能每句都從來源牌的狀態開場）
const FRAMES = [
  (p) => `${p.A}，${p.CB}。${p.M}；${p.D}。`,
  (p) => `${p.from}之後抽到${p.to}：${p.A}，${p.CB}。${p.M}；${p.D}。`,
  (p) => `先是${p.A}，接著${p.B}。${p.M}。${p.D}。`,
  (p) => `${p.to}跟在${p.from}後面，${p.M}。眼前${p.A}，${p.CB}；${p.D}。`,
  (p) => `這組${p.from}配${p.to}，${p.M}。${p.A}，${p.CB}；${p.D}。`,
  (p) => `${p.from}${p.fo}、${p.to}${p.to2}，${p.A}，${p.CB}。${p.M}；${p.D}。`,
  (p) => `${p.A}；${p.to}${p.to2}說的是${p.B}。${p.M}。${p.D}。`,
  (p) => `${p.B}，前一張${p.from}講的是${p.A}。${p.M}；${p.D}。`,
]

function sentence(table, fromName, fromSuit, fromRank, toName, toSuit, toRank, slot, used, usedFrames) {
  const fromEntry = table.CARDS[fromName]
  const toEntry = table.CARDS[toName]
  const fromUp = slot < 2
  const toUp = slot % 2 === 0
  const a = stateOf(fromEntry, fromUp)
  const b = stateOf(toEntry, toUp)
  const key = `${a.good ? 'g' : 'b'}${b.good ? 'g' : 'b'}`
  const relation = relationOf(fromSuit, fromRank, toSuit, toRank)

  const h = hash(`${fromName}>${toName}`)
  const hs = hash(`${fromName}>${toName}#${slot}`)
  const F = pick(table.THEMES[fromSuit], h)
  const T = pick(table.THEMES[toSuit], h >>> 3)
  const mechanisms = MECHANISM[relation][key].map((m) => m.replaceAll('{F}', F).replaceAll('{T}', T))
  const M = pickFresh(mechanisms, hs >>> 2, used)
  markUsed(M, used)

  // 著力點落在「出問題的那一張」；兩張都好時落在後一張（接下來要怎麼用這股順勢）
  const leverSide = !b.good ? b : !a.good ? a : hs % 3 === 0 ? a : b
  const D = pickFresh(leverSide.levers, hs >>> 5, used)
  markUsed(D, used)

  const A = pickFresh(a.clauses, hs >>> 7, used)
  markUsed(A, used)
  const B = pickFresh(b.clauses, hs >>> 9, used)
  markUsed(B, used)
  const parts = {
    from: fromName,
    to: toName,
    fo: ORIENT[fromUp ? 0 : 1],
    to2: ORIENT[toUp ? 0 : 1],
    A,
    B,
    CB: connect(key, B, hs >>> 11),
    M,
    D,
  }
  // 短子句碰上短著力點時會不到 42 字（v11 §15.7 的下限）：依序換下一種骨架，直到夠長。
  // 同一組四句的骨架也不重複（帶牌名的骨架重複時，「X之後抽到Y」這類子句會撞在一起）
  const start = (h + slot * 3) % FRAMES.length
  let fallback = ''
  for (const allowReuse of [false, true]) {
    for (let k = 0; k < FRAMES.length; k += 1) {
      const index = (start + k) % FRAMES.length
      if (!allowReuse && usedFrames.has(index)) continue
      const text = FRAMES[index](parts)
      fallback = fallback || text
      if ([...text].length >= MIN_LENGTH) {
        usedFrames.add(index)
        return text
      }
    }
  }
  return fallback
}

const MIN_LENGTH = 42

function row(table, fromSuit, i, toSuit, j) {
  const fromName = cardName(fromSuit, i)
  const toName = cardName(toSuit, j)
  for (const name of [fromName, toName]) {
    if (!table.CARDS[name]) throw new Error(`短語表缺少 ${name}`)
  }
  const used = new Set()
  const usedFrames = new Set()
  return [fromName, toName, [0, 1, 2, 3].map((slot) => sentence(table, fromName, fromSuit, i, toName, toSuit, j, slot, used, usedFrames))]
}

// 「from 花色 → 其他三個花色」的 14 × 42 = 588 組
function buildCross(fromSuit, table) {
  const combos = []
  for (let i = 0; i < RANKS.length; i += 1) {
    for (const toSuit of SUITS) {
      if (toSuit === fromSuit) continue
      for (let j = 0; j < RANKS.length; j += 1) combos.push(row(table, fromSuit, i, toSuit, j))
    }
  }
  return combos
}

// 同花色 14 × 13 = 182 組（原本手寫在 <領域>/<花色>.js，v11 改由產生器統一）
function buildSame(suit, table) {
  const combos = []
  for (let i = 0; i < RANKS.length; i += 1) {
    for (let j = 0; j < RANKS.length; j += 1) {
      if (i !== j) combos.push(row(table, suit, i, suit, j))
    }
  }
  return combos
}

module.exports = { buildCross, buildSame, relationOf, SUITS, RANKS, cardName }
