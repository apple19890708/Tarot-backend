// 托特塔羅的占星資料（v30 3-2、3-3、附錄 B、附錄 C）：12 星座、7 顆行星、36 旬、守護關係、相位、象限。
//
// - 黃經一律用 0°～360° 的回歸黃道，0° 是牡羊座起點。
// - 只用托特體系的七顆星（太陽、月亮、水金火木土），守護關係用古典守護，不含天王、海王、冥王。
// - 旬的主導行星照黃金黎明（迦勒底序：火、日、金、水、月、土、木，從牡羊第一旬一路循環）。
// - 數字牌落在同元素的星座：開創星座是 2～4、固定星座是 5～7、變動星座是 8～10（規則 T4 看事情在哪個階段）。

const { deepFreeze } = require('../../lib/deepFreeze')

const ELEMENTS = {
  fire: { key: 'fire', zh: '火', suit: 'wands' },
  water: { key: 'water', zh: '水', suit: 'cups' },
  air: { key: 'air', zh: '風', suit: 'swords' },
  earth: { key: 'earth', zh: '土', suit: 'disks' },
}

const MODALITIES = {
  cardinal: { key: 'cardinal', zh: '開創', stage: '起頭', firstNumber: 2 },
  fixed: { key: 'fixed', zh: '固定', stage: '維持或卡住', firstNumber: 5 },
  mutable: { key: 'mutable', zh: '變動', stage: '轉換與收尾', firstNumber: 8 },
}

const PLANETS = {
  sun: { key: 'sun', zh: '太陽', en: 'Sun' },
  moon: { key: 'moon', zh: '月亮', en: 'Moon' },
  mercury: { key: 'mercury', zh: '水星', en: 'Mercury' },
  venus: { key: 'venus', zh: '金星', en: 'Venus' },
  mars: { key: 'mars', zh: '火星', en: 'Mars' },
  jupiter: { key: 'jupiter', zh: '木星', en: 'Jupiter' },
  saturn: { key: 'saturn', zh: '土星', en: 'Saturn' },
}
const PLANET_KEYS = Object.keys(PLANETS)

// index 0～11，順序就是黃道順序；ruler 是古典守護星
const SIGNS = [
  { key: 'aries', zh: '牡羊座', en: 'Aries', element: 'fire', modality: 'cardinal', ruler: 'mars' },
  { key: 'taurus', zh: '金牛座', en: 'Taurus', element: 'earth', modality: 'fixed', ruler: 'venus' },
  { key: 'gemini', zh: '雙子座', en: 'Gemini', element: 'air', modality: 'mutable', ruler: 'mercury' },
  { key: 'cancer', zh: '巨蟹座', en: 'Cancer', element: 'water', modality: 'cardinal', ruler: 'moon' },
  { key: 'leo', zh: '獅子座', en: 'Leo', element: 'fire', modality: 'fixed', ruler: 'sun' },
  { key: 'virgo', zh: '處女座', en: 'Virgo', element: 'earth', modality: 'mutable', ruler: 'mercury' },
  { key: 'libra', zh: '天秤座', en: 'Libra', element: 'air', modality: 'cardinal', ruler: 'venus' },
  { key: 'scorpio', zh: '天蠍座', en: 'Scorpio', element: 'water', modality: 'fixed', ruler: 'mars' },
  { key: 'sagittarius', zh: '射手座', en: 'Sagittarius', element: 'fire', modality: 'mutable', ruler: 'jupiter' },
  { key: 'capricorn', zh: '摩羯座', en: 'Capricorn', element: 'earth', modality: 'cardinal', ruler: 'saturn' },
  { key: 'aquarius', zh: '水瓶座', en: 'Aquarius', element: 'air', modality: 'fixed', ruler: 'saturn' },
  { key: 'pisces', zh: '雙魚座', en: 'Pisces', element: 'water', modality: 'mutable', ruler: 'jupiter' },
].map((sign, index) => ({ ...sign, index, from: index * 30, to: index * 30 + 30 }))

