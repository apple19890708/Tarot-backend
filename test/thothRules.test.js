// 托特規則 T1～T8 與抽牌 API（v30 階段 4，計畫書 3-7、3-8、3-15）：邊界測試
const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')

const { cardBySlug } = require('../src/data/thoth/cards')
const { spreadByKey } = require('../src/data/thoth/spreads')
const { signAt } = require('../src/data/thoth/astrology')
const { RULES } = require('../src/data/thoth/ruleConfig')
const { decanContext, computeSky, skyAt } = require('../src/lib/astro/sky')
const { analyzeDignity, dignityState } = require('../src/services/thoth/rules/dignity')
const { analyzeElements } = require('../src/services/thoth/rules/elements')
const { analyzeAstrology } = require('../src/services/thoth/rules/astrology')
const { analyzeAspects } = require('../src/services/thoth/rules/aspects')
const { analyzeTree } = require('../src/services/thoth/rules/tree')
const { analyzeCourts } = require('../src/services/thoth/rules/courts')
const { analyzeSky } = require('../src/services/thoth/rules/sky')
const { analyzeBirth } = require('../src/services/thoth/rules/birth')
const { analyzeSpreadRules } = require('../src/services/thoth/rules/spreadRules')
const { resolveQuestion } = require('../src/services/thoth/engine')
const { validateBirth, validateCommon, buildThothReading, drawCardIds } = require('../src/services/thoth/reading')
const { signToken } = require('../src/lib/jwt')
const { createAuthMiddleware } = require('../src/middleware/auth')
const { createThothRouter } = require('../src/routes/thoth')
const User = require('../src/models/User')

const SECRET = 'test-secret-do-not-use-in-production'

// 依 slug 組出牌陣的 items
function itemsOf(spreadKey, slugs) {
  const spread = spreadByKey.get(spreadKey)
  assert.equal(slugs.length, spread.cardCount, `${spreadKey} 要 ${spread.cardCount} 張`)
  return slugs.map((slug, index) => {
    const card = cardBySlug.get(slug)
    assert.ok(card, slug)
    return { index, card, position: spread.positions[index] }
  })
}

// 自己指定七顆星黃經的星空（形狀同 computeSky），測 T7 不受真實日期影響
function fakeSky(longitudes, { retrograde = [], stationary = [], moonPhase = 'full' } = {}) {
  const bodies = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'].map((key) => {
    const longitude = longitudes[key]
    return {
      key,
      longitude,
      sign: signAt(longitude).key,
      degree: longitude % 30,
      decan: Math.floor(longitude / 10),
      decanCard: decanContext(Math.floor(longitude / 10)).decanCard,
      speed: null,
      retrograde: retrograde.includes(key),
      stationary: stationary.includes(key),
    }
  })
  return {
    at: '2026-01-01T00:00:00.000Z',
    taipeiDate: '2026-01-01',
    bodies,
    sun: decanContext(Math.floor(longitudes.sun / 10)),
    moonPhase: { key: moonPhase, zh: '', angle: 180 },
    retrograde,
    stationary,
  }
}
// 預設把七顆星放在不會碰到測試牌的地方（雙子、處女、射手、水瓶之間）
const QUIET = { sun: 65, moon: 155, mercury: 66, venus: 156, mars: 245, jupiter: 305, saturn: 306 }

// ---- T1 元素尊貴 ----

test('T1 尊貴狀態：互助＝發揮得好、相剋＝受阻、一好一壞＝拉扯、鄰居彼此相剋＝調停；中性不算；行星牌中性', () => {
  assert.equal(dignityState('fire', ['air', 'fire']), 'well')
  assert.equal(dignityState('water', ['earth', 'water']), 'well')
  assert.equal(dignityState('fire', ['water', 'water']), 'blocked')
  assert.equal(dignityState('fire', ['air', 'water']), 'mixed')
  // 風、土彼此相剋，火和風互助、和土中性：火在中間調停
  assert.equal(dignityState('fire', ['air', 'earth']), 'mediator')
  // 中性的鄰居不加強也不削弱：相剋＋中性仍是受阻、互助＋中性仍是發揮得好
  assert.equal(dignityState('fire', ['water', 'earth']), 'blocked')
  assert.equal(dignityState('fire', ['fire', 'earth']), 'well')
  assert.equal(dignityState('fire', ['earth', 'earth']), 'neutral')
  // 行星大牌（元素 null）一律中性（D4）；行星牌當鄰居也是中性
  assert.equal(dignityState(null, ['water', 'water']), 'neutral')
  assert.equal(dignityState('fire', [null, null]), 'neutral')
})

