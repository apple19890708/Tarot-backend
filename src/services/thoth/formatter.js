// 托特的中性文字（v30 3-7）：把 engine 的結構化結果組成段落。
// 只描述牌面與對應，不下「一定會」的結論；不寫正逆位、不寫偉特名稱。
// 星空只寫優先順序 1 的連結（T7），其餘只在前端黃道輪上標示。
const { ELEMENTS, PLANETS, signByKey, MODALITIES, ASPECTS } = require('../../data/thoth/astrology')
const { sephirahByNumber, PILLARS, TIERS, WORLDS } = require('../../data/thoth/treeOfLife')
const { PLANET_FORCES, SIGN_FORCES } = require('../../data/thoth/ruleConfig')
const { cardBySlug } = require('../../data/thoth/cards')
const { RELATION_KINDS } = require('../../data/relationKinds')

const STATE_LABELS = { well: '發揮得好', blocked: '受阻', mixed: '拉扯', mediator: '調停', neutral: '中性' }
const RELATION_LABELS = { same: '同類', friendly: '互助', neutral: '中性', contrary: '相剋' }
const STATE_LINES = {
  well: '旁邊的牌元素互助，這張牌的力量順利發揮。',
  blocked: '旁邊的牌元素相剋，這張牌的力量卡住或走偏，牌義改看「受阻」的說法。',
  mixed: '旁邊的牌有的互助、有的相剋，這張牌在兩股力量之間拉扯。',
  mediator: '旁邊的牌彼此相剋，這張牌和它們都不衝突，是調和兩邊的關鍵。',
  neutral: '旁邊的牌元素中性，不加強也不削弱。',
}
// 元素尊貴段落最多逐張寫幾張、逐組寫幾組關係
const DIGNITY_LIST_MAX = 4
const CONNECTED_LIST_MAX = 2
const PAIR_EFFECT = { same: '元素同類，彼此加強', friendly: '元素互助，彼此加強', neutral: '元素中性，各自發揮', contrary: '元素相剋，彼此削弱' }
const PLANET_NEUTRAL_LINE = '行星牌在元素尊貴裡當中性，它的影響看「行星與星座」。'
const ELEMENT_THEMES = { fire: '意志與行動', water: '情感與關係', air: '思考與溝通', earth: '現實與資源' }
// 生命之樹的走向與中柱（T5，2026-12-04）
const TREE_LEANING_LINES = {
  upper: '小牌多落在樹的上半部（質點 1～6，理念與意志）：事情還在想法和決心的層面，還沒真正落到日常與現實。',
  lower: '小牌多落在樹的下半部（質點 7～10，情感、習慣與現實）：事情已經落到實際生活，看得到具體的反應。',
}
const TREE_EMPTY_CENTER_LINE = '小牌分在慈悲柱和嚴厲柱兩邊，中間的平衡柱幾乎沒有牌：擴張和收斂兩股力量各自用力，缺一個居中調和的核心。'
// 黃道輪的相位（T4），用詞和前端黃道輪的圖例一致：互助的相位、緊張的相位、同星座
const TONE_LABELS = { merge: '同星座', support: '互助的相位', tension: '緊張的相位' }
const TONE_EFFECT = {
  merge: '力量疊在一起，同一個主題被放大',
  support: '彼此順著走，一邊能幫上另一邊',
  tension: '彼此拉扯，需要協調或做取捨',
}
// 交給 AI 的圖上補充最多幾條（避免十二張牌陣變成一長串）
const CHART_SKY_MAX = 4
const CHART_ASPECT_MAX = 4
// 相位排序：緊張最需要講清楚，其次同星座、互助
const TONE_ORDER = ['tension', 'merge', 'support']
const RETROGRADE_LINE = '逆行讀成這股力量偏向回頭、重新檢視，不是壞事。'
const MOON_PHASE_ZH = {
  new: '新月', 'waxing-crescent': '眉月', 'first-quarter': '上弦月', 'waxing-gibbous': '盈凸月',
  full: '滿月', 'waning-gibbous': '虧凸月', 'last-quarter': '下弦月', 'waning-crescent': '殘月',
}

