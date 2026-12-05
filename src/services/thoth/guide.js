// 托特學習手冊的資料（v31，詳見前端 doc/v31-thoth-learning-guide-plan.md）。
// GET /api/thoth/guide 公開（D1），不用登入：
// - 速查表：元素關係、行星與星座的力量、對照資料（和 /cards 附帶的同一份，D2：只有一份資料）
// - 78 張牌：只給對應（占星、路徑、質點、子元素、關鍵字、對應說明），不給牌義、受阻說法、位置提示
//   （牌義要登入才看得到，v30 D2）
// - 示範的抽牌結果：用規則引擎實際算，星空固定在 2026-12-04 15:50（台北），內容不會隨時間變
// 內容固定，第一次請求時算好一次就快取起來。
const { cards, cardBySlug } = require('../../data/thoth/cards')
const { spreads } = require('../../data/thoth/spreads')
const astrology = require('../../data/thoth/astrology')
const tree = require('../../data/thoth/treeOfLife')
const { ELEMENT_RELATIONS, PLANET_FORCES, SIGN_FORCES } = require('../../data/thoth/ruleConfig')
const { skyAt } = require('../../lib/astro/sky')
const { validateCommon, buildThothReading } = require('./reading')

// 第 5 章的示範時間與問題（手冊文字照這個結果寫，改了要一起改 doc/thoth-guide/05-example.md）
const DEMO_AT = new Date('2026-12-04T07:50:00Z')
const DEMOS = {
  // 第 3、4、5 章：拉扯、連通（藝術 6—9）、六合與四分、太陽在射手點亮藝術
  example: { spreadKey: 'dignity-3', question: '這份新工作值得投入嗎？', slugs: ['art', 'cups-06', 'disks-09'] },
  // 第 3 章：走向偏下（第 7～9 站）
  lower: { spreadKey: 'dignity-3', question: '', slugs: ['wands-07', 'cups-08', 'swords-09'] },
  // 第 3 章：中柱空著
  center: { spreadKey: 'elements-5', question: '', slugs: ['wands-02', 'cups-04', 'swords-03', 'disks-05', 'wands-07'] },
}
// 第 2 章：大牌、數字牌、宮廷牌各一張的對應卡片
const CORRESPONDENCE_SLUGS = ['tower', 'cups-05', 'disks-prince']

// 案例練習（2026-12-05 使用者要求「每個面向各寫 3 個案例」）：第 1～4 章每章文末，同一個星空（DEMO_AT）。
// facet 決定前端畫哪一張圖：dignity 元素關係、correspondence 對應卡片、tree 生命之樹、zodiac 黃道輪、sky 今日星空＋黃道輪。
// 手冊文字（前端 src/content/thoth-guide/01～04）照這裡算出的結果寫，改牌要一起改文字（測試會檢查關鍵結果）
const CASES = {
  // 第 1 章：元素尊貴
  'case-well': { facet: 'dignity', spreadKey: 'dignity-3', question: '要不要主動提出新企劃？', slugs: ['swords-02', 'wands-03', 'swords-04'] },
  'case-blocked': { facet: 'dignity', spreadKey: 'dignity-3', question: '這次的表演能讓大家刮目相看嗎？', slugs: ['cups-03', 'wands-06', 'cups-07'] },
  'case-mediator': { facet: 'dignity', spreadKey: 'dignity-3', question: '和室友的爭執要怎麼收場？', slugs: ['wands-04', 'swords-06', 'cups-09'] },
  // 第 2 章：牌的對應（單張牌陣，旁邊並列今日旬牌）
  'case-major': { facet: 'correspondence', spreadKey: 'single', question: '明天的簡報會順利嗎？', slugs: ['magus'] },
  'case-minor': { facet: 'correspondence', spreadKey: 'single', question: '為什麼我一直做不了決定？', slugs: ['swords-08'] },
  // 出生在巨蟹座第一旬（約 6 月 21 日～7 月 1 日）：聖杯女王的範圍包含它
  'case-court': { facet: 'correspondence', spreadKey: 'single', question: '我在這段關係裡扮演什麼角色？', slugs: ['cups-queen'], birthDecan: 9 },
  // 第 3 章：生命之樹
  'case-chain': { facet: 'tree', spreadKey: 'elements-5', question: '這段低潮要怎麼走出來？', slugs: ['art', 'universe', 'cups-06', 'swords-09', 'disks-10'] },
  'case-mercy': { facet: 'tree', spreadKey: 'elements-5', question: '新事業要不要再擴大規模？', slugs: ['wands-02', 'cups-04', 'disks-07', 'swords-02', 'cups-07'] },
  'case-upper': { facet: 'tree', spreadKey: 'elements-5', question: '搬家的計畫會成真嗎？', slugs: ['wands-ace', 'cups-02', 'swords-03', 'disks-04', 'wands-06'] },
  // 第 4 章：黃道輪
  'case-merge': { facet: 'zodiac', spreadKey: 'dignity-3', question: '要不要放下舊感情、重新開始？', slugs: ['death', 'cups-06', 'cups-07'] },
  'case-opposition': { facet: 'zodiac', spreadKey: 'dignity-3', question: '該照自己的方式做，還是聽團隊的？', slugs: ['emperor', 'wands-02', 'adjustment'] },
  'case-fixed': { facet: 'zodiac', spreadKey: 'elements-5', question: '為什麼這陣子什麼都卡住？', slugs: ['disks-05', 'wands-05', 'cups-05', 'swords-05', 'art'] },
  // 第 4 章：今日星空與本命旬
  'case-today': { facet: 'sky', spreadKey: 'dignity-3', question: '今天適合把話說開嗎？', slugs: ['swords-07', 'wands-09', 'disks-03'] },
  'case-planet': { facet: 'sky', spreadKey: 'single', question: '這個長期計畫什麼時候能完成？', slugs: ['universe'] },
  // 出生在獅子座第一旬（約 7 月 23 日～8 月 1 日）：本命旬牌是權杖五
  'case-birth': { facet: 'sky', spreadKey: 'dignity-3', question: '這次比賽我能贏嗎？', slugs: ['cups-10', 'wands-05', 'disks-02'], birthDecan: 12 },
}

