// 托特塔羅的門檻與字典（v30 3-7）。調整門檻改這裡，並同步計畫書 doc/v30-thoth-tarot-plan.md 的決議紀錄。
// 今日星空（3-4）的計算設定，以及規則 T1～T8（3-7）的門檻與字典。

const { deepFreeze } = require('../../lib/deepFreeze')

const SKY = {
  // 今日星空以 10 分鐘為單位計算與快取（3-8 /sky）：同一段時間的請求只算一次，存回去的紀錄重算也得到同樣結果
  bucketMinutes: 10,
  // 快取最多留幾段（每段約 1KB）。/sky?at= 可以查任意時間，要有上限
  cacheEntries: 256,
  // 逆行：比較前後各 12 小時的黃經（3-4）
  motionHalfWindowHours: 12,
  // 停滯：一天移動不到這個度數（取 2026 年每顆星日行中位數的約 5%）。
  // 2026 全年模擬：水星每次停滯約 1.2 天、金星約 2.8 天、木星與土星約 4 天，和一般「停滯幾天」的說法一致。
  stationaryDegPerDay: {
    mercury: 0.07,
    venus: 0.06,
    mars: 0.03,
    jupiter: 0.007,
    saturn: 0.0037,
  },
  // 可以查的年份範圍（astronomy-engine 在這段時間的精度沒問題，也擋掉不合理的輸入）
  minYear: 1900,
  maxYear: 2100,
  // 本命旬：離旬的邊界不到這個度數算「交界日」（3-4，和前端 zodiac.ts 的 DECAN_EDGE 一致）
  cuspDegrees: 0.5,
}

// 月相：月亮和太陽的黃經差（0～360），以 45° 為一段、四個主要月相各佔前後 22.5°
const MOON_PHASES = [
  { key: 'new', zh: '新月', center: 0 },
  { key: 'waxing-crescent', zh: '眉月', center: 45 },
  { key: 'first-quarter', zh: '上弦月', center: 90 },
  { key: 'waxing-gibbous', zh: '盈凸月', center: 135 },
  { key: 'full', zh: '滿月', center: 180 },
  { key: 'waning-gibbous', zh: '虧凸月', center: 225 },
  { key: 'last-quarter', zh: '下弦月', center: 270 },
  { key: 'waning-crescent', zh: '殘月', center: 315 },
]

// 元素尊貴（3-3-6）：兩個元素的關係。同類、互助加強；中性不影響；相剋削弱
const ELEMENT_RELATIONS = {
  fire: { fire: 'same', air: 'friendly', earth: 'neutral', water: 'contrary' },
  air: { air: 'same', fire: 'friendly', water: 'neutral', earth: 'contrary' },
  water: { water: 'same', earth: 'friendly', fire: 'contrary', air: 'neutral' },
  earth: { earth: 'same', water: 'friendly', air: 'contrary', fire: 'neutral' },
}