const signByKey = Object.fromEntries(SIGNS.map((s) => [s.key, s]))

// 迦勒底序：牡羊第一旬是火星，之後照這個順序循環 36 次
const CHALDEAN = ['mars', 'sun', 'venus', 'mercury', 'moon', 'saturn', 'jupiter']

// 36 旬：index 0～35，第 index 旬從 index×10° 到 +10°。cardSlug 是對應的數字牌
const SUIT_OF_ELEMENT = { fire: 'wands', water: 'cups', air: 'swords', earth: 'disks' }
const DECANS = Array.from({ length: 36 }, (_, index) => {
  const sign = SIGNS[Math.floor(index / 3)]
  const part = index % 3
  const number = MODALITIES[sign.modality].firstNumber + part
  return {
    index,
    sign: sign.key,
    part: part + 1, // 第一、二、三旬
    planet: CHALDEAN[index % 7],
    from: index * 10,
    to: index * 10 + 10,
    cardSlug: `${SUIT_OF_ELEMENT[sign.element]}-${String(number).padStart(2, '0')}`,
  }
})

// 王牌與公主共管的象限（D7，3-3-4）：中心星座與換算後的黃經範圍
const QUADRANTS = {
  disks: { center: 'taurus', from: 0, to: 90 },
  wands: { center: 'leo', from: 90, to: 180 },
  cups: { center: 'scorpio', from: 180, to: 270 },
  swords: { center: 'aquarius', from: 270, to: 360 },
}

// 星座相位：兩個星座相隔幾個星座（0～6）→ 相位。1、5 個星座（30°、150°）不算相位
const ASPECTS = [
  { key: 'conjunction', zh: '同星座', distance: 0, angle: 0, tone: 'merge' },
  { key: 'sextile', zh: '六合', distance: 2, angle: 60, tone: 'support' },
  { key: 'square', zh: '四分', distance: 3, angle: 90, tone: 'tension' },
  { key: 'trine', zh: '三分', distance: 4, angle: 120, tone: 'support' },
  { key: 'opposition', zh: '對分', distance: 6, angle: 180, tone: 'tension' },
]

function normalizeLongitude(lon) {
  const x = lon % 360
  return x < 0 ? x + 360 : x
}

function signAt(longitude) {
  return SIGNS[Math.floor(normalizeLongitude(longitude) / 30)]
}

function decanAt(longitude) {
  return DECANS[Math.floor(normalizeLongitude(longitude) / 10)]
}

// 星座相隔幾個（0～6，取較短的那一邊）
function signDistance(a, b) {
  const d = Math.abs(signByKey[a].index - signByKey[b].index) % 12
  return Math.min(d, 12 - d)
}

function aspectBetween(a, b) {
  const distance = signDistance(a, b)
  return ASPECTS.find((x) => x.distance === distance) || null
}

// 黃經是否落在 [from, to)；to 可以小於 from（跨過 0°，例如權杖女王 350°～20°）
function inRange(longitude, from, to) {
  const x = normalizeLongitude(longitude)
  const f = normalizeLongitude(from)
  const t = normalizeLongitude(to)
  if (f === t) return true // 360° 整圈
  return f < t ? x >= f && x < t : x >= f || x < t
}

// 守護：這顆行星守護哪些星座
function signsRuledBy(planet) {
  return SIGNS.filter((s) => s.ruler === planet).map((s) => s.key)
}

module.exports = deepFreeze({
  ELEMENTS,
  MODALITIES,
  PLANETS,
  PLANET_KEYS,
  SIGNS,
  signByKey,
  DECANS,
  QUADRANTS,
  ASPECTS,
  SUIT_OF_ELEMENT,
  normalizeLongitude,
  signAt,
  decanAt,
  signDistance,
  aspectBetween,
  inRange,
  signsRuledBy,
})
