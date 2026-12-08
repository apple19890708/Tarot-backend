// 托特塔羅（v30 階段 1）：資料完整性（3-2）、/api/thoth 權限（D2）與回應形狀
const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const http = require('node:http')
const zlib = require('node:zlib')

const { cards, cardById, cardBySlug, signOfCard } = require('../src/data/thoth/cards')
const astro = require('../src/data/thoth/astrology')
const tree = require('../src/data/thoth/treeOfLife')
const { spreads, spreadByKey } = require('../src/data/thoth/spreads')
const { signToken } = require('../src/lib/jwt')
const { createAuthMiddleware } = require('../src/middleware/auth')
const { createThothRouter } = require('../src/routes/thoth')
const User = require('../src/models/User')

const SECRET = 'test-secret-do-not-use-in-production'
const ASPECTS = ['core', 'love', 'career', 'money', 'social', 'spirit']
const CELTIC = ['present', 'challenge', 'foundation', 'past', 'conscious', 'near-future', 'self', 'environment', 'hopes-fears', 'outcome']

// 把 [from, to) 的區間（可能跨 0°）切成以度為單位的格子，檢查一圈剛好每度覆蓋一次
function coverage(ranges) {
  const hits = new Array(360).fill(0)
  for (const { from, to } of ranges) {
    const span = (((to - from) % 360) + 360) % 360 || 360
    for (let d = 0; d < span; d++) hits[(from + d) % 360]++
  }
  return hits
}

// ---- 資料完整性 ----