test('T1 牌陣：三張只判中間；單張和今日旬牌比；凱爾特十字只判有兩個以上鄰居的位置', () => {
  const three = analyzeDignity({ items: itemsOf('dignity-3', ['cups-02', 'emperor', 'cups-03']), spread: spreadByKey.get('dignity-3') })
  assert.deepEqual(three.cards.map((c) => c.state), [null, 'blocked', null])
  assert.deepEqual(three.blocked, [1])
  assert.deepEqual(three.pairs.map((p) => p.relation), ['contrary', 'contrary'])

  const single = analyzeDignity({
    items: itemsOf('single', ['emperor']),
    spread: spreadByKey.get('single'),
    companion: cardBySlug.get('cups-02'),
  })
  assert.equal(single.cards[0].state, 'blocked')
  assert.deepEqual(single.cards[0].neighbors, [{ companion: true, relation: 'contrary' }])
  assert.equal(single.companion.slug, 'cups-02')

  const slugs = ['wands-02', 'cups-02', 'swords-02', 'disks-02', 'wands-03', 'cups-03', 'swords-03', 'disks-03', 'wands-04', 'cups-04']
  const celtic = analyzeDignity({ items: itemsOf('celtic-cross', slugs), spread: spreadByKey.get('celtic-cross') })
  assert.deepEqual(celtic.cards.filter((c) => c.judged).map((c) => c.index), [0, 2, 4, 9])
  assert.equal(celtic.pairs.length, 7)
})

// ---- T2 元素分布 ----

test('T2 元素：三張同元素才算過多；牌數不到 10 張不說缺少；四元素十字的得位與相剋', () => {
  const spread3 = spreadByKey.get('dignity-3')
  assert.deepEqual(analyzeElements({ items: itemsOf('dignity-3', ['emperor', 'wands-02', 'lust']), spread: spread3 }).dominant, ['fire'])
  const two = analyzeElements({ items: itemsOf('dignity-3', ['emperor', 'wands-02', 'tower']), spread: spread3 })
  assert.deepEqual(two.dominant, [])
  assert.equal(two.planets, 1)
  assert.deepEqual(two.missing, [], '三張牌不說缺少')

  const ten = ['wands-02', 'wands-03', 'wands-04', 'wands-05', 'cups-02', 'cups-03', 'swords-02', 'swords-03', 'tower', 'sun']
  const celtic = analyzeElements({ items: itemsOf('celtic-cross', ten), spread: spreadByKey.get('celtic-cross') })
  assert.deepEqual(celtic.missing, ['earth'])
  assert.deepEqual(celtic.dominant, [], '火 4 張不到 10 張的一半')
  assert.equal(RULES.elements.missingMinCards, 10)

  // 位置：核心、風、火、土、水
  const five = analyzeElements({ items: itemsOf('elements-5', ['tower', 'swords-02', 'cups-02', 'disks-02', 'fool']), spread: spreadByKey.get('elements-5') })
  assert.deepEqual(five.inPlace, [1, 3])
  assert.deepEqual(five.against, [2])
  assert.equal(five.placements.find((p) => p.index === 4).relation, 'neutral', '愚者（風）在水的位置是中性')
})

// ---- T3 行星與星座 ----

test('T3 行星：行星大牌＋同行星的數字牌 2 張就算；只有數字牌要 3 張；凱爾特十字門檻放大', () => {
  // 聖杯五＝火星在天蠍座第一旬
  assert.deepEqual(analyzeAstrology({ items: itemsOf('dignity-3', ['tower', 'cups-05', 'swords-02']) }).planets, [
    { planet: 'mars', indexes: [0, 1], majorIndexes: [0] },
  ])
  // 權杖二（火星在牡羊）＋聖杯五（火星在天蠍）：只有數字牌，兩張不算
  assert.deepEqual(analyzeAstrology({ items: itemsOf('dignity-3', ['wands-02', 'cups-05', 'swords-02']) }).planets, [])

  const celticTwo = ['tower', 'cups-05', 'swords-02', 'disks-02', 'wands-03', 'cups-03', 'swords-03', 'disks-04', 'wands-04', 'cups-04']
  const result = analyzeAstrology({ items: itemsOf('celtic-cross', celticTwo) })
  assert.equal(result.planets.find((p) => p.planet === 'mars'), undefined, '十張牌要 3 張同行星')
})

test('T3 守護與同星座：只有行星大牌守護星座大牌才算；同星座三張牌陣 2 張、十張 3 張', () => {
  assert.deepEqual(analyzeAstrology({ items: itemsOf('dignity-3', ['tower', 'emperor', 'cups-02']) }).rulerships, [
    { planet: 'mars', planetIndex: 0, sign: 'aries', signIndex: 1 },
  ])
  // 權杖二的星座是牡羊（火星守護），但它是數字牌：不算守護
  assert.deepEqual(analyzeAstrology({ items: itemsOf('dignity-3', ['tower', 'wands-02', 'cups-02']) }).rulerships, [])

  assert.deepEqual(analyzeAstrology({ items: itemsOf('dignity-3', ['emperor', 'wands-02', 'cups-02']) }).signs, [{ sign: 'aries', indexes: [0, 1] }])
  const two = ['emperor', 'wands-02', 'cups-02', 'swords-02', 'disks-02', 'cups-08', 'swords-08', 'disks-08', 'wands-08', 'cups-09']
  assert.deepEqual(analyzeAstrology({ items: itemsOf('celtic-cross', two) }).signs, [], '十張牌只有 2 張牡羊不算')
  const three = ['emperor', 'wands-02', 'wands-03', 'swords-02', 'disks-02', 'cups-08', 'swords-08', 'disks-08', 'wands-08', 'cups-09']
  assert.deepEqual(analyzeAstrology({ items: itemsOf('celtic-cross', three) }).signs, [{ sign: 'aries', indexes: [0, 1, 2] }])
})

