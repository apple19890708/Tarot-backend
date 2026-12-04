// 托特塔羅 78 張牌（v30 3-2、3-3、附錄 A～C）。
//
// - 不放進 MongoDB 的 Card collection：塔羅抽牌用 $sample 抽整個 collection，混放會抽到托特的牌（同雷諾曼）。
// - 對應（字母、路徑、占星、質點、子元素）照計畫書附錄，是傳統體系的事實。
//   托特和黃金黎明不同處：皇帝配 Tzaddi、第 28 路徑；星星配 He、第 15 路徑（3-3-1）。
//   筆記權杖三、權杖七的占星有誤，採標準對應（太陽在牡羊、火星在獅子）。
// - 文字（keywords、meaning、blocked、celticHints、correspondenceNote）在 text/ 底下，
//   是 Claude Code 依 ../Tfontend/doc/托特塔羅/ 的筆記重點重新撰寫，不是筆記原文，也不是 AI API 產生的。
// - element：元素尊貴（3-3-6）用。行星大牌是 null，尊貴裡當中性（D4）。
// - rwsName：對應的偉特名稱，只給對照表與 AI 檢查用，結果頁不顯示。

const { deepFreeze } = require('../../lib/deepFreeze')
const { DECANS, QUADRANTS, SIGNS, signByKey, SUIT_OF_ELEMENT } = require('./astrology')
const { PATHS } = require('./treeOfLife')

const TEXT = {
  ...require('./text/major'),
  ...require('./text/wands'),
  ...require('./text/cups'),
  ...require('./text/swords'),
  ...require('./text/disks'),
}

const H = (letter, name, meaning) => ({ letter, name, meaning })
const ELEMENT_CARD = (element) => ({ kind: 'element', element })
const PLANET_CARD = (planet) => ({ kind: 'planet', planet })
const SIGN_CARD = (sign) => ({ kind: 'sign', sign, from: signByKey[sign].from, to: signByKey[sign].to })

// 大牌：id、slug、托特名、英文、偉特名、字母、占星、尊貴用元素
const MAJORS = [
  [0, 'fool', '愚者', 'The Fool', '愚者', H('א', 'Aleph', '牛'), ELEMENT_CARD('air'), 'air'],
  [1, 'magus', '魔法師', 'The Magus', '魔術師', H('ב', 'Beth', '房屋'), PLANET_CARD('mercury'), null],
  [2, 'priestess', '女祭司', 'The Priestess', '女祭司', H('ג', 'Gimel', '駱駝'), PLANET_CARD('moon'), null],
  [3, 'empress', '皇后', 'The Empress', '皇后', H('ד', 'Daleth', '門'), PLANET_CARD('venus'), null],
  [4, 'emperor', '皇帝', 'The Emperor', '皇帝', H('צ', 'Tzaddi', '釣鉤'), SIGN_CARD('aries'), 'fire'],
  [5, 'hierophant', '教皇', 'The Hierophant', '教皇', H('ו', 'Vav', '釘子'), SIGN_CARD('taurus'), 'earth'],
  [6, 'lovers', '戀人', 'The Lovers', '戀人', H('ז', 'Zayin', '劍'), SIGN_CARD('gemini'), 'air'],
  [7, 'chariot', '戰車', 'The Chariot', '戰車', H('ח', 'Cheth', '圍籬'), SIGN_CARD('cancer'), 'water'],
  [8, 'adjustment', '調整', 'Adjustment', '正義', H('ל', 'Lamed', '趕牛棒'), SIGN_CARD('libra'), 'air'],
  [9, 'hermit', '隱士', 'The Hermit', '隱士', H('י', 'Yod', '手'), SIGN_CARD('virgo'), 'earth'],
  [10, 'fortune', '命運', 'Fortune', '命運之輪', H('כ', 'Kaph', '手掌'), PLANET_CARD('jupiter'), null],
  [11, 'lust', '慾望', 'Lust', '力量', H('ט', 'Teth', '蛇'), SIGN_CARD('leo'), 'fire'],
  [12, 'hanged-man', '倒吊人', 'The Hanged Man', '倒吊人', H('מ', 'Mem', '水'), ELEMENT_CARD('water'), 'water'],
  [13, 'death', '死亡', 'Death', '死神', H('נ', 'Nun', '魚'), SIGN_CARD('scorpio'), 'water'],
  [14, 'art', '藝術', 'Art', '節制', H('ס', 'Samekh', '支柱'), SIGN_CARD('sagittarius'), 'fire'],
  [15, 'devil', '惡魔', 'The Devil', '惡魔', H('ע', 'Ayin', '眼睛'), SIGN_CARD('capricorn'), 'earth'],
  [16, 'tower', '高塔', 'The Tower', '塔', H('פ', 'Pe', '嘴'), PLANET_CARD('mars'), null],
  [17, 'star', '星星', 'The Star', '星星', H('ה', 'He', '窗戶'), SIGN_CARD('aquarius'), 'air'],
  [18, 'moon', '月亮', 'The Moon', '月亮', H('ק', 'Qoph', '後腦'), SIGN_CARD('pisces'), 'water'],
  [19, 'sun', '太陽', 'The Sun', '太陽', H('ר', 'Resh', '頭'), PLANET_CARD('sun'), null],
  [20, 'aeon', '新時代', 'The Aeon', '審判', H('ש', 'Shin', '牙齒'), ELEMENT_CARD('fire'), 'fire'],
  [21, 'universe', '宇宙', 'The Universe', '世界', H('ת', 'Tav', '印記'), PLANET_CARD('saturn'), null],
]