// 對應卡片需要的欄位（牌義相關的不給）
function guideCard(card) {
  const { id, slug, nameZh, nameEn, title, arcana, suit, rank, element, astrology: astro, hebrew, path, sephirah, subElement, keywords, correspondenceNote, image } = card
  return { id, slug, nameZh, nameEn, title, arcana, suit, rank, element, astrology: astro, hebrew, path, sephirah, subElement, keywords, correspondenceNote, image }
}

function demoReading({ spreadKey, question, slugs, birthDecan }) {
  const common = validateCommon({ spreadKey, question, birthDecan })
  if (common.error) throw new Error(`手冊示範的牌陣設定錯誤：${common.error}`)
  const cardIds = slugs.map((slug) => {
    const card = cardBySlug.get(slug)
    if (!card) throw new Error(`手冊示範找不到牌：${slug}`)
    return card.id
  })
  return buildThothReading({ mode: 'manual', ...common, cardIds, sky: skyAt(DEMO_AT) })
}

let cached = null

function buildGuide() {
  if (cached) return cached
  const demos = Object.fromEntries(Object.entries(DEMOS).map(([key, demo]) => [key, demoReading(demo)]))
  const cases = Object.fromEntries(Object.entries(CASES).map(([key, item]) => [key, { facet: item.facet, reading: demoReading(item) }]))
  cached = {
    astrology: {
      elements: astrology.ELEMENTS,
      modalities: astrology.MODALITIES,
      planets: astrology.PLANETS,
      signs: astrology.SIGNS,
      decans: astrology.DECANS,
      quadrants: astrology.QUADRANTS,
      aspects: astrology.ASPECTS,
    },
    tree: {
      sephiroth: tree.SEPHIROTH,
      paths: tree.PATHS,
      pillars: tree.PILLARS,
      tiers: tree.TIERS,
      worlds: tree.WORLDS,
    },
    elementRelations: ELEMENT_RELATIONS,
    planetForces: PLANET_FORCES,
    signForces: SIGN_FORCES,
    spreads: spreads.map(({ key, name, cardCount, description }) => ({ key, name, cardCount, description })),
    // 全部 78 張（2026-12-05 使用者要求第 2 章逐張說明）：示範、案例、今日旬牌也都從這裡拿
    cards: cards.map(guideCard),
    correspondenceCards: CORRESPONDENCE_SLUGS.map((slug) => cardBySlug.get(slug).id),
    demos,
    cases,
  }
  return cached
}

module.exports = { buildGuide, DEMOS, CASES, DEMO_AT, CORRESPONDENCE_SLUGS }