// ---- T4 星座相位與階段 ----

test('T4 相位：三張開創星座 → 起頭階段；四分、對分佔多數 → 緊張；不到兩張有星座的牌不判斷', () => {
  const result = analyzeAspects({ items: itemsOf('dignity-3', ['emperor', 'chariot', 'adjustment']) })
  assert.equal(result.stage, 'cardinal')
  assert.deepEqual(result.tones, { merge: 0, support: 0, tension: 3 })
  assert.equal(result.lean, 'tension')

  // 牡羊、獅子、射手：三分 ×3
  assert.equal(analyzeAspects({ items: itemsOf('dignity-3', ['emperor', 'lust', 'art']) }).lean, 'support')
  // 牡羊、雙子只有一組六合（高塔沒有星座）：不到 toneMin
  assert.equal(analyzeAspects({ items: itemsOf('dignity-3', ['emperor', 'lovers', 'tower']) }).lean, null)

  assert.equal(analyzeAspects({ items: itemsOf('dignity-3', ['emperor', 'tower', 'fool']) }), null)

  // 牡羊、獅子、巨蟹、天秤：支持 2、緊張 3，緊張只佔六成，不到 toneShare（0.75）不說哪一邊多
  const close = analyzeAspects({ items: itemsOf('elements-5', ['tower', 'emperor', 'lust', 'chariot', 'adjustment']) })
  assert.deepEqual([close.tones.support, close.tones.tension], [2, 3])
  assert.equal(close.lean, null)
})

// ---- T5 生命之樹 ----

test('T5 生命之樹：路徑兩端都有小牌＝連通；大牌路徑首尾相接＝連成一條線；三張同一柱才算集中', () => {
  // 高塔是第 27 路徑（Netzach 7 — Hod 8）
  const connected = analyzeTree({ items: itemsOf('dignity-3', ['wands-07', 'tower', 'cups-08']) })
  assert.deepEqual(connected.connected, [1])
  assert.deepEqual(connected.paths[0].litEnds, [7, 8])

  const half = analyzeTree({ items: itemsOf('dignity-3', ['wands-07', 'tower', 'cups-02']) })
  assert.deepEqual(half.connected, [])

  // 高塔（7—8）＋太陽（8—9）共用 Hod
  const chain = analyzeTree({ items: itemsOf('dignity-3', ['tower', 'sun', 'cups-02']) })
  assert.deepEqual(chain.chains, [{ indexes: [0, 1], sephiroth: [7, 8, 9] }])
  assert.deepEqual(analyzeTree({ items: itemsOf('dignity-3', ['tower', 'magus', 'cups-02']) }).chains, [], '高塔和魔法師不相接')

  const pillar = analyzeTree({ items: itemsOf('dignity-3', ['wands-02', 'cups-04', 'swords-07']) })
  assert.equal(pillar.dominantPillar, 'mercy')
  assert.equal(pillar.dominantTier, null)
  assert.equal(analyzeTree({ items: itemsOf('dignity-3', ['wands-02', 'cups-04', 'tower']) }).dominantPillar, null, '兩張不算集中')
  assert.equal(pillar.dominantWorld, null)
  // 五張小牌：慈悲柱 3、嚴厲柱 2，沒有超過六成
  assert.equal(analyzeTree({ items: itemsOf('elements-5', ['wands-02', 'cups-04', 'swords-07', 'disks-03', 'wands-05']) }).dominantPillar, null)
  assert.equal(analyzeTree({ items: itemsOf('elements-5', ['wands-02', 'cups-04', 'swords-07', 'disks-07', 'wands-05']) }).dominantPillar, 'mercy')
  assert.equal(analyzeTree({ items: itemsOf('dignity-3', ['wands-02', 'wands-05', 'wands-09']) }).dominantWorld, 'wands')
})