test('牌：78 張、id 0～77 連續、slug 唯一、大牌 22 張、四個花色各 14 張', () => {
  assert.equal(cards.length, 78)
  cards.forEach((card, index) => assert.equal(card.id, index))
  assert.equal(new Set(cards.map((c) => c.slug)).size, 78)
  assert.equal(new Set(cards.map((c) => c.nameZh)).size, 78)
  assert.equal(cards.filter((c) => c.arcana === 'major').length, 22)
  for (const suit of ['wands', 'cups', 'swords', 'disks']) {
    const group = cards.filter((c) => c.suit === suit)
    assert.equal(group.length, 14, suit)
    assert.deepEqual(
      group.map((c) => c.rank),
      ['ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'princess', 'prince', 'queen', 'knight'],
    )
  }
  assert.equal(cardById.get(11).slug, 'lust')
  assert.equal(cardById.get(8).slug, 'adjustment')
  assert.equal(cardBySlug.get('wands-09').title.zh, '力量')
  assert.equal(cardBySlug.get('disks-prince').nameZh, '圓盤王子')
})

test('名稱：用托特名稱；D13 撞名的三張改名；數字牌標題不重複', () => {
  const names = cards.filter((c) => c.arcana === 'major').map((c) => c.nameZh)
  for (const rws of ['魔術師', '正義', '節制', '審判', '世界', '命運之輪', '死神']) {
    assert.ok(!names.includes(rws), `大牌不該用偉特名稱 ${rws}`)
  }
  assert.equal(cardBySlug.get('cups-06').title.zh, '愉悅')
  assert.equal(cardBySlug.get('swords-05').title.zh, '挫敗')
  assert.equal(cardBySlug.get('disks-04').title.zh, '權力')
  const titles = cards.filter((c) => c.title).map((c) => c.title.zh)
  assert.equal(new Set(titles).size, 36)
  assert.ok(cards.filter((c) => c.suit).every((c) => !/錢幣|侍者|國王/.test(c.nameZh)))
  assert.equal(cardBySlug.get('disks-knight').rwsName, '錢幣國王')
})

test('大牌：22 張剛好佔滿路徑 11～32，各用一次；托特的皇帝、星星路徑', () => {
  const majors = cards.filter((c) => c.arcana === 'major')
  assert.deepEqual(majors.map((c) => c.path).sort((a, b) => a - b), Array.from({ length: 22 }, (_, i) => i + 11))
  assert.equal(cardBySlug.get('emperor').path, 28)
  assert.equal(cardBySlug.get('emperor').hebrew.name, 'Tzaddi')
  assert.equal(cardBySlug.get('star').path, 15)
  assert.equal(cardBySlug.get('star').hebrew.name, 'He')
  assert.equal(cardBySlug.get('adjustment').hebrew.name, 'Lamed')
  assert.equal(cardBySlug.get('lust').hebrew.name, 'Teth')
  for (const card of majors) {
    assert.ok(card.hebrew && card.hebrew.letter && card.hebrew.meaning, card.slug)
    const p = tree.pathByNumber[card.path]
    assert.equal(p.cardSlug, card.slug)
  }
  // 占星：3 張元素、7 張行星、12 張星座，七顆行星與 12 星座各用一次
  const kinds = majors.map((c) => c.astrology.kind)
  assert.equal(kinds.filter((k) => k === 'element').length, 3)
  assert.equal(kinds.filter((k) => k === 'planet').length, 7)
  assert.equal(kinds.filter((k) => k === 'sign').length, 12)
  assert.equal(new Set(majors.filter((c) => c.astrology.kind === 'planet').map((c) => c.astrology.planet)).size, 7)
  assert.equal(new Set(majors.filter((c) => c.astrology.kind === 'sign').map((c) => c.astrology.sign)).size, 12)
  // 尊貴：行星大牌是中性（D4），其他取星座或自己的元素
  for (const card of majors) {
    if (card.astrology.kind === 'planet') assert.equal(card.element, null, card.slug)
    if (card.astrology.kind === 'sign') assert.equal(card.element, astro.signByKey[card.astrology.sign].element, card.slug)
    if (card.astrology.kind === 'element') assert.equal(card.element, card.astrology.element, card.slug)
  }
})

test('數字牌：36 張剛好佔滿 36 旬，連成完整的 0°～360°；牌落在同元素的星座', () => {
  const pips = cards.filter((c) => c.astrology.kind === 'decan')
  assert.equal(pips.length, 36)
  assert.deepEqual(pips.map((c) => c.astrology.decan).sort((a, b) => a - b), Array.from({ length: 36 }, (_, i) => i))
  assert.ok(coverage(pips.map((c) => c.astrology)).every((n) => n === 1))
  for (const card of pips) {
    const sign = astro.signByKey[card.astrology.sign]
    assert.equal(sign.element, card.element, card.slug)
    // 開創 2～4、固定 5～7、變動 8～10
    const first = astro.MODALITIES[sign.modality].firstNumber
    assert.ok(Number(card.rank) >= first && Number(card.rank) <= first + 2, card.slug)
    assert.equal(card.sephirah, Number(card.rank))
  }
  // 附錄 B 抽查：權杖九＝月亮在射手（250°～260°）、權杖三＝太陽在牡羊、權杖七＝火星在獅子、聖杯七＝金星在天蠍
  assert.deepEqual(
    { ...cardBySlug.get('wands-09').astrology },
    { kind: 'decan', sign: 'sagittarius', planet: 'moon', decan: 25, from: 250, to: 260 },
  )
  assert.equal(cardBySlug.get('wands-03').astrology.planet, 'sun')
  assert.equal(cardBySlug.get('wands-03').astrology.sign, 'aries')
  assert.equal(cardBySlug.get('wands-07').astrology.planet, 'mars')
  assert.equal(cardBySlug.get('wands-07').astrology.sign, 'leo')
  assert.equal(cardBySlug.get('cups-07').astrology.planet, 'venus')
  assert.equal(cardBySlug.get('disks-03').astrology.planet, 'mars')
})

test('宮廷牌：騎士、女王、王子 12 張的範圍連成完整一圈；子元素與質點', () => {
  const spans = cards.filter((c) => c.astrology.kind === 'span')
  assert.equal(spans.length, 12)
  assert.ok(coverage(spans.map((c) => c.astrology)).every((n) => n === 1))
  assert.deepEqual({ ...cardBySlug.get('wands-knight').astrology }, { kind: 'span', sign: 'sagittarius', from: 230, to: 260 })
  assert.deepEqual({ ...cardBySlug.get('wands-queen').astrology }, { kind: 'span', sign: 'aries', from: 350, to: 20 })
  assert.equal(cardBySlug.get('cups-knight').subElement.zh, '水中之火')
  assert.equal(cardBySlug.get('cups-knight').subElement.en, 'Fire of Water')
  assert.equal(cardBySlug.get('disks-queen').subElement.zh, '土中之水')
  assert.equal(cardBySlug.get('swords-queen').subElement.zh, '風中之水')
  assert.equal(cardBySlug.get('wands-princess').subElement.zh, '火中之土')
  const sephirah = { knight: 2, queen: 3, prince: 6, princess: 10, ace: 1 }
  for (const card of cards.filter((c) => sephirah[c.rank])) assert.equal(card.sephirah, sephirah[card.rank], card.slug)
})

test('王牌與公主：各管一個象限、兩兩對應同一個象限，4 個象限連成完整一圈（D7）', () => {
  const aces = cards.filter((c) => c.rank === 'ace')
  const princesses = cards.filter((c) => c.rank === 'princess')
  assert.equal(aces.length, 4)
  for (const ace of aces) {
    const princess = princesses.find((p) => p.suit === ace.suit)
    assert.equal(ace.astrology.kind, 'quadrant')
    assert.deepEqual({ ...ace.astrology }, { ...princess.astrology })
  }
  assert.ok(coverage(aces.map((c) => c.astrology)).every((n) => n === 1))
  assert.deepEqual({ ...cardBySlug.get('disks-ace').astrology }, { kind: 'quadrant', quadrant: 'taurus', from: 0, to: 90 })
  assert.equal(cardBySlug.get('cups-ace').astrology.quadrant, 'scorpio')
  assert.equal(signOfCard(cardBySlug.get('cups-ace')), null)
  assert.equal(signOfCard(cardBySlug.get('wands-09')), 'sagittarius')
})

test('文字：每張都有關鍵詞、六面向牌義、六面向受阻說法、凱爾特十字 10 個位置提示（D9）、對應說明', () => {
  let hints = 0
  for (const card of cards) {
    const tag = `${card.id} ${card.slug}`
    assert.ok(Array.isArray(card.keywords) && card.keywords.length >= 3, `${tag} 關鍵詞不足`)
    assert.deepEqual(Object.keys(card.meaning).sort(), [...ASPECTS].sort(), `${tag} 牌義面向`)
    assert.deepEqual(Object.keys(card.blocked).sort(), [...ASPECTS].sort(), `${tag} 受阻面向`)
    assert.deepEqual(Object.keys(card.celticHints).sort(), [...CELTIC].sort(), `${tag} 凱爾特十字提示`)
    for (const text of [...Object.values(card.meaning), ...Object.values(card.blocked), ...Object.values(card.celticHints), card.correspondenceNote]) {
      assert.ok(typeof text === 'string' && text.trim().length >= 10, `${tag} 有太短的文字：${text}`)
      // 托特不分正逆位（D3）
      assert.doesNotMatch(text, /正位|逆位/, `${tag} 提到正逆位：${text}`)
    }
    hints += Object.keys(card.celticHints).length
    assert.equal(card.image, `/thoth/${card.slug}.svg`)
  }
  assert.equal(hints, 780)
})

test('占星資料：12 星座、36 旬依迦勒底序、守護、相位、跨 0° 的範圍', () => {
  assert.equal(astro.SIGNS.length, 12)
  assert.equal(astro.DECANS.length, 36)
  assert.deepEqual(astro.DECANS.slice(0, 7).map((d) => d.planet), ['mars', 'sun', 'venus', 'mercury', 'moon', 'saturn', 'jupiter'])
  assert.equal(astro.DECANS[35].planet, 'mars') // 雙魚第三旬：火星（聖杯十）
  assert.equal(astro.DECANS[35].cardSlug, 'cups-10')
  assert.equal(astro.decanAt(252).cardSlug, 'wands-09')
  assert.equal(astro.signAt(-1).key, 'pisces')
  assert.equal(astro.aspectBetween('aries', 'libra').key, 'opposition')
  assert.equal(astro.aspectBetween('aries', 'leo').key, 'trine')
  assert.equal(astro.aspectBetween('aries', 'taurus'), null)
  assert.deepEqual(astro.signsRuledBy('mars'), ['aries', 'scorpio'])
  assert.ok(astro.inRange(355, 350, 20) && astro.inRange(10, 350, 20) && !astro.inRange(20, 350, 20))
  assert.ok(astro.inRange(123, 0, 360))
  // 每顆行星守護 1～2 個星座，七顆合計 12 個
  assert.equal(astro.PLANET_KEYS.flatMap((p) => astro.signsRuledBy(p)).length, 12)
})

test('生命之樹：10 質點、22 路徑接在存在的質點上、三柱四層', () => {
  assert.equal(tree.SEPHIROTH.length, 10)
  assert.equal(tree.PATHS.length, 22)
  for (const p of tree.PATHS) {
    assert.ok(tree.sephirahByNumber[p.from] && tree.sephirahByNumber[p.to])
    assert.ok(cardBySlug.get(p.cardSlug), p.cardSlug)
  }
  assert.equal(new Set(tree.PATHS.map((p) => `${p.from}-${p.to}`)).size, 22)
  assert.equal(tree.pathBetween(9, 7).cardSlug, 'emperor')
  assert.equal(tree.pathBetween(1, 10), null)
  assert.deepEqual(tree.SEPHIROTH.filter((s) => s.pillar === 'mercy').map((s) => s.number), [2, 4, 7])
  assert.deepEqual(tree.SEPHIROTH.filter((s) => s.pillar === 'severity').map((s) => s.number), [3, 5, 8])
})

test('牌陣：六種、每個位置有格子、relations 指向存在的位置、凱爾特十字沿用塔羅', () => {
  assert.deepEqual(spreads.map((s) => s.key), ['single', 'dignity-3', 'elements-5', 'celtic-cross', 'tree-of-life', 'zodiac-12'])
  for (const spread of spreads) {
    assert.equal(spread.positions.length, spread.cardCount, spread.key)
    const cells = new Set()
    for (const p of spread.positions) {
      assert.ok(p.layout.col >= 1 && p.layout.col <= spread.grid.cols && p.layout.row >= 1 && p.layout.row <= spread.grid.rows, `${spread.key} ${p.key}`)
      cells.add(`${p.layout.col},${p.layout.row}`)
    }
    assert.equal(cells.size, spread.cardCount, `${spread.key} 格子重疊`)
    for (const r of spread.relations) assert.ok(r.from < spread.cardCount && r.to < spread.cardCount, spread.key)
    const weight = spread.positions.reduce((sum, p) => sum + p.weight, 0)
    assert.ok(Math.abs(weight - 1) < 1e-9, `${spread.key} 權重總和 ${weight}`)
  }
  const celtic = spreadByKey.get('celtic-cross')
  assert.equal(celtic.name, '凱爾特十字')
  assert.deepEqual(celtic.positions.map((p) => p.key), CELTIC)
  assert.equal(celtic.relations.length, 7)
  assert.deepEqual(spreadByKey.get('elements-5').positions.slice(1).map((p) => p.element), ['air', 'fire', 'earth', 'water'])
  assert.equal(spreadByKey.get('single').companion.key, 'decan')
  for (const spread of spreads) assert.ok(spread.drawModes.includes('auto') && spread.drawModes.includes('input'), spread.key)
  assert.deepEqual(spreadByKey.get('zodiac-12').drawModes, ['auto', 'input'], '黃道十二宮不提供扇形（3-6）')
})

test('生命之樹牌陣：位置照質點順序、格子和樹圖一致、relations 就是 22 條路徑', () => {
  const spread = spreadByKey.get('tree-of-life')
  assert.deepEqual(spread.positions.map((p) => p.sephirah), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.deepEqual(spread.positions.map((p) => p.label), ['源頭', '動力', '成形', '擴張', '削減', '核心', '渴望', '思考', '潛意識', '結果'])
  for (const p of spread.positions) {
    const s = tree.sephirahByNumber[p.sephirah]
    assert.deepEqual(p.layout, { col: s.layout.x + 1, row: s.layout.y + 1 }, p.key)
    assert.equal(p.key, s.key)
  }
  // Chokmah 在右、Binah 在左（3-6）
  assert.equal(spread.positions[1].layout.col, 3)
  assert.equal(spread.positions[2].layout.col, 1)
  assert.equal(spread.relations.length, 22)
  for (const r of spread.relations) assert.ok(tree.pathBetween(r.from + 1, r.to + 1), `${r.from}-${r.to}`)
  const heaviest = spread.positions.reduce((a, b) => (b.weight > a.weight ? b : a))
  assert.equal(heaviest.key, 'tiphareth')
})

test('黃道十二宮牌陣：第 1 宮在左側中間、逆時針；自然星座牡羊到雙魚；對宮對稱於中心；中間 2×2 留給星空', () => {
  const spread = spreadByKey.get('zodiac-12')
  assert.deepEqual(spread.positions.map((p) => p.house), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  assert.deepEqual(spread.positions.map((p) => p.sign), astro.SIGNS.map((s) => s.key))
  assert.deepEqual(spread.positions[0].layout, { col: 1, row: 3 })
  assert.deepEqual(spread.positions[3].layout, { col: 3, row: 4 }, '第 4 宮在下方')
  assert.deepEqual(spread.positions[9].layout, { col: 2, row: 1 }, '第 10 宮在上方')
  // 外圈 12 格，相鄰的宮格子也相鄰（含第 12 宮接回第 1 宮）
  spread.positions.forEach((p, i) => {
    const next = spread.positions[(i + 1) % 12].layout
    assert.equal(Math.abs(p.layout.col - next.col) + Math.abs(p.layout.row - next.row), 1, `第 ${i + 1} 宮與下一宮不相鄰`)
    assert.ok(p.layout.col === 1 || p.layout.col === 4 || p.layout.row === 1 || p.layout.row === 4, '要在外圈')
    // 對宮：以中心點對稱
    const opposite = spread.positions[(i + 6) % 12].layout
    assert.deepEqual([p.layout.col + opposite.col, p.layout.row + opposite.row], [5, 5])
  })
  // 逆時針：第 1 宮往下走到第 2 宮
  assert.ok(spread.positions[1].layout.row > spread.positions[0].layout.row)
  assert.equal(spread.relations.filter((r) => r.kind === 'opposition').length, 6)
  assert.equal(spread.relations.filter((r) => r.kind === 'dignity').length, 12)
  assert.deepEqual(spread.centerPanel.layout, { col: 2, row: 2, colSpan: 2, rowSpan: 2 })
})

test('資料凍結：路由回傳的共用物件改不動', () => {
  assert.ok(Object.isFrozen(cards) && Object.isFrozen(cards[0].meaning) && Object.isFrozen(cards[30].astrology))
  assert.ok(Object.isFrozen(spreads[3].positions[0].layout) && Object.isFrozen(tree.PATHS[0]))
  assert.throws(() => {
    'use strict'
    cards[0].meaning.core = 'x'
  }, TypeError)
  // 凱爾特十字是從塔羅複製來的：凍結托特這份不能連帶凍住塔羅的牌陣
  const tarotCeltic = require('../src/data/spreads').find((s) => s.key === 'celtic-cross')
  assert.ok(!Object.isFrozen(tarotCeltic.grid) && !Object.isFrozen(tarotCeltic.positions[0].layout))
  assert.notEqual(spreadByKey.get('celtic-cross').grid, tarotCeltic.grid)
})

// ---- 權限：/api/thoth（D2：所有登入會員） ----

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

function buildThothApp(usersById) {
  const { requireAuth } = createAuthMiddleware({
    findUserById: async (id) => usersById[id] ?? null,
    secret: SECRET,
  })
  const app = express()
  app.use('/api/thoth', createThothRouter({ requireAuth }))
  return app
}

const bearer = (user) => ({ headers: { Authorization: `Bearer ${signToken(user, { secret: SECRET })}` } })

test('權限：未登入 401、一般會員與 admin 200（不需開通）、停用帳號 401、不存在的路徑也先過權限', async () => {
  const users = {
    plain: new User({ email: 'p@example.com', passwordHash: 'x', role: 'member' }),
    admin: new User({ email: 'a@example.com', passwordHash: 'x', role: 'admin' }),
  }
  const byId = Object.fromEntries(Object.values(users).map((u) => [String(u._id), u]))
  const app = buildThothApp(byId)
  await withServer(app, async (base) => {
    for (const path of ['/api/thoth/cards', '/api/thoth/spreads']) {
      assert.equal((await fetch(`${base}${path}`)).status, 401)
      assert.equal((await fetch(`${base}${path}`, bearer(users.plain))).status, 200, path)
      assert.equal((await fetch(`${base}${path}`, bearer(users.admin))).status, 200, path)
    }
    users.plain.disabled = true
    assert.equal((await fetch(`${base}/api/thoth/cards`, bearer(users.plain))).status, 401)
    assert.equal((await fetch(`${base}/api/thoth/not-here`)).status, 401)
  })
  assert.throws(() => createThothRouter({}), /requireAuth/)
})

test('權限結構：requireAuth 前面只有公開的 GET /guide 與 /guide/readings（v31），其餘端點都排在它後面（新端點寫到前面就會失敗）', () => {
  const requireAuth = (_req, _res, next) => next()
  const { stack } = createThothRouter({ requireAuth })
  const authAt = stack.findIndex((layer) => layer.handle === requireAuth)
  const publicRoutes = stack.slice(0, authAt).map((layer) => `${Object.keys(layer.route.methods).join(',')} ${layer.route.path}`)
  assert.deepEqual(publicRoutes, ['get /guide', 'get /guide/readings'])
  assert.ok(stack.slice(authAt + 1).every((layer) => layer.route), 'requireAuth 之後應該都是端點')
  assert.ok(stack.length >= 4)
})

test('學習手冊 /guide（v31）：不用登入、公開快取；示範牌不含牌義；示範結果和手冊文字一致', async () => {
  const app = buildThothApp({})
  await withServer(app, async (base) => {
    const res = await fetch(`${base}/api/thoth/guide`)
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('cache-control'), 'public, max-age=300')
    const body = await res.json()
    assert.deepEqual(Object.keys(body).sort(), ['astrology', 'cards', 'cases', 'correspondenceCards', 'demos', 'elementRelations', 'planetForces', 'signForces', 'spreads', 'tree'])
    // 牌義要登入才看得到（v30 D2）：示範牌只給對應
    for (const card of body.cards) {
      for (const key of ['meaning', 'blocked', 'celticHints', 'rwsName']) assert.equal(card[key], undefined, `${card.slug}.${key}`)
      assert.ok(card.correspondenceNote, card.slug)
    }
    // 第 2 章逐張說明：78 張都在，照牌號排
    assert.equal(body.cards.length, 78)
    assert.deepEqual(body.cards.map((card) => card.id), Array.from({ length: 78 }, (_, i) => i))
    const bySlug = new Map(body.cards.map((card) => [card.slug, card]))
    assert.deepEqual(body.correspondenceCards, ['tower', 'cups-05', 'disks-prince'].map((slug) => bySlug.get(slug).id))
    // 第 5 章：聖杯六拉扯、藝術連通 6—9、聖杯六×圓盤九六合、藝術×圓盤九四分、太陽在射手點亮藝術
    const { example, lower, center } = body.demos
    assert.equal(example.question, '這份新工作值得投入嗎？')
    assert.deepEqual(example.cards.map((c) => c.card.slug), ['art', 'cups-06', 'disks-09'])
    assert.equal(example.analysis.dignity.cards[1].state, 'mixed')
    assert.deepEqual(example.analysis.tree.paths.map((p) => [p.number, p.connected]), [[25, true]])
    assert.deepEqual(example.analysis.aspects.pairs.map((p) => `${p.a}-${p.b}-${p.aspect}`), ['0-2-square', '1-2-sextile'])
    assert.equal(example.analysis.aspects.stage, 'mutable')
    assert.equal(example.sky.sun.sign, 'sagittarius')
    assert.equal(example.sky.sun.decanCard, 'wands-09')
    // 今日星空的今日旬牌按鈕要拿得到那張牌
    assert.ok(bySlug.has('wands-09'))
    assert.deepEqual(example.analysis.sky.links.map((l) => `${l.type}-${l.index}`), ['sign-0'])
    // 第 3 章：走向偏下、中柱空著
    assert.equal(lower.analysis.tree.leaning, 'lower')
    assert.equal(center.analysis.tree.emptyCenter, true)
    // 案例練習（第 1～4 章文末）：手冊文字依賴的結果
    const cases = body.cases
    assert.equal(Object.keys(cases).length, 15)
    for (const [key, item] of Object.entries(cases)) {
      assert.ok(['dignity', 'correspondence', 'tree', 'zodiac', 'sky'].includes(item.facet), key)
      for (const entry of item.reading.cards) assert.ok(bySlug.has(entry.card.slug), `${key}: ${entry.card.slug}`)
    }
    const a = (key) => cases[key].reading.analysis
    assert.equal(a('case-well').dignity.cards[1].state, 'well')
    assert.equal(a('case-blocked').dignity.cards[1].state, 'blocked')
    assert.equal(a('case-mediator').dignity.cards[1].state, 'mediator')
    assert.equal(a('case-major').sky.primary[0].type, 'planet')
    assert.equal(a('case-major').sky.primary[0].sign, 'scorpio')
    assert.equal(a('case-minor').sky.links.length, 0)
    assert.deepEqual(a('case-court').courts.youIndexes, [0])
    assert.equal(a('case-court').dignity.cards[0].state, 'blocked')
    assert.equal(a('case-chain').tree.chains.length, 1)
    assert.deepEqual(a('case-chain').tree.connected, [0, 1])
    assert.equal(a('case-mercy').tree.dominantPillar, 'mercy')
    assert.equal(a('case-mercy').tree.pillars.severity, 0)
    assert.equal(a('case-upper').tree.leaning, 'upper')
    assert.deepEqual(a('case-merge').aspects.pairs.map((p) => p.aspect), ['conjunction', 'conjunction', 'conjunction'])
    assert.deepEqual(a('case-opposition').aspects.pairs.map((p) => p.aspect), ['conjunction', 'opposition', 'opposition'])
    assert.equal(a('case-fixed').aspects.stage, 'fixed')
    assert.equal(a('case-fixed').aspects.lean, 'tension')
    assert.deepEqual(a('case-today').sky.primary.map((l) => `${l.type}-${l.index}`), ['todayDecan-1'])
    assert.equal(a('case-planet').sky.primary[0].retrograde, true)
    assert.deepEqual(a('case-birth').birth.matches.map((m) => `${m.kind}-${m.index}`), ['decan-1'])
    assert.equal(a('case-birth').dignity.cards[1].state, 'blocked')
    // 第 6 章的牌陣清單
    assert.deepEqual(body.spreads.map((s) => s.key), ['single', 'dignity-3', 'elements-5', 'celtic-cross', 'tree-of-life', 'zodiac-12'])
  })
})

// 用 node:http 直接看傳輸的位元組（fetch 會自動解壓縮，量不到 gzip 大小）
function rawGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
    }).on('error', reject)
  })
}

