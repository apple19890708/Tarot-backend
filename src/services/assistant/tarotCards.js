// v32 小助手查偉特塔羅的牌（lookupCard 的 deck: tarot）。牌義在資料庫（78 張），名稱的寫法各家不同：
// 2026-12-09 排查（S5）：原本只做完全比對（中文名、slug、英文名），AI 給「愚人」「權杖一」「寶劍王后」就查不到；
// 托特、雷諾曼早就有部分比對。改成：名稱清單第一次用到時載入一次（78 筆，只有名稱與 id），
// 先把常見的別名換成網站的寫法，再用 findLocalCard（完全相同 → 包含）找，找到才依 id 查完整的牌義。
const { findLocalCard } = require('./tools')
const { squash } = require('./knowledge')

// 網站資料庫的寫法：愚者、魔術師、女祭司、教皇、吊人／倒吊人、塔／高塔；小牌是「權杖王牌」「聖杯侍者」「寶劍皇后」「錢幣國王」
const MAJOR_ALIASES = Object.freeze({
  愚人: '愚者',
  傻瓜: '愚者',
  魔法師: '魔術師',
  女教皇: '女祭司',
  教宗: '教皇',
  祭司長: '教皇',
  命運: '命運之輪',
  命運輪: '命運之輪',
  隱者: '隱士',
  死亡: '死神',
  審判日: '審判',
  星: '星星',
  // 資料庫可能是其中一種：兩邊都試
  吊人: '倒吊人',
  倒吊人: '吊人',
  塔: '高塔',
  高塔: '塔',
})
const SUITS = [
  [/星幣|金幣|硬幣|五角星|錢幣/g, '錢幣'],
  [/權仗|木杖|權杖/g, '權杖'],
  [/聖杯|水杯/g, '聖杯'],
]
const RANKS = [
  [/(一|1|ace)$/i, '王牌'],
  [/(侍從|隨從|僕人|侍衛|公主|page)$/i, '侍者'],
  [/(王后|女王|queen)$/i, '皇后'],
  [/(king)$/i, '國王'],
  [/(knight)$/i, '騎士'],
]
const DIGITS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']

/** AI 給的牌名 → 依序要試的寫法（去掉正逆位、括號、「牌」字，換成網站的別名） */
function tarotNameCandidates(raw) {
  const cleaned = String(raw || '')
    .slice(0, 60)
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/正位|逆位|的牌|牌$/g, '')
    .replace(/[\s「」『』"']/g, '')
    .trim()
  if (!cleaned) return []
  let suited = cleaned
  for (const [pattern, to] of SUITS) suited = suited.replace(pattern, to)
  suited = suited.replace(/(權杖|聖杯|寶劍|錢幣)(10|[2-9])$/, (_, suit, number) => `${suit}${DIGITS[Number(number)]}`)
  if (/^(權杖|聖杯|寶劍|錢幣)/.test(suited)) for (const [pattern, to] of RANKS) suited = suited.replace(pattern, to)
  // 別名表是一般物件：只查自己的鍵（「constructor」這類名字不會拿到原型鏈上的東西）
  const alias = (name) => (Object.hasOwn(MAJOR_ALIASES, name) ? MAJOR_ALIASES[name] : null)
  const candidates = [cleaned, suited, alias(cleaned), alias(suited)].filter(Boolean)
  return [...new Set(candidates)]
}

/**
 * Card：Mongoose 的 Card model（測試注入假的）。回傳 find(name) → 牌（lean）或 null
 * fields：要查回來的欄位
 */
function createTarotCardFinder({ Card, fields = 'nameZh nameEn keywords summary sections' }) {
  let index = null
  function loadIndex() {
    if (!index) {
      index = Promise.resolve(Card.find({}).select('nameZh nameEn slug').lean()).then(
        (list) => {
          // 載入時資料庫剛好是空的（還沒連上、正在匯入）：不留，下次再讀
          if (!Array.isArray(list) || !list.length) index = null
          return Array.isArray(list) ? list : []
        },
        (error) => {
          index = null
          throw error
        },
      )
    }
    return index
  }

  return async function findTarotCard(name) {
    const candidates = tarotNameCandidates(name)
    if (!candidates.length) return null
    const list = await loadIndex()
    for (const candidate of candidates) {
      // 部分比對要至少兩個字，不然「星」會對到「星星」以外的牌
      const card = findLocalCard(list, candidate)
      if (card && (squash(candidate).length >= 2 || [card.nameZh, card.nameEn, card.slug].some((value) => squash(value) === squash(candidate)))) {
        return Card.findOne({ _id: card._id }).select(fields).lean()
      }
    }
    return null
  }
}

module.exports = { tarotNameCandidates, createTarotCardFinder, MAJOR_ALIASES }