test('T5 走向與中柱：上半部要超過八成、下半部超過六成，都至少 3 張；兩側柱各 2 張以上、平衡柱幾乎沒有＝中柱空著', () => {
  const tree = (key, slugs) => analyzeTree({ items: itemsOf(key, slugs) })
  // 上半部（質點 1～6）
  assert.equal(tree('dignity-3', ['wands-02', 'cups-04', 'swords-05']).leaning, 'upper')
  assert.equal(tree('elements-5', ['wands-02', 'cups-04', 'swords-05', 'disks-06', 'wands-ace']).leaning, 'upper')
  assert.equal(tree('elements-5', ['wands-02', 'cups-04', 'swords-05', 'disks-06', 'wands-07']).leaning, null, '4／5 剛好八成，不算超過')
  assert.equal(tree('dignity-3', ['wands-02', 'cups-04', 'tower']).leaning, null, '只有兩張小牌')
  // 下半部（質點 7～10）
  assert.equal(tree('dignity-3', ['wands-07', 'cups-08', 'swords-09']).leaning, 'lower')
  assert.equal(tree('elements-5', ['wands-07', 'cups-08', 'swords-09', 'disks-10', 'wands-02']).leaning, 'lower')
  assert.equal(tree('elements-5', ['wands-07', 'cups-08', 'swords-09', 'disks-02', 'wands-03']).leaning, null, '3／5 剛好六成，不算超過')
  // 中柱：慈悲柱 2、4、7，嚴厲柱 3、5、8，平衡柱 1、6、9、10
  assert.equal(tree('elements-5', ['wands-02', 'cups-04', 'swords-03', 'disks-05', 'wands-07']).emptyCenter, true)
  assert.equal(tree('elements-5', ['wands-02', 'cups-04', 'swords-03', 'disks-05', 'wands-06']).emptyCenter, false, '五張小牌時平衡柱一張就不算')
  assert.equal(tree('elements-5', ['wands-02', 'cups-04', 'swords-03', 'disks-06', 'tower']).emptyCenter, false, '嚴厲柱只有一張')
  // 十張小牌：平衡柱 1 張（不超過 15%）仍算空著
  const ten = ['wands-02', 'cups-04', 'swords-07', 'disks-02', 'wands-04', 'cups-03', 'swords-05', 'disks-08', 'wands-03', 'cups-09']
  assert.equal(tree('celtic-cross', ten).emptyCenter, true)
})

// ---- T6 宮廷牌 ----

test('T6 宮廷牌：本命旬落在範圍裡＝可能是你自己；交界日的相鄰旬也算；公主只算象限；沒有宮廷牌回 null', () => {
  const items = itemsOf('dignity-3', ['wands-knight', 'disks-princess', 'cups-02'])
  // 權杖騎士 230°～260°（射手）；第 24 旬 240°～250°
  const you = analyzeCourts({ items, birth: { decan: 24, alt: null } })
  assert.deepEqual(you.youIndexes, [0])
  assert.equal(you.courts[0].sign, 'sagittarius')
  assert.equal(you.courts[1].birthMatch, null)

  const alt = analyzeCourts({ items, birth: { decan: 22, alt: 23 } })
  assert.equal(alt.courts[0].birthMatch, 'span')
  assert.equal(alt.courts[0].viaAlt, true)
  assert.equal(analyzeCourts({ items, birth: { decan: 22, alt: null } }).courts[0].birthMatch, null)

  const quadrant = analyzeCourts({ items, birth: { decan: 3, alt: null } })
  assert.equal(quadrant.courts[1].birthMatch, 'quadrant', '圓盤公主管 0°～90°')
  assert.deepEqual(quadrant.youIndexes, [], '象限不算「可能是你自己」')

  assert.equal(analyzeCourts({ items, birth: null }).courts[0].birthMatch, null)
  assert.equal(analyzeCourts({ items: itemsOf('dignity-3', ['tower', 'cups-02', 'fool']) }), null)
})

// ---- T7 今日星空 ----

test('T7 星空：行星大牌、今日旬牌、旬主星逆行排第一；星座、守護、宮廷、象限只在黃道輪', () => {
  // 火星在牡羊 15° 逆行，太陽在天蠍 35°+180°＝215°（第 21 旬：聖杯五，主星火星）
  const sky = fakeSky({ ...QUIET, mars: 15, sun: 215 }, { retrograde: ['mars'] })
  const result = analyzeSky({ items: itemsOf('dignity-3', ['tower', 'emperor', 'cups-05']), sky })
  const by = (type) => result.links.filter((l) => l.type === type)
  assert.deepEqual(by('planet'), [
    { type: 'planet', priority: 1, index: 0, body: 'mars', sign: 'aries', decan: 1, retrograde: true, stationary: false, moonPhase: null },
  ])
  assert.deepEqual(by('sign'), [{ type: 'sign', priority: 2, index: 1, sign: 'aries', bodies: ['mars'] }])
  assert.deepEqual(by('todayDecan'), [{ type: 'todayDecan', priority: 1, index: 2, decan: 21 }])
  assert.deepEqual(
    by('retrograde').map((l) => [l.index, l.via, l.priority]),
    [
      [1, 'ruler', 2],
      [2, 'decan', 1],
      [2, 'ruler', 2],
    ],
  )
  assert.deepEqual(result.primary.map((l) => [l.type, l.index]), [['planet', 0], ['todayDecan', 2], ['retrograde', 2]])
  assert.equal(result.primaryOmitted, 0)
  assert.equal(result.todayDecanCard, 'cups-05')
})