test('學習手冊 /guide 的傳輸（2026-12-08 審查）：預先壓縮、帶 ETag、沒變回 304；gzip 不超過 35KB', async () => {
  const app = buildThothApp({})
  await withServer(app, async (base) => {
    const url = `${base}/api/thoth/guide?v=1`
    const zipped = await rawGet(url, { 'Accept-Encoding': 'gzip' })
    assert.equal(zipped.status, 200)
    assert.equal(zipped.headers['content-encoding'], 'gzip')
    assert.equal(zipped.headers['cache-control'], 'public, max-age=300')
    assert.match(zipped.headers.vary, /Accept-Encoding/i)
    assert.match(zipped.headers['content-type'], /^application\/json/)
    assert.equal(Number(zipped.headers['content-length']), zipped.body.length)
    assert.ok(zipped.body.length < 35 * 1024, `gzip ${zipped.body.length} bytes`)
    const etag = zipped.headers.etag
    assert.match(etag, /^"gz-/)
    // 解壓縮後和 buildGuide() 一樣
    const { buildGuide } = require('../src/services/thoth/guide')
    assert.deepEqual(JSON.parse(zlib.gunzipSync(zipped.body)), JSON.parse(JSON.stringify(buildGuide())))

    // 重新驗證：ETag 相同回 304、沒有內容；不同就照常回 200
    const again = await rawGet(url, { 'Accept-Encoding': 'gzip', 'If-None-Match': etag })
    assert.equal(again.status, 304)
    assert.equal(again.body.length, 0)
    assert.equal(again.headers.etag, etag)
    assert.equal(again.headers['cache-control'], 'public, max-age=300')
    assert.equal(again.headers['content-encoding'], undefined)
    const stale = await rawGet(url, { 'Accept-Encoding': 'gzip', 'If-None-Match': '"gz-old"' })
    assert.equal(stale.status, 200)

    // 不收 gzip：送原文，ETag 和 gzip 版不同（同一個 ETag 不能對到兩種位元組）
    const plain = await rawGet(url, { 'Accept-Encoding': 'identity' })
    assert.equal(plain.status, 200)
    assert.equal(plain.headers['content-encoding'], undefined)
    assert.match(plain.headers.etag, /^"id-/)
    assert.deepEqual(JSON.parse(plain.body), JSON.parse(zlib.gunzipSync(zipped.body)))
    assert.equal((await rawGet(url, { 'Accept-Encoding': 'identity', 'If-None-Match': etag })).status, 200)
    assert.equal((await rawGet(url, { 'Accept-Encoding': 'identity', 'If-None-Match': plain.headers.etag })).status, 304)

    // HEAD：標頭和 GET 一樣，沒有內容
    const head = await new Promise((resolve, reject) => {
      http.request(url, { method: 'HEAD', headers: { 'Accept-Encoding': 'gzip' } }, (res) => {
        res.resume()
        res.on('end', () => resolve(res))
      }).on('error', reject).end()
    })
    assert.equal(head.statusCode, 200)
    assert.equal(head.headers.etag, etag)
    assert.equal(Number(head.headers['content-length']), zipped.body.length)

    // fetch（瀏覽器的行為）照樣拿得到 JSON
    assert.equal((await (await fetch(url)).json()).cards.length, 78)
  })
})

test('API 形狀：/cards 回 { cards, suits, astrology, tree }，/spreads 回 { spreads }', async () => {
  const member = new User({ email: 'm@example.com', passwordHash: 'x', role: 'member' })
  const app = buildThothApp({ [String(member._id)]: member })
  await withServer(app, async (base) => {
    const cardsRes = await fetch(`${base}/api/thoth/cards`, bearer(member))
    assert.equal(cardsRes.headers.get('cache-control'), 'private, max-age=86400')
    const body = await cardsRes.json()
    assert.deepEqual(Object.keys(body).sort(), ['astrology', 'cards', 'suits', 'tree'])
    assert.equal(body.cards.length, 78)
    assert.equal(body.cards[11].nameZh, '慾望')
    assert.equal(body.cards[11].celticHints.outcome.length > 0, true)
    assert.equal(body.astrology.decans.length, 36)
    assert.equal(body.astrology.signs.length, 12)
    assert.equal(body.tree.sephiroth.length, 10)
    assert.equal(body.tree.paths.length, 22)
    const spreadsBody = await (await fetch(`${base}/api/thoth/spreads`, bearer(member))).json()
    assert.deepEqual(Object.keys(spreadsBody), ['spreads'])
    assert.equal(spreadsBody.spreads.length, 6)
  })
})