const quote = (text) => `「${text}」`
const nameOf = (items, index) => quote(items[index].card.nameZh)
const namesOf = (items, indexes) => indexes.map((index) => nameOf(items, index)).join('、')
const signZh = (key) => signByKey[key].zh
const planetZh = (key) => PLANETS[key].zh
const sephirahLabel = (n) => `${sephirahByNumber[n].name}（${sephirahByNumber[n].zh}）`
const labelOf = (item) => (item.position ? item.position.label : '')

function stateLine(item, state) {
  if (state === 'neutral' && !item.card.element) return PLANET_NEUTRAL_LINE
  return STATE_LINES[state]
}

function dignitySection(analysis, items) {
  const { dignity } = analysis
  const lines = []
  if (dignity.companion) {
    const item = items[0]
    const c = dignity.cards[0]
    const companion = cardBySlug.get(dignity.companion.slug)
    const head = `${nameOf(items, 0)}和今日旬牌${quote(companion.nameZh)}`
    lines.push(
      item.card.element
        ? `${head}的元素${RELATION_LABELS[c.neighbors[0].relation]}，${STATE_LABELS[c.state]}：${stateLine(item, c.state)}`
        : `${head}：${PLANET_NEUTRAL_LINE}`,
    )
    return { key: 'dignity', title: '元素尊貴', lines }
  }
  const judgedCards = dignity.cards.filter((x) => x.judged)
  // 判斷的牌很多時（生命之樹 10 張、黃道十二宮 12 張）只寫主牌、受阻與調停，其餘只列張數
  const focus = focusIndex(items)
  const listed = judgedCards.length > DIGNITY_LIST_MAX
    ? judgedCards.filter((c) => c.index === focus || c.state === 'blocked' || c.state === 'mediator')
    : judgedCards
  for (const c of listed) {
    const item = items[c.index]
    lines.push(`${labelOf(item)}${nameOf(items, c.index)}${STATE_LABELS[c.state]}：${stateLine(item, c.state)}`)
  }
  const rest = judgedCards.filter((c) => !listed.includes(c))
  if (rest.length) {
    const counts = Object.keys(STATE_LABELS)
      .map((state) => [state, rest.filter((c) => c.state === state).length])
      .filter(([, n]) => n > 0)
      .map(([state, n]) => `${STATE_LABELS[state]} ${n} 張`)
    lines.push(`其餘：${counts.join('、')}。`)
  }
  // 只和一張牌相鄰的位置不判斷整張牌，列出有加強或削弱的那幾組（關係多的牌陣由 T9 或略過）
  if (dignity.pairs.length > DIGNITY_LIST_MAX) return { key: 'dignity', title: '元素尊貴', lines }
  const judged = new Set(judgedCards.map((x) => x.index))
  for (const pair of dignity.pairs) {
    if (judged.has(pair.from) && judged.has(pair.to)) continue
    if (pair.relation === 'neutral') continue
    lines.push(`${labelOf(items[pair.from])}${nameOf(items, pair.from)}和${labelOf(items[pair.to])}${nameOf(items, pair.to)}元素${RELATION_LABELS[pair.relation]}。`)
  }
  return { key: 'dignity', title: '元素尊貴', lines }
}

function elementsSection(analysis, items) {
  const { counts, planets, dominant, missing, inPlace, against, placements } = analysis.elements
  const parts = Object.keys(counts).map((key) => `${ELEMENTS[key].zh} ${counts[key]}`)
  // 一兩張牌的分布沒有意義，三張以上才列
  const lines = items.length >= 3 ? [`元素分布：${parts.join('、')}${planets ? `（行星牌 ${planets} 張不屬於任何元素）` : ''}。`] : []
  for (const key of dominant) lines.push(`${ELEMENTS[key].zh}的牌偏多：這件事的重心在${ELEMENT_THEMES[key]}。`)
  for (const key of missing) lines.push(`缺少${ELEMENTS[key].zh}的牌：${ELEMENT_THEMES[key]}這一面目前比較少被照顧到。`)
  if (placements.length) {
    if (inPlace.length) lines.push(`${namesOf(items, inPlace)}得位：牌的元素和所在位置相同，這方面的力量直接。`)
    if (against.length) lines.push(`${namesOf(items, against)}和所在位置的元素相剋，這方面比較吃力。`)
  }
  return { key: 'elements', title: '元素分布', lines }
}