test('T7 星空：月亮帶月相；宮廷牌與象限；寫進結論的最多 primaryMax 項', () => {
  const sky = fakeSky({ ...QUIET, sun: 215, moon: 100 }, { moonPhase: 'first-quarter' })
  // 太陽 215°：聖杯王子（天蠍，200°～230°）、象限 180°～270° 是聖杯
  const result = analyzeSky({ items: itemsOf('dignity-3', ['priestess', 'cups-prince', 'cups-princess']), sky })
  assert.equal(result.links.find((l) => l.type === 'planet').moonPhase, 'first-quarter')
  assert.equal(result.links.find((l) => l.type === 'planet').sign, 'cancer')
  assert.deepEqual(result.links.find((l) => l.type === 'court'), { type: 'court', priority: 2, index: 1 })
  assert.deepEqual(result.links.find((l) => l.type === 'quadrant'), { type: 'quadrant', priority: 3, index: 2 })

  const many = analyzeSky({
    items: itemsOf('elements-5', ['sun', 'moon', 'tower', 'magus', 'priestess']).map((item, index) => ({ ...item, index })),
    sky: fakeSky(QUIET),
  })
  // 月亮（星座牌：雙魚）不是行星牌；太陽、高塔、魔法師、女祭司是
  assert.equal(many.links.filter((l) => l.type === 'planet').length, 4)
  assert.equal(many.primary.length, RULES.sky.primaryMax)
  assert.equal(many.primaryOmitted, 4 - RULES.sky.primaryMax)
})

test('T7 星空：用真實星空，2026-03-01 木星逆行中、04-01 已恢復順行（停滯 3/11，見 thothSky 測試）', () => {
  const items = itemsOf('single', ['fortune'])
  const before = analyzeSky({ items, sky: computeSky(new Date('2026-03-01T04:00:00Z')) })
  assert.equal(before.primary[0].retrograde, true)
  const after = analyzeSky({ items, sky: computeSky(new Date('2026-04-01T04:00:00Z')) })
  assert.equal(after.primary[0].retrograde, false)
})

// ---- T8 本命旬 ----

test('T8 本命旬：旬牌、星座大牌、宮廷牌、象限（最低）；交界日兩旬都比、重複的只留主旬', () => {
  // 第 0 旬：牡羊第一旬（權杖二）、牡羊（皇帝）、權杖女王（350°～20°）、象限 0°～90°（圓盤）
  const items = itemsOf('elements-5', ['wands-02', 'emperor', 'wands-queen', 'disks-ace', 'cups-10'])
  const main = analyzeBirth({ items, birth: { decan: 0, alt: null } })
  assert.deepEqual(main.matches.map((m) => [m.kind, m.index, m.priority, m.viaAlt]), [
    ['decan', 0, 1, false],
    ['sign', 1, 1, false],
    ['court', 2, 1, false],
    ['quadrant', 3, 3, false],
  ])
  // 交界日：第 35 旬（雙魚第三旬：聖杯十）；權杖女王兩旬都包含，只留主旬那筆
  const cusp = analyzeBirth({ items, birth: { decan: 0, alt: 35 } })
  assert.deepEqual(cusp.matches.filter((m) => m.viaAlt).map((m) => [m.kind, m.index]), [['decan', 4]])
  assert.equal(cusp.matches.filter((m) => m.kind === 'court').length, 1)
  assert.equal(cusp.alt.decanCard, 'cups-10')
  assert.equal(analyzeBirth({ items, birth: null }), null)
})

// ---- T9 牌陣專屬 ----

const TREE_ORDER = ['kether', 'chokmah', 'binah', 'chesed', 'geburah', 'tiphareth', 'netzach', 'hod', 'yesod', 'malkuth']

test('T9 生命之樹：小牌的質點＝位置是回到本位；行星大牌落在自己天體的質點也算；大牌路徑一端接在位置上是路過', () => {
  const spread = spreadByKey.get('tree-of-life')
  // 位置：Kether 愚者（第 11 路徑 1—2：路過）、Chokmah 權杖二（本位）、Binah 宇宙（土星＝Binah：本位；第 32 路徑 9—10，不路過）、
  // Chesed 聖杯三（不是本位）、Geburah 高塔（火星＝Geburah：本位；第 27 路徑 7—8，不路過）、
  // Yesod 太陽（第 30 路徑 8—9：從終點那一端路過；太陽不是 Yesod 的天體）、其餘不相干
  const slugs = ['fool', 'wands-02', 'universe', 'cups-03', 'tower', 'swords-09', 'disks-05', 'cups-02', 'sun', 'disks-10']
  const items = itemsOf('tree-of-life', slugs)
  assert.deepEqual(spread.positions.map((p) => p.key), TREE_ORDER)
  const result = analyzeSpreadRules({ items, spread, dignity: null })
  assert.equal(result.kind, 'tree-of-life')
  assert.deepEqual(result.home, [
    { index: 1, sephirah: 2, via: 'sephirah' },
    { index: 2, sephirah: 3, via: 'planet' },
    { index: 4, sephirah: 5, via: 'planet' },
    { index: 9, sephirah: 10, via: 'sephirah' },
  ])
  assert.deepEqual(result.passing, [
    { index: 0, sephirah: 1, path: 11, otherEnd: 2 },
    { index: 8, sephirah: 9, path: 30, otherEnd: 8 },
  ])
})