const SUITS = [
  { key: 'wands', zh: '權杖', en: 'Wands', rws: '權杖', element: 'fire' },
  { key: 'cups', zh: '聖杯', en: 'Cups', rws: '聖杯', element: 'water' },
  { key: 'swords', zh: '寶劍', en: 'Swords', rws: '寶劍', element: 'air' },
  { key: 'disks', zh: '圓盤', en: 'Disks', rws: '錢幣', element: 'earth' },
]

// 數字牌的標題（附錄 B；D13：聖杯六「愉悅」、寶劍五「挫敗」、圓盤四「權力」）
const TITLES = {
  wands: [['統轄', 'Dominion'], ['德行', 'Virtue'], ['完成', 'Completion'], ['衝突', 'Strife'], ['勝利', 'Victory'], ['勇氣', 'Valour'], ['迅速', 'Swiftness'], ['力量', 'Strength'], ['壓抑', 'Oppression']],
  cups: [['愛', 'Love'], ['豐饒', 'Abundance'], ['奢華', 'Luxury'], ['失望', 'Disappointment'], ['愉悅', 'Pleasure'], ['墮落', 'Debauch'], ['枯竭', 'Indolence'], ['快樂', 'Happiness'], ['飽和', 'Satiety']],
  swords: [['和平', 'Peace'], ['憂傷', 'Sorrow'], ['休戰', 'Truce'], ['挫敗', 'Defeat'], ['科學', 'Science'], ['徒勞', 'Futility'], ['干擾', 'Interference'], ['殘忍', 'Cruelty'], ['毀滅', 'Ruin']],
  disks: [['變化', 'Change'], ['作工', 'Works'], ['權力', 'Power'], ['憂慮', 'Worry'], ['成功', 'Success'], ['失敗', 'Failure'], ['謹慎', 'Prudence'], ['獲益', 'Gain'], ['財富', 'Wealth']],
}

const NUM_ZH = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
const NUM_EN = ['', 'Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']

// 宮廷牌：階級、中英文、偉特對應、階級元素、質點、在花色中的順序（id 依公主、王子、女王、騎士）
const COURTS = [
  { rank: 'princess', zh: '公主', en: 'Princess', rws: '侍者', element: 'earth', sephirah: 10 },
  { rank: 'prince', zh: '王子', en: 'Prince', rws: '騎士', element: 'air', sephirah: 6 },
  { rank: 'queen', zh: '女王', en: 'Queen', rws: '皇后', element: 'water', sephirah: 3 },
  { rank: 'knight', zh: '騎士', en: 'Knight', rws: '國王', element: 'fire', sephirah: 2 },
]
const ELEMENT_ZH = { fire: '火', water: '水', air: '風', earth: '土' }
const ELEMENT_EN = { fire: 'Fire', water: 'Water', air: 'Air', earth: 'Earth' }