function astrologySection(analysis, items) {
  const { planets, rulerships, signs } = analysis.astrology
  const lines = []
  for (const p of planets) {
    lines.push(`${planetZh(p.planet)}出現 ${p.indexes.length} 次（${namesOf(items, p.indexes)}），代表${PLANET_FORCES[p.planet]}，是這次的主調之一。`)
  }
  for (const r of rulerships) {
    lines.push(`${nameOf(items, r.planetIndex)}的${planetZh(r.planet)}守護${nameOf(items, r.signIndex)}的${signZh(r.sign)}：兩張牌互相呼應，前者是背後的推手。`)
  }
  for (const s of signs) {
    lines.push(`${signZh(s.sign)}出現 ${s.indexes.length} 次（${namesOf(items, s.indexes)}），代表${SIGN_FORCES[s.sign]}。`)
  }
  // 行星大牌一定說明它代表的力量（白話，不堆術語）
  for (const item of items.filter((x) => x.card.astrology.kind === 'planet')) {
    const planet = item.card.astrology.planet
    if (planets.some((p) => p.planet === planet)) continue
    lines.push(`${nameOf(items, item.index)}對應${planetZh(planet)}，代表${PLANET_FORCES[planet]}。`)
  }
  return { key: 'astrology', title: '行星與星座', lines }
}

function aspectsSection(analysis) {
  const a = analysis.aspects
  if (!a) return null
  const lines = []
  if (a.stage) {
    const m = MODALITIES[a.stage]
    lines.push(`${m.zh}星座的牌最多（${a.modalities[a.stage]}／${a.signedCount}）：事情在${m.stage}的階段。`)
  }
  if (a.lean === 'tension') lines.push(`星座之間緊張的相位（四分、對分）比較多：牌與牌之間有拉扯，需要協調。`)
  else if (a.lean === 'support') lines.push(`星座之間支持的相位（六合、三分）比較多：牌與牌之間互相順著走。`)
  return { key: 'aspects', title: '星座相位與階段', lines }
}

function treeSection(analysis, items) {
  const t = analysis.tree
  const lines = []
  if (t.dominantPillar) lines.push(`小牌集中在${PILLARS[t.dominantPillar].zh}：偏向${PILLARS[t.dominantPillar].theme}。`)
  if (t.dominantTier) lines.push(`小牌集中在${TIERS[t.dominantTier].zh}：重點在${TIERS[t.dominantTier].theme}。`)
  if (t.dominantWorld) lines.push(`花色集中在${WORLDS[t.dominantWorld].zh}：重點在${WORLDS[t.dominantWorld].theme}。`)
  if (t.leaning) lines.push(TREE_LEANING_LINES[t.leaning])
  if (t.emptyCenter) lines.push(TREE_EMPTY_CENTER_LINE)
  // 連通在十張以上的牌陣常出現（凱爾特十字約一半、黃道十二宮七成），文字最多寫 CONNECTED_LIST_MAX 條，其餘在樹圖上標
  const connected = t.paths.filter((x) => x.connected)
  for (const p of connected.slice(0, CONNECTED_LIST_MAX)) {
    lines.push(`${nameOf(items, p.index)}連通：它連接的${sephirahLabel(p.from)}和${sephirahLabel(p.to)}都有牌，這股力量有實際的著力點。`)
  }
  if (connected.length > CONNECTED_LIST_MAX) lines.push(`另有 ${connected.length - CONNECTED_LIST_MAX} 張大牌連通，標在樹圖上。`)
  for (const chain of t.chains) {
    lines.push(`${namesOf(items, chain.indexes)}在樹上首尾相接，連成一條線，經過${chain.sephiroth.map((n) => sephirahByNumber[n].name).join('、')}。`)
  }
  return { key: 'tree', title: '生命之樹', lines }
}