test('T9 黃道十二宮：牌的星座＝宮的自然星座是入廟；行星大牌守護宮的星座；牌的星座在對面那一宮是對宮', () => {
  const spread = spreadByKey.get('zodiac-12')
  // 第 1 宮（牡羊）皇帝：入廟；第 2 宮（金牛）高塔：火星不守護金牛；第 7 宮（天秤）權杖二（牡羊）：對宮；
  // 第 8 宮（天蠍）高塔不能重複，用宇宙：土星不守護天蠍；第 10 宮（摩羯）宇宙已用，換第 11 宮（水瓶）宇宙：土星守護水瓶
  const slugs = ['emperor', 'tower', 'cups-02', 'swords-03', 'cups-04', 'swords-05', 'wands-02', 'magus', 'swords-06', 'disks-06', 'universe', 'disks-07']
  const result = analyzeSpreadRules({ items: itemsOf('zodiac-12', slugs), spread, dignity: null })
  assert.deepEqual(result.home, [{ index: 0, house: 1, sign: 'aries' }])
  assert.deepEqual(result.ruler, [{ index: 10, house: 11, planet: 'saturn', sign: 'aquarius' }])
  assert.deepEqual(result.opposite.map((o) => [o.index, o.house, o.sign]), [[6, 7, 'aries']])
  // 行星牌、王牌沒有星座，不會入廟也不會在對宮
  assert.ok(!result.home.some((h) => h.index === 1 || h.index === 7))
})

test('T9 凱爾特十字：7 組關係各附元素尊貴；其他牌陣沒有 T9', () => {
  const spread = spreadByKey.get('celtic-cross')
  const slugs = ['wands-02', 'cups-02', 'swords-02', 'disks-02', 'wands-03', 'cups-03', 'swords-03', 'disks-03', 'wands-04', 'cups-04']
  const items = itemsOf('celtic-cross', slugs)
  const dignity = analyzeDignity({ items, spread })
  const result = analyzeSpreadRules({ items, spread, dignity })
  assert.equal(result.pairs.length, 7)
  assert.deepEqual(result.pairs[0], { from: 0, to: 1, kind: 'crossing', relation: 'contrary' })
  assert.equal(analyzeSpreadRules({ items: itemsOf('dignity-3', ['emperor', 'tower', 'fool']), spread: spreadByKey.get('dignity-3'), dignity }), null)
})

test('文字：生命之樹、黃道十二宮的尊貴段落只逐張寫主牌、受阻、調停，其餘只列張數', () => {
  const sky = fakeSky(QUIET)
  const spread = spreadByKey.get('zodiac-12')
  const cardIds = ['emperor', 'tower', 'cups-02', 'swords-03', 'cups-04', 'swords-05', 'wands-02', 'magus', 'swords-06', 'disks-06', 'universe', 'disks-07'].map((s) => cardBySlug.get(s).id)
  const out = buildThothReading({ mode: 'manual', spread, question: '', domain: null, birth: null, cardIds, sky })
  const section = out.text.sections.find((s) => s.key === 'dignity')
  const judged = out.analysis.dignity.cards.filter((c) => c.judged)
  assert.equal(judged.length, 12)
  const expected = judged.filter((c) => c.index === 0 || c.state === 'blocked' || c.state === 'mediator').length
  assert.equal(section.lines.length, expected + 1)
  assert.match(section.lines.at(-1), /^其餘：/)
  assert.ok(out.text.sections.some((s) => s.key === 'spread' && s.title === '牌陣：黃道十二宮'))
})

// ---- 問題類型 ----

test('問題類型：有選用選的、沒選看關鍵詞；工作與學業看事業牌義，決策與沒判斷出來看核心', () => {
  assert.equal(resolveQuestion({ question: '', domain: 'love' }).aspect, 'love')
  const work = resolveQuestion({ question: '最近工作好累', domain: null })
  assert.deepEqual([work.domain, work.source, work.aspect, work.label], ['work', 'keywords', 'career', '工作'])
  assert.equal(resolveQuestion({ question: '研究所要考哪間', domain: null }).aspect, 'career')
  assert.equal(resolveQuestion({ question: '這個月的開銷', domain: null }).aspect, 'money')
  assert.equal(resolveQuestion({ question: '要不要搬家', domain: null }).domain, 'decision')
  assert.equal(resolveQuestion({ question: '要不要搬家', domain: null }).aspect, 'core')
  const none = resolveQuestion({ question: '', domain: null })
  assert.deepEqual([none.domain, none.source, none.aspect], [null, 'none', 'core'])
  assert.ok(resolveQuestion({ question: '會不會成功', domain: null }).kinds.includes('yesNo'))
})

// ---- 輸入驗證 ----