// 騎士、女王、王子的黃道範圍（附錄 C）：從前一個星座的 20° 到本星座的 20°，sign 是佔三分之二的那個星座
const SPANS = {
  'wands-knight': 'sagittarius', 'wands-queen': 'aries', 'wands-prince': 'leo',
  'cups-knight': 'pisces', 'cups-queen': 'cancer', 'cups-prince': 'scorpio',
  'swords-knight': 'gemini', 'swords-queen': 'libra', 'swords-prince': 'aquarius',
  'disks-knight': 'virgo', 'disks-queen': 'capricorn', 'disks-prince': 'taurus',
}
function spanOf(sign) {
  const s = signByKey[sign]
  return { kind: 'span', sign, from: (s.from + 350) % 360, to: s.from + 20 }
}
function quadrantOf(suit) {
  const q = QUADRANTS[suit]
  return { kind: 'quadrant', quadrant: q.center, from: q.from, to: q.to }
}

function textOf(slug) {
  const t = TEXT[slug]
  if (!t) throw new Error(`托特牌 ${slug} 缺文字（src/data/thoth/text/）`)
  return {
    keywords: t.keywords,
    meaning: t.meaning,
    blocked: t.blocked,
    celticHints: t.celticHints,
    correspondenceNote: t.correspondenceNote,
  }
}

const pathOfCard = Object.fromEntries(PATHS.map((p) => [p.cardSlug, p.number]))

const RAW = []
for (const [id, slug, nameZh, nameEn, rwsName, hebrew, astrology, element] of MAJORS) {
  RAW.push({
    id, slug, nameZh, nameEn, title: null, rwsName,
    arcana: 'major', suit: null, rank: null,
    element, astrology, hebrew, path: pathOfCard[slug], sephirah: null, subElement: null,
  })
}
SUITS.forEach((suit, s) => {
  const base = 22 + s * 14
  for (let n = 1; n <= 10; n++) {
    const rank = n === 1 ? 'ace' : String(n)
    const slug = `${suit.key}-${n === 1 ? 'ace' : String(n).padStart(2, '0')}`
    const [titleZh, titleEn] = n === 1 ? [null, null] : TITLES[suit.key][n - 2]
    const decan = DECANS.find((d) => d.cardSlug === slug)
    RAW.push({
      id: base + n - 1,
      slug,
      nameZh: `${suit.zh}${NUM_ZH[n]}`,
      nameEn: `${NUM_EN[n]} of ${suit.en}`,
      title: titleZh ? { zh: titleZh, en: titleEn } : null,
      rwsName: n === 1 ? `${suit.rws}王牌` : `${suit.rws}${NUM_ZH[n]}`,
      arcana: 'minor', suit: suit.key, rank,
      element: suit.element,
      astrology: n === 1
        ? quadrantOf(suit.key)
        : { kind: 'decan', sign: decan.sign, planet: decan.planet, decan: decan.index, from: decan.from, to: decan.to },
      hebrew: null, path: null, sephirah: n, subElement: null,
    })
  }
  COURTS.forEach((court, c) => {
    const slug = `${suit.key}-${court.rank}`
    RAW.push({
      id: base + 10 + c,
      slug,
      nameZh: `${suit.zh}${court.zh}`,
      nameEn: `${court.en} of ${suit.en}`,
      title: null,
      rwsName: `${suit.rws}${court.rws}`,
      arcana: 'minor', suit: suit.key, rank: court.rank,
      element: suit.element,
      astrology: court.rank === 'princess' ? quadrantOf(suit.key) : spanOf(SPANS[slug]),
      hebrew: null, path: null, sephirah: court.sephirah,
      subElement: {
        zh: `${ELEMENT_ZH[suit.element]}中之${ELEMENT_ZH[court.element]}`,
        en: `${ELEMENT_EN[court.element]} of ${ELEMENT_EN[suit.element]}`,
        suitElement: suit.element,
        rankElement: court.element,
      },
    })
  })
})

const cards = RAW.map((card) => ({ ...card, ...textOf(card.slug), image: `/thoth/${card.slug}.svg` }))
// 查表沿用雷諾曼的 Map。注意 deepFreeze 凍結的是 Map 裡的牌，Map 本身的 set／delete 擋不住：只讀、不要改
const cardById = new Map(cards.map((c) => [c.id, c]))
const cardBySlug = new Map(cards.map((c) => [c.slug, c]))

// 有星座的牌的星座：星座大牌、數字牌、騎士／女王／王子；元素大牌、行星大牌、王牌、公主是 null
function signOfCard(card) {
  const a = card.astrology
  return a.kind === 'sign' || a.kind === 'decan' || a.kind === 'span' ? a.sign : null
}

module.exports = deepFreeze({ cards, cardById, cardBySlug, SUITS, signOfCard, SIGNS, SUIT_OF_ELEMENT })