function courtsSection(analysis, items) {
  if (!analysis.courts) return null
  const lines = analysis.courts.courts.map((c) => {
    const card = items[c.index].card
    const where = c.sign ? `，${signZh(c.sign)}` : ''
    const head = `${nameOf(items, c.index)}（${card.subElement.zh}${where}）`
    if (c.birthMatch === 'span') return `${head}：落在你的本命旬範圍，可能是你自己。`
    if (c.birthMatch === 'quadrant') return `${head}：可能是身邊某個人，或你需要的一種態度；你的本命旬在它管的象限裡，算是較遠的呼應。`
    return `${head}：可能是身邊某個人，或你需要的一種態度。`
  })
  return { key: 'courts', title: '宮廷牌', lines }
}

function skyLinkLine(link, items) {
  if (link.type === 'planet') {
    const status = [link.retrograde ? '逆行中' : null, link.stationary ? '停滯中' : null].filter(Boolean).join('、')
    const phase = link.moonPhase ? `，${MOON_PHASE_ZH[link.moonPhase]}` : ''
    return `${nameOf(items, link.index)}對應${planetZh(link.body)}，${planetZh(link.body)}今天在${signZh(link.sign)}${phase}${status ? `，${status}` : ''}。`
  }
  if (link.type === 'todayDecan') return `${nameOf(items, link.index)}是今日旬牌：太陽正走在這張牌的旬，這件事和當下的天象同步。`
  return `${nameOf(items, link.index)}的旬主星${planetZh(link.planet)}正在逆行：這張牌的力量偏向回頭、重新檢視。`
}

function skySection(analysis, items) {
  const s = analysis.sky
  const lines = s.primary.map((link) => skyLinkLine(link, items))
  if (s.primary.some((link) => link.type === 'retrograde' || (link.type === 'planet' && link.retrograde))) lines.push(RETROGRADE_LINE)
  const rest = s.links.length - s.primary.length
  // 沒有優先順序 1、但有較弱的連結時，不能說「沒有連結」：AI 會照抄，又同時寫出黃道輪上的連結，前後矛盾（2026-12-04 使用者截圖）
  if (s.links.length === 0) lines.push('這次的牌和今日星空沒有直接的連結。')
  else if (lines.length === 0) lines.push('這次沒有最強的星空連結（行星大牌對上那顆星、今日旬牌、逆行）。')
  if (rest > 0) lines.push(`另有 ${rest} 項較弱的連結（星座裡有星、有星經過旬、守護星逆行等），標在黃道輪上。`)
  return { key: 'sky', title: '今日星空', lines }
}

const BIRTH_LINES = {
  decan: (name) => `${name}是你的本命旬牌。`,
  sign: (name) => `${name}對應你的本命星座。`,
  court: (name) => `${name}的範圍包含你的本命旬，可能是你自己。`,
  quadrant: (name) => `${name}管的象限包含你的本命旬，算是較遠的呼應。`,
}

function birthSection(analysis, items) {
  const b = analysis.birth
  if (!b) return null
  const sorted = [...b.matches].sort((x, y) => x.priority - y.priority || x.index - y.index)
  const lines = sorted.map((m) => BIRTH_LINES[m.kind](nameOf(items, m.index)) + (m.viaAlt ? '（交界日的相鄰旬）' : ''))
  if (lines.length === 0) lines.push('這次的牌和你的本命旬沒有直接的連結。')
  return { key: 'birth', title: '本命旬', lines }
}