test('驗證：本命旬 0～35 整數；相鄰旬必須和本命旬相鄰（含 35 與 0 繞回），不能單獨送', () => {
  assert.deepEqual(validateBirth({}), { birth: null })
  assert.deepEqual(validateBirth({ birthDecan: 0 }), { birth: { decan: 0, alt: null } })
  assert.deepEqual(validateBirth({ birthDecan: 0, birthDecanAlt: 35 }), { birth: { decan: 0, alt: 35 } })
  assert.deepEqual(validateBirth({ birthDecan: 35, birthDecanAlt: 0 }), { birth: { decan: 35, alt: 0 } })
  assert.deepEqual(validateBirth({ birthDecan: 10, birthDecanAlt: 11 }), { birth: { decan: 10, alt: 11 } })
  for (const bad of [
    { birthDecan: 36 },
    { birthDecan: -1 },
    { birthDecan: 1.5 },
    { birthDecan: '3' },
    { birthDecanAlt: 3 },
    { birthDecan: 10, birthDecanAlt: 12 },
    { birthDecan: 10, birthDecanAlt: 10 },
    { birthDecan: 0, birthDecanAlt: 34 },
    { birthDecan: 10, birthDecanAlt: '11' },
  ]) {
    assert.ok(validateBirth(bad).error, JSON.stringify(bad))
  }
})

test('驗證：牌陣要開放、問題類型不開放股市、問題長度沿用 validateQuestion', () => {
  assert.equal(validateCommon({ spreadKey: 'nope' }).error, '找不到指定牌陣。')
  assert.equal(validateCommon({ spreadKey: 'single', domain: 'stock' }).error, '問題類型不正確。')
  assert.equal(validateCommon({ spreadKey: 'single', domain: 'love' }).domain, 'love')
  assert.equal(validateCommon({ spreadKey: 'single', domain: '' }).domain, null)
  assert.ok(validateCommon({ spreadKey: 'single', question: 'x'.repeat(501) }).error)
  assert.ok(validateCommon({ spreadKey: 'single', birthDecan: 40 }).error)
})

// ---- 文字 ----

test('文字：隨機抽 600 次（六種牌陣），每段都有內容；不寫正逆位與偉特名稱；受阻的牌都有提到', () => {
  let seed = 7
  const rng = (max) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed % max
  }
  const RWS = ['正位', '逆位', '「正義」', '「節制」', '「審判」', '「世界」', '侍者', '國王', '錢幣', '命運之輪', '死神']
  const skies = ['2026-01-15', '2026-04-20', '2026-07-27', '2026-10-05'].map((d) => computeSky(new Date(`${d}T04:00:00Z`)))
  for (let n = 0; n < 600; n += 1) {
    const spread = spreadByKey.get(['single', 'dignity-3', 'elements-5', 'celtic-cross', 'tree-of-life', 'zodiac-12'][n % 6])
    const out = buildThothReading({
      mode: 'draw',
      spread,
      question: '',
      domain: null,
      birth: n % 3 ? { decan: n % 36, alt: null } : null,
      cardIds: drawCardIds(spread.cardCount, rng),
      sky: skies[n % skies.length],
    })
    const all = [out.overview, out.guidance, ...out.text.sections.flatMap((s) => [s.title, ...s.lines])].join('\n')
    for (const word of RWS) assert.ok(!all.includes(word), `出現「${word}」：${all}`)
    for (const s of out.text.sections) assert.ok(s.lines.length > 0 && s.lines.every((line) => line.length > 0), s.key)
    for (const index of out.analysis.dignity.blocked) {
      assert.ok(all.includes(`「${out.cards[index].card.nameZh}」`), '受阻的牌要提到')
    }
    assert.ok(!all.includes('undefined') && !all.includes('null'), all)
  }
})

// ---- API ----

async function withServer(app, run) {
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance))
  })
  try {
    await run(`http://127.0.0.1:${server.address().port}`)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
}

const NOW = new Date('2026-12-04T04:03:00Z')

function buildApp(usersById, options = {}) {
  const { requireAuth } = createAuthMiddleware({ findUserById: async (id) => usersById[id] ?? null, secret: SECRET })
  const app = express()
  app.use(express.json())
  app.use('/api/thoth', createThothRouter({ requireAuth, rng: () => 0, now: () => NOW, ...options }))
  return app
}

const post = (base, path, user, body) =>
  fetch(`${base}/api/thoth${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${signToken(user, { secret: SECRET })}` } : {}) },
    body: JSON.stringify(body),
  })