// 規則 T1～T8 的門檻（3-7）。數值依觸發率模擬決定，見計畫書決議紀錄
const RULES = {
  dignity: {
    // 至少有幾張相鄰的牌才判斷「發揮得好／受阻」：三張一列只判中間那張（3-3-6），
    // 只和一張牌相鄰的位置（凱爾特十字的阻礙、過去等）只列出那一組的關係，不判斷整張牌。
    // 單張牌陣例外：和今日旬牌比
    judgeMinNeighbors: 2,
  },
  elements: {
    // 某元素「過多」：張數 ≥ 牌數的一半，且至少 3 張（三張牌要三張同元素）
    dominantRatio: 0.5,
    dominantMin: 3,
    // 牌數夠多才說「缺少某元素」：五張牌缺一個元素太常見，沒有資訊量
    missingMinCards: 10,
  },
  // 「要幾張才算」的門檻多半隨牌數放大：需要 max(最少張數, 牌數 × 比例) 張（無條件進位）。
  // 例如比例 0.3：三張、五張牌陣要 2 張，凱爾特十字要 3 張。牌越多越容易湊巧撞到，門檻跟著提高
  astrology: {
    // 同一顆行星重複：有行星大牌時至少 2 張；只有數字牌（旬主星）時至少 3 張
    repeatMin: 2,
    repeatMinWithoutMajor: 3,
    repeatRatio: 0.3,
    // 同星座重複
    signRepeatMin: 2,
    signRepeatRatio: 0.3,
  },
  aspects: {
    // 開創／固定／變動某一類「主導」：至少 2 張，且超過有星座的牌的一半
    stageMin: 2,
    stageRatio: 0.5,
    // 支持（六合、三分）或緊張（四分、對分）的相位「比較多」：佔兩者合計的比例至少這麼多，且至少 2 組。
    // 十二星座裡支持的組合本來就比緊張多（4:3），單純比多少，十張牌有七成會說「支持比較多」
    toneShare: 0.75,
    toneMin: 2,
  },
  tree: {
    // 某一柱、某一層、某一界「集中」：至少 3 張，且超過小牌的六成。
    // 平衡柱本來就佔小牌的四成多（王牌、六、九、十、王子、公主），門檻太低會一直說「集中在平衡柱」
    dominantMin: 3,
    dominantRatio: 0.6,
    // 抽到的大牌在樹上首尾相接幾條路徑以上算「連成一條線」（隨牌數放大）
    chainMinPaths: 2,
    chainRatio: 0.3,
    // 樹的走向（2026-12-04 使用者要求 AI 解讀多講生命之樹）：小牌偏在樹的上半部（質點 1～6）或下半部（7～10）。
    // 小牌本來就有六成落在上半部，兩邊門檻不同。隨機模擬 2 萬次的觸發率：
    //   上半部 > 80%：五張 16%、十張 17%、十二張 13%；下半部 > 60%：五張 7%、十張 7%、十二張 5%
    halfMin: 3,
    upperRatio: 0.8,
    lowerRatio: 0.6,
    // 中柱空著：慈悲柱、嚴厲柱各至少 sideMin 張，平衡柱不超過小牌的 centerMaxRatio（觸發率五張 2%、十張 5%、十二張 5%）
    sideMin: 2,
    centerMaxRatio: 0.15,
  },
  sky: {
    // 寫進結論的星空連結最多幾項（優先順序 1：行星大牌 × 那顆星、今日旬牌、逆行）
    primaryMax: 3,
  },
}

// 行星在這件事裡代表的力量（T3、T7；Claude Code 撰寫）
const PLANET_FORCES = {
  sun: '想被看見、活出自己的力量：自信、主導，讓事情明朗',
  moon: '感受與直覺的力量：情緒起伏、安全感、心底的需要',
  mercury: '思考與溝通的力量：資訊、協商、靈活應變',
  venus: '吸引與和諧的力量：喜歡、享受，讓關係與事物變美',
  mars: '行動與衝突的力量：果斷、競爭，把阻礙打掉',
  jupiter: '擴張與機會的力量：成長、信心，往外延伸',
  saturn: '限制與結構的力量：責任、時間，把事情定型',
}

// 星座在這件事裡代表的力量（T3、T4；Claude Code 撰寫）
const SIGN_FORCES = {
  aries: '開頭的衝勁，想先做再說',
  taurus: '穩定與累積，重視實際的收穫',
  gemini: '好奇與交流，同時看好幾個可能',
  cancer: '照顧與保護，在意歸屬感',
  leo: '表現與熱情，想要被肯定',
  virgo: '細節與整理，把事情做對',
  libra: '權衡與合作，追求公平',
  scorpio: '深入與轉化，不肯停在表面',
  sagittarius: '探索與信念，想看得更遠',
  capricorn: '目標與耐力，一步一步往上爬',
  aquarius: '理想與獨立，跳出既有的框架',
  pisces: '包容與想像，界線比較模糊',
}

// 問題類型 → 牌義面向（3-7）。沒列到的（決策、沒判斷出類型）看核心牌義
const DOMAIN_ASPECTS = {
  love: 'love',
  work: 'career',
  study: 'career',
  money: 'money',
  social: 'social',
}

module.exports = deepFreeze({ SKY, MOON_PHASES, ELEMENT_RELATIONS, RULES, PLANET_FORCES, SIGN_FORCES, DOMAIN_ASPECTS })