// T9 牌陣專屬
function spreadSection(analysis, items) {
  const t = analysis.spread
  if (!t) return null
  const lines = []
  const at = (index) => `${labelOf(items[index])}${nameOf(items, index)}`
  if (t.kind === 'tree-of-life') {
    for (const h of t.home) {
      const why = h.via === 'planet'
        ? `它的${planetZh(items[h.index].card.astrology.planet)}正是 ${sephirahByNumber[h.sephirah].name} 的天體`
        : `它本來就屬於 ${sephirahByNumber[h.sephirah].name}`
      lines.push(`${at(h.index)}回到本位：${why}，在這個位置力量最直接。`)
    }
    for (const p of t.passing) {
      lines.push(`${at(p.index)}路過：它的第 ${p.path} 路徑一端就接在這裡，把這個位置和 ${sephirahLabel(p.otherEnd)}連起來。`)
    }
    return { key: 'spread', title: '牌陣：生命之樹', lines }
  }
  if (t.kind === 'zodiac-12') {
    for (const h of t.home) lines.push(`${at(h.index)}入廟：${signZh(h.sign)}正是第 ${h.house} 宮的自然星座，這張牌在這裡最能發揮。`)
    for (const r of t.ruler) lines.push(`${at(r.index)}的${planetZh(r.planet)}守護第 ${r.house} 宮的${signZh(r.sign)}：這股力量在這一宮有主場的優勢。`)
    for (const o of t.opposite) lines.push(`${at(o.index)}落在對宮的星座（${signZh(o.sign)}）：它從相反的方向拉扯這一宮的主題。`)
    return { key: 'spread', title: '牌陣：黃道十二宮', lines }
  }
  for (const pair of t.pairs) {
    const kind = RELATION_KINDS[pair.kind]
    lines.push(`${kind.frame(at(pair.from), at(pair.to))}：${PAIR_EFFECT[pair.relation]}。`)
  }
  return { key: 'spread', title: '牌陣關係', lines }
}

// 主牌：權重最高的位置（單張就是那一張）
function focusIndex(items) {
  let best = 0
  items.forEach((item, index) => {
    if ((item.position?.weight || 0) > (items[best].position?.weight || 0)) best = index
  })
  return best
}

function buildGuidance(analysis, items) {
  const parts = []
  const focus = focusIndex(items)
  const c = analysis.dignity.cards[focus]
  if (c && c.state) {
    const name = nameOf(items, focus)
    if (c.state === 'blocked') parts.push(`${name}受阻，先看它的受阻說法，找出能量卡在哪裡。`)
    else if (c.state === 'well') parts.push(`${name}發揮得好，可以順著這張牌的方向走。`)
    else if (c.state === 'mixed') parts.push(`${name}在兩股力量之間拉扯，先分清楚哪一邊在幫你、哪一邊在拖住你。`)
    else if (c.state === 'mediator') parts.push(`${name}是調和兩邊的關鍵，從它著手最容易化解對立。`)
  }
  const blockedOthers = analysis.dignity.blocked.filter((index) => index !== focus)
  if (blockedOthers.length) parts.push(`另外${namesOf(items, blockedOthers)}受阻，看它們的受阻說法。`)
  const { dominant } = analysis.elements
  if (dominant.length === 1) parts.push(`牌面以${ELEMENTS[dominant[0]].zh}為主，重心在${ELEMENT_THEMES[dominant[0]]}。`)
  if (analysis.aspects?.stage) parts.push(`事情在${MODALITIES[analysis.aspects.stage].stage}的階段。`)
  const first = analysis.sky.primary[0]
  if (first) parts.push(skyLinkLine(first, items))
  if (parts.length === 0) parts.push('這次沒有特別突出的對應，重點放在每張牌自己的牌義與位置。')
  return parts.join('')
}

/**
 * @returns {{ overview: string, guidance: string, text: { sections: Array<{ key, title, lines }> } }}
 */