test('API：draw／manual 要登入；回應形狀（3-15）；今日星空用注入的時間；不帶牌義全文', async () => {
  const member = new User({ email: 'm@example.com', passwordHash: 'x', role: 'member' })
  const app = buildApp({ [String(member._id)]: member })
  await withServer(app, async (base) => {
    assert.equal((await post(base, '/readings/draw', null, { spreadKey: 'single' })).status, 401)
    assert.equal((await post(base, '/readings/manual', null, { spreadKey: 'single', cards: [0] })).status, 401)

    const res = await post(base, '/readings/draw', member, { spreadKey: 'single', question: '感情會順利嗎', birthDecan: 24, birthDecanAlt: 25 })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.deepEqual(Object.keys(body).sort(), [
      'analysis', 'aspect', 'at', 'birth', 'cards', 'companion', 'deck', 'domain', 'guidance', 'mode', 'overview', 'question', 'sky', 'spread', 'text',
    ])
    assert.equal(body.deck, 'thoth')
    assert.equal(body.mode, 'draw')
    assert.equal(body.domain, 'love')
    assert.equal(body.aspect, 'love')
    assert.deepEqual(body.birth, { decan: 24, alt: 25 })
    assert.equal(body.at, '2026-12-04T04:00:00.000Z', '10 分鐘一段')
    assert.deepEqual(body.sky, JSON.parse(JSON.stringify(skyAt(NOW))))
    assert.equal(body.companion.card.slug, body.sky.sun.decanCard)
    assert.equal(body.companion.position.key, 'decan')
    assert.equal(body.cards.length, 1)
    assert.deepEqual(Object.keys(body.cards[0]).sort(), ['card', 'dignity', 'index', 'position'])
    assert.deepEqual(Object.keys(body.cards[0].card).sort(), ['element', 'id', 'image', 'nameEn', 'nameZh', 'slug'])
    const raw = JSON.stringify(body)
    assert.ok(!raw.includes('celticHints') && !raw.includes('"meaning"') && !raw.includes('"blocked":{'), '牌義全文由 /cards 提供')
    assert.ok(Array.isArray(body.text.sections))

    // 同樣的 rng 與時間 → 同樣的結果
    const again = await (await post(base, '/readings/draw', member, { spreadKey: 'single', question: '感情會順利嗎', birthDecan: 24, birthDecanAlt: 25 })).json()
    assert.deepEqual(again, body)

    for (const spreadKey of ['dignity-3', 'elements-5', 'celtic-cross']) {
      const r = await (await post(base, '/readings/draw', member, { spreadKey })).json()
      assert.equal(r.cards.length, spreadByKey.get(spreadKey).cardCount)
      assert.equal(new Set(r.cards.map((c) => c.card.id)).size, r.cards.length)
      assert.equal(r.companion, null)
      assert.equal(r.birth, null)
    }

    const manual = await (await post(base, '/readings/manual', member, { spreadKey: 'dignity-3', cards: [57, 4, 36] })).json()
    assert.equal(manual.mode, 'manual')
    assert.deepEqual(manual.cards.map((c) => c.card.id), [57, 4, 36])
    assert.deepEqual(manual.cards.map((c) => c.dignity), [null, manual.analysis.dignity.cards[1].state, null])
  })
})

test('API：輸入錯誤一律 400（牌號、張數、重複、本命旬、問題類型、牌陣）', async () => {
  const member = new User({ email: 'v@example.com', passwordHash: 'x', role: 'member' })
  const app = buildApp({ [String(member._id)]: member })
  await withServer(app, async (base) => {
    const bad = [
      ['/readings/manual', { spreadKey: 'dignity-3', cards: [1, 2] }],
      ['/readings/manual', { spreadKey: 'dignity-3', cards: [1, 2, 78] }],
      ['/readings/manual', { spreadKey: 'dignity-3', cards: [1, 2, -1] }],
      ['/readings/manual', { spreadKey: 'dignity-3', cards: [1, 2, 2] }],
      ['/readings/manual', { spreadKey: 'dignity-3', cards: [1, 2, '3'] }],
      ['/readings/manual', { spreadKey: 'dignity-3', cards: 'x' }],
      ['/readings/manual', { spreadKey: 'dignity-3' }],
      ['/readings/draw', { spreadKey: 'zodiac-13' }],
      ['/readings/draw', {}],
      ['/readings/draw', { spreadKey: 'single', domain: 'stock' }],
      ['/readings/draw', { spreadKey: 'single', birthDecan: 36 }],
      ['/readings/draw', { spreadKey: 'single', birthDecanAlt: 3 }],
      ['/readings/draw', { spreadKey: 'single', birthDecan: 3, birthDecanAlt: 5 }],
      ['/readings/draw', { spreadKey: 'single', question: 'x'.repeat(501) }],
      // 型別錯誤（api-reviewer 建議補在 API 層）
      ['/readings/draw', { spreadKey: ['single'] }],
      ['/readings/draw', { spreadKey: 'single', domain: ['love'] }],
      ['/readings/draw', { spreadKey: 'single', domain: 'toString' }],
      ['/readings/draw', { spreadKey: '__proto__' }],
      ['/readings/draw', { spreadKey: 'single', birthDecan: '3' }],
      ['/readings/draw', { spreadKey: 'single', birthDecan: 3, birthDecanAlt: '' }],
      ['/readings/manual', { spreadKey: 'single', cards: [null] }],
      ['/readings/manual', { spreadKey: 'single', cards: [1e20] }],
    ]
    for (const [path, body] of bad) {
      const res = await post(base, path, member, body)
      assert.equal(res.status, 400, `${path} ${JSON.stringify(body)}`)
      assert.ok((await res.json()).message)
    }
  })
})