function formatThoth(analysis, items, companion = null) {
  const overview = [
    ...items.map((item) => `${labelOf(item)}：${item.card.nameZh}`),
    ...(companion ? [`今日旬牌：${companion.nameZh}`] : []),
  ].join('、')
  const sections = [
    dignitySection(analysis, items),
    spreadSection(analysis, items),
    elementsSection(analysis, items),
    astrologySection(analysis, items),
    aspectsSection(analysis),
    treeSection(analysis, items),
    courtsSection(analysis, items),
    skySection(analysis, items),
    birthSection(analysis, items),
  ].filter((section) => section && section.lines.length > 0)
  return { overview, guidance: buildGuidance(analysis, items), text: { sections } }
}

// ---- 圖上看得到、但不寫進結論的連結（只交給 AI，2026-12-04）----
// 結果頁的黃道輪會畫出全部的相位線與星空連結，結論只寫 T7 優先順序 1。
// AI 解讀的「天時與結構」段要能對照圖，所以把圖上的內容挑重要的交給它：和主牌有關的排前面。

const focusFirst = (x, y) => Number(y.involvesFocus) - Number(x.involvesFocus)

function chartSkyLine(link, items) {
  const name = nameOf(items, link.index)
  const bodies = (link.bodies || []).map(planetZh).join('、')
  if (link.type === 'sign') return `${name}對應${signZh(link.sign)}，今天${bodies}正在${signZh(link.sign)}：這股力量此刻在天上被點亮。`
  if (link.type === 'decanTransit') return `${bodies}正經過${name}的旬：這張牌的主題這幾天特別容易被碰到。`
  if (link.type === 'retrograde') return `${name}的${signZh(link.sign)}由${planetZh(link.planet)}守護，${planetZh(link.planet)}正在逆行：背後的推力偏向回頭、重新整理。`
  if (link.type === 'court') return `今天太陽落在${name}的範圍：這張牌代表的態度和這段時間同步。`
  return `今天太陽在${name}管的象限裡：較遠的呼應。`
}

/**
 * 黃道輪上的星空連結（優先順序 2、3）與牌之間的相位，挑重要的幾條。
 * @returns {{ sky: string[], aspects: string[] }}
 */
function chartNotes(analysis, items) {
  const focus = focusIndex(items)
  const skyLinks = analysis.sky.links
    .filter((link) => link.priority > 1)
    .map((link) => ({ ...link, involvesFocus: link.index === focus }))
    .sort((x, y) => focusFirst(x, y) || x.priority - y.priority || x.index - y.index)
  const sky = skyLinks.slice(0, CHART_SKY_MAX).map((link) => chartSkyLine(link, items))
  if (skyLinks.length > CHART_SKY_MAX) sky.push(`另有 ${skyLinks.length - CHART_SKY_MAX} 項較弱的星空連結，只在黃道輪上標示。`)

  const aspects = []
  const pairs = (analysis.aspects?.pairs || [])
    .map((pair) => ({ ...pair, involvesFocus: pair.a === focus || pair.b === focus }))
    // 主牌優先，其次緊張（最需要講清楚），再來同星座、互助
    .sort((x, y) => focusFirst(x, y) || TONE_ORDER.indexOf(x.tone) - TONE_ORDER.indexOf(y.tone) || x.a - y.a || x.b - y.b)
  for (const pair of pairs.slice(0, CHART_ASPECT_MAX)) {
    const aspect = ASPECTS.find((x) => x.key === pair.aspect)
    const at = (index) => `${labelOf(items[index])}${nameOf(items, index)}`
    aspects.push(`${at(pair.a)}和${at(pair.b)}：${aspect.zh}，${TONE_LABELS[pair.tone]}，${TONE_EFFECT[pair.tone]}。`)
  }
  if (pairs.length > CHART_ASPECT_MAX) {
    const counts = Object.keys(TONE_LABELS)
      .map((tone) => [tone, pairs.filter((p) => p.tone === tone).length])
      .filter(([, n]) => n > 0)
      .map(([tone, n]) => `${TONE_LABELS[tone]} ${n} 組`)
    aspects.push(`黃道輪上一共 ${pairs.length} 組相位：${counts.join('、')}。`)
  }
  return { sky, aspects }
}

module.exports = { formatThoth, chartNotes, STATE_LABELS, RELATION_LABELS, TONE_LABELS }
