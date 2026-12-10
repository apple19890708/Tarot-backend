// v32 小助手的畫面脈絡（計畫書 2-2）：前端只送「在哪一頁、看哪一筆」的定位，後端依 id 自己查資料組成文字。
// 不信任前端資料（CLAUDE.md）：紀錄只查屬於本人的、牌與分析由後端重算；前端送的標籤只存給歷史頁看，不送給 AI。
// 查不到（別人的紀錄、不存在的 id、沒有股市權限）就當成沒附，不報錯：使用者照樣可以問。
const { LIMITS } = require('./config')
const { CHAPTERS } = require('../../models/GuideNote')
const { buildGuideReadings } = require('../thoth/guideReadings')
const { NEWS_REGIONS, isNewsTheme } = require('./newsLookup')
const thothReading = require('../thoth/reading')
const lenormandReading = require('../lenormand/reading')
const { cardBySlug: thothCardBySlug } = require('../../data/thoth/cards')
const { PLANETS } = require('../../data/thoth/astrology')
const { skyAt, isSupportedDate } = require('../../lib/astro/sky')
const { squash } = require('./knowledge')
const { formatTaipeiDate } = require('../clock')

// 前端路由名稱 → 給 AI 看的頁面名稱（白名單外的當成沒有）
const PAGE_LABELS = Object.freeze({
  home: '塔羅占卜',
  history: '塔羅紀錄',
  calendar: '占卜月曆',
  journal: '日記',
  'stock-journal': '股票日記',
  market: '股市追蹤',
  'market-records': '股市分析紀錄',
  lenormand: '雷諾曼占卜',
  'lenormand-records': '雷諾曼紀錄',
  thoth: '托特塔羅',
  'thoth-records': '托特紀錄',
  'thoth-guide': '托特學習手冊（目錄）',
  'thoth-guide-chapter': '托特學習手冊',
  account: '帳號設定',
  assistant: 'AI 小助手的所有聊天室',
  privacy: '隱私權政策',
})

const RECORD_KINDS = ['tarot', 'lenormand', 'thoth']
const DRAW_KINDS = ['thoth', 'lenormand']
// 剛抽的結果存進訊息時留下的原始欄位（同 /readings/manual 的 body）
// 存進 contextRefs 的剛抽結果：只存該牌組驗證過的欄位（審查：雷諾曼的 birthDecan、托特的 significator 沒人驗證，原本照存可以灌進任意 JSON）
const DRAW_KIND_FIELDS = { thoth: ['birthDecan', 'birthDecanAlt'], lenormand: ['significator'] }
// 前端字串不收的字元：控制字元與雙向覆寫（N9：U+202E 這類可以讓文字在畫面上倒著顯示、偽裝內容）。標題、畫面標籤共用
const TEXT_STRIP = /[\u0000-\u001f\u007f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g
const RECORD_LABELS = { tarot: '塔羅紀錄', lenormand: '雷諾曼紀錄', thoth: '托特紀錄' }
const isRecordId = (id) => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id)
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/

// 紀錄的保存日期用台灣時間、附星期（toISOString 是 UTC：台灣凌晨 0～8 點存的會差一天）
const savedDate = (value) => formatTaipeiDate(new Date(value))

const clip = (text, max) => {
  const value = String(text || '')
  return value.length > max ? `${value.slice(0, max)}…（以下省略）` : value
}
// 使用者輸入的文字放進提示前：壓成一行、去掉角括號，不能用換行偽造段落
const oneLine = (text, max = 200) => clip(String(text || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim(), max)

/**
 * 驗證 body.context。回傳 { value, dropped }（value 為 null＝沒附）或 { error }
 * value：{ page, label, refs: { guide?, record?, stock?, draw? } }
 * 2026-12-09 協調（介面 D）：refs 裡格式錯的那一項（例如紀錄 id 不是 24 位 hex、牌號不對）當成沒附，
 * 不回 400，讓訊息照樣送得出去；dropped 列出丟掉的項目（只給 log 與測試）。context 不是物件、標籤太長這類真的錯誤照舊回錯誤。
 */
function parseContext(raw) {
  if (raw === undefined || raw === null) return { value: null }
  if (!isPlainObject(raw)) return { error: 'context 格式不正確。' }
  const page = typeof raw.page === 'string' && Object.hasOwn(PAGE_LABELS, raw.page) ? raw.page : null
  let label = ''
  if (raw.label !== undefined && raw.label !== null) {
    if (typeof raw.label !== 'string' || raw.label.length > 60) return { error: '畫面標籤最多 60 字。' }
    label = raw.label.replace(TEXT_STRIP, '').trim()
  }
  const refs = {}
  const dropped = []
  const input = raw.refs === undefined || raw.refs === null ? {} : raw.refs
  if (!isPlainObject(input)) return { value: { page, label, refs }, dropped: ['refs'] }
  const present = (value) => value !== undefined && value !== null

  if (present(input.guide)) {
    const { chapter, section } = isPlainObject(input.guide) ? input.guide : {}
    const sectionOk = !present(section) || (typeof section === 'string' && /^[a-z0-9-]{1,60}$/.test(section))
    if (CHAPTERS.thoth.includes(chapter) && sectionOk) refs.guide = { chapter, section: section || null }
    else dropped.push('guide')
  }
  if (present(input.record)) {
    if (isPlainObject(input.record) && RECORD_KINDS.includes(input.record.kind) && isRecordId(input.record.id)) refs.record = { kind: input.record.kind, id: input.record.id }
    else dropped.push('record')
  }
  if (present(input.stock)) {
    if (isPlainObject(input.stock) && typeof input.stock.code === 'string' && /^\d{4,6}[A-Z]?$/.test(input.stock.code)) refs.stock = { code: input.stock.code }
    else dropped.push('stock')
  }
  if (present(input.draw)) {
    const draw = parseDraw(input.draw)
    if (draw.error) dropped.push('draw')
    else refs.draw = draw.value
  }
  if (present(input.news)) {
    const news = parseNews(input.news)
    if (news) refs.news = news
    else dropped.push('news')
  }
  return { value: { page, label, refs }, dropped }
}

// 存進使用者訊息的 contextRefs（介面 B）：重新產生、上網查時用它重新 resolveContext。
// 只存定位（id、代號、牌號），不存標籤以外的前端文字；剛抽的結果存原本的欄位，讀回來時照樣再驗證一次
function storedRefs(context) {
  const refs = context?.refs || {}
  const stored = {}
  if (refs.guide) stored.guide = { ...refs.guide }
  if (refs.record) stored.record = { ...refs.record }
  if (refs.stock) stored.stock = { ...refs.stock }
  if (refs.draw?.raw) stored.draw = { ...refs.draw.raw }
  if (refs.news) stored.news = { ...refs.news }
  return Object.keys(stored).length ? stored : null
}

// 財經新聞頁（2026-12-10）：{ region, theme, watchedOnly, openedId }，只收白名單的值；格式錯回 null（當成沒附）
function parseNews(raw) {
  if (!isPlainObject(raw)) return null
  const region = raw.region === undefined || raw.region === null ? 'all' : raw.region
  if (!NEWS_REGIONS.includes(region)) return null
  const theme = raw.theme === undefined || raw.theme === null || raw.theme === '' ? null : raw.theme
  if (theme !== null && !isNewsTheme(theme)) return null
  if (raw.watchedOnly !== undefined && raw.watchedOnly !== null && typeof raw.watchedOnly !== 'boolean') return null
  const openedId = raw.openedId === undefined || raw.openedId === null || raw.openedId === '' ? null : raw.openedId
  if (openedId !== null && !isRecordId(openedId)) return null
  return { region, theme, watchedOnly: raw.watchedOnly === true, openedId }
}

// 讀回存下的 contextRefs（舊訊息沒有這個欄位＝沒附）。頁面另外存在 contextPage
function contextFromStored(stored, page = null) {
  if (!isPlainObject(stored) && !page) return null
  const parsed = parseContext({ page: page || undefined, refs: isPlainObject(stored) ? stored : {} })
  return parsed.value || null
}

// 還沒保存的托特或雷諾曼結果：和該牌組 /readings/manual 同樣的欄位，依牌號重算（不收前端的分析）
function parseDraw(raw) {
  if (!isPlainObject(raw) || !DRAW_KINDS.includes(raw.kind)) return { error: '占卜結果的格式不正確。' }
  const service = raw.kind === 'thoth' ? thothReading : lenormandReading
  const common = service.validateCommon(raw)
  if (common.error) return { error: common.error }
  const checked = service.validateCardIds(raw.cards, common.spread)
  if (checked.error) return { error: checked.error }
  let at = null
  if (raw.kind === 'thoth') {
    if (raw.at !== undefined && raw.at !== null) {
      const date = typeof raw.at === 'string' && ISO_DATETIME.test(raw.at) ? new Date(raw.at) : null
      if (!date || Number.isNaN(date.getTime()) || !isSupportedDate(date)) return { error: '占卜結果的時間格式不正確。' }
      at = date
    }
  }
  const keep = { kind: raw.kind, spreadKey: common.spread.key, cards: checked.cardIds }
  if (common.question) keep.question = common.question
  if (common.domain) keep.domain = common.domain
  for (const field of DRAW_KIND_FIELDS[raw.kind]) if (typeof raw[field] === 'string' || typeof raw[field] === 'number') keep[field] = raw[field]
  if (at) keep.at = at.toISOString()
  return { value: { kind: raw.kind, common, cardIds: checked.cardIds, at, raw: keep } }
}

// ---- 把一次占卜結果寫成精簡的文字（不放牌義全文：需要時 AI 用 lookupCard 查）----

const ORIENTATION = { upright: '正位', reversed: '逆位' }
// 托特的元素尊貴（thoth/formatter.js 的 STATE_LABELS）
const DIGNITY = { well: '發揮得好', blocked: '受阻', mixed: '拉扯', mediator: '調停', neutral: '中性' }

function cardName(entry) {
  const card = entry.card || {}
  const name = card.nameZh || card.name || card.nameEn || '（未知的牌）'
  const orientation = ORIENTATION[entry.orientation || card.orientation] || ''
  const dignity = typeof entry.dignity === 'string' && DIGNITY[entry.dignity] ? `元素尊貴：${DIGNITY[entry.dignity]}` : ''
  const extra = [orientation, dignity].filter(Boolean).join('，')
  const position = entry.position?.label || entry.position?.name
  return `- ${position ? `${position}：` : ''}${name}${extra ? `（${extra}）` : ''}`
}

function skyText(sky) {
  if (!sky?.sun) return []
  const decan = thothCardBySlug.get(sky.sun.decanCard)
  const planet = (key) => PLANETS[key]?.zh || key
  const lines = [`- 今日旬牌：${decan ? decan.nameZh : sky.sun.decanCard}`]
  if (sky.moonPhase?.zh) lines.push(`- 月相：${sky.moonPhase.zh}`)
  lines.push(`- 逆行：${sky.retrograde?.length ? sky.retrograde.map(planet).join('、') : '沒有'}`)
  if (sky.stationary?.length) lines.push(`- 停滯：${sky.stationary.map(planet).join('、')}`)
  return lines
}

/** 一次占卜（塔羅、雷諾曼、托特的 reading 物件）寫成給 AI 看的精簡文字 */
function describeReading(reading, { title = '占卜結果' } = {}) {
  const lines = [`### ${title}`]
  if (reading.question !== undefined) lines.push(`- 問題：${oneLine(reading.question) || '（沒有寫問題）'}`)
  if (reading.spread?.name) lines.push(`- 牌陣：${reading.spread.name}`)
  lines.push('#### 牌', ...(reading.cards || []).map(cardName))
  if (reading.sky) lines.push('#### 今日星空', ...skyText(reading.sky))
  const sections = reading.text?.sections || []
  if (sections.length) {
    lines.push('#### 畫面上的分析標示')
    for (const section of sections) lines.push(`- ${section.title}：${(section.lines || []).join(' ')}`)
  } else if (reading.overview) {
    lines.push(`- 牌面概要：${reading.overview}`)
  }
  return lines.join('\n')
}

// ---- 當時的 AI 解讀：依問題挑段落（2026-12-09 使用者：「我有附上這頁紀錄的話，他應該要針對內容回答我的問題」）----

// 解讀是 Markdown，用小標（# 到 ####，各 AI 的層級不一定）分段；第一個小標前的文字當成「開頭」
function splitNarration(text) {
  const sections = []
  let current = { title: '', lines: [] }
  for (const line of String(text || '').replace(/\r\n/g, '\n').split('\n')) {
    const heading = /^#{1,4}\s+(.+?)\s*$/.exec(line)
    if (heading) {
      if (current.title || current.lines.join('').trim()) sections.push(current)
      current = { title: heading[1].replace(/[*_]/g, '').trim(), lines: [] }
    } else {
      current.lines.push(line)
    }
  }
  if (current.title || current.lines.join('').trim()) sections.push(current)
  return sections
    .map((section) => ({ title: section.title || '開頭', body: section.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() }))
    .filter((section) => section.body || section.title !== '開頭')
}

// 小標拆成可比對的詞（「風：想法——寶劍二」→ 風、想法、寶劍二），一個字的不比（太容易誤中）
function headingTerms(title) {
  const whole = squash(title)
  const parts = String(title)
    .split(/[\s:：、，,。（）()「」—–\-/]+/)
    .map(squash)
    .filter((part) => part.length >= 2)
  return [...new Set([whole, ...parts].filter((part) => part.length >= 2))]
}

/** 問題提到的段落（比對小標；問題裡出現小標或小標的一部分，例如「數字與元素」「寶劍二」） */
function matchNarrationSections(sections, question) {
  const key = squash(question)
  if (!key) return []
  return sections.filter((section) => headingTerms(section.title).some((term) => key.includes(term)))
}

/**
 * 把當時的 AI 解讀放進給 AI 的內容：
 *   - 全文放得下（≤ budget）就放全文
 *   - 放不下：先列出全部小標；問題提到的段落放全文，再放開頭（通常是結論），其餘依序放到上限；
 *     沒放的段落列出小標，告訴 AI 可以用 getMyRecord 的 section 查
 * 回傳文字（沒有解讀時回空字串）
 */
function pickNarration(text, { question = '', budget = LIMITS.narrationChars, title = '當時的 AI 解讀', sourceNote = '' } = {}) {
  const sections = splitNarration(text)
  if (!sections.length) return ''
  const render = (section) => `##### ${section.title}\n${section.body}`
  const header = [`#### ${title}${sourceNote ? `（${sourceNote}）` : ''}`]
  const full = sections.map(render).join('\n\n')
  // 標頭、段落清單、省略說明都算在 budget 裡（N13：原本只算段落，實際會超出一兩百字）
  if (header[0].length + 1 + full.length <= budget) return [...header, full].join('\n')

  header.push(`段落：${sections.map((section) => section.title).join('、')}`)
  const matched = matchNarrationSections(sections, question)
  const order = [...matched, sections[0], ...sections].filter((section, index, list) => list.indexOf(section) === index)
  const chosen = new Map()
  // 先扣掉標頭與段落清單，再預留「沒有放全文的段落」那一行
  const omittedNoteRoom = 60 + sections.reduce((sum, section) => sum + section.title.length + 1, 0)
  let left = budget - header.join('\n').length - 1 - omittedNoteRoom
  for (const section of order) {
    const block = render(section)
    const important = matched.includes(section) || section === sections[0]
    if (block.length <= left) {
      chosen.set(section, block)
      left -= block.length + 2
    } else if (important && left > 200) {
      // 問題問的那段（或開頭）太長：截到剩下的額度，不整段丟掉
      chosen.set(section, `${clip(block, left - 20)}\n（這段後面還有，沒有放進來）`)
      left = 0
    }
    if (left <= 200) break
  }
  const included = sections.filter((section) => chosen.has(section))
  const omitted = sections.filter((section) => !chosen.has(section))
  const lines = [...header, included.map((section) => chosen.get(section)).join('\n\n')]
  if (omitted.length) lines.push(`（沒有放全文的段落：${omitted.map((section) => section.title).join('、')}。需要時用 getMyRecord 的 section 查）`)
  return lines.join('\n')
}

// ---- 解析畫面脈絡 ----

/**
 * deps：
 *   records[kind](userId, id) → reading 或 null（只查本人的；在 server.js／測試注入）
 *   market.getStockCard(code) → 卡片或 null；canUseStock(user) → boolean
 *   knowledge：createKnowledge() 的結果（學習手冊章節）
 * 回傳 { text, label, cacheScope, record }：
 *   text：給 AI 的內容（≤ LIMITS.contextChars）；cacheScope：公開內容的位置字串（可共用快取），牽涉個人資料時為 null
 */
// 共用快取的範圍：只看畫面脈絡的種類，不必查資料（路由在檢查次數前就要知道）。
// 附了紀錄、剛抽的結果或股票（股價會變）＝牽涉個人或會變的資料，回 null（不共用）
function cacheScopeOf(context) {
  if (!context) return 'none'
  const { guide, record, stock, draw, news } = context.refs || {}
  // 新聞每幾分鐘就變，也不共用
  if (record || draw || stock || news) return null
  const scope = [context.page || '-']
  if (guide) scope.push(`guide:${guide.chapter}:${guide.section || ''}`)
  return scope.join('|')
}

async function resolveContext(context, { userId, user, deps, question = '' }) {
  if (!context) return { text: '', label: '', cacheScope: 'none', record: null }
  const parts = []
  // 當時的 AI 解讀（紀錄）或範例解讀（手冊案例）：另外算上限，不和上面的牌、分析搶 contextChars
  let narration = ''
  let personal = false
  let record = null
  const scope = [context.page || '-']
  if (context.page) parts.push(`頁面：${PAGE_LABELS[context.page]}`)
  const { guide, record: recordRef, stock, draw, news } = context.refs || {}

  if (guide) {
    const number = CHAPTERS.thoth.indexOf(guide.chapter)
    const sections = deps.knowledge?.guideSections(guide.chapter) || []
    const chapterTitle = sections[0]?.chapterTitle || `第 ${number} 章`
    parts.push(`學習手冊：${chapterTitle}`)
    scope.push(`guide:${guide.chapter}:${guide.section || ''}`)
    if (guide.chapter === 'ai-readings' && guide.section) {
      const found = guideReadingByKey().get(guide.section)
      if (found) {
        parts.push(describeReading(found.reading, { title: `正在看的案例：${found.title}` }))
        narration = pickNarration(found.narrationText, { question, title: '這個案例的範例解讀', sourceNote: '網站撰寫的示範' })
      }
    } else if (guide.section) {
      parts.push(`段落：${guide.section}`)
    }
  }

  if (recordRef && deps.records?.[recordRef.kind]) {
    personal = true
    const reading = await deps.records[recordRef.kind](userId, recordRef.id).catch((error) => {
      console.error('小助手查紀錄失敗：', error.message)
      return null
    })
    if (reading) {
      record = recordRef
      parts.push(describeReading(reading, { title: `正在看的${RECORD_LABELS[recordRef.kind]}` }))
      if (reading.createdAt) parts.push(`- 保存時間：${savedDate(reading.createdAt)}`)
      narration = reading.narrationText ? pickNarration(reading.narrationText, { question, title: '這筆紀錄當時的 AI 解讀' }) : '- 這筆紀錄沒有存 AI 解讀。'
    }
  }

  if (draw) {
    personal = true
    const reading = buildDraw(draw, deps.now ? deps.now() : new Date())
    if (reading) parts.push(describeReading(reading, { title: `剛抽的${draw.kind === 'thoth' ? '托特塔羅' : '雷諾曼'}結果（還沒保存）` }))
  }

  if (stock) {
    // 股價會變，不共用快取
    personal = true
    if (deps.canUseStock?.(user) && (deps.market?.resolveTarget || deps.market?.getStockCard)) {
      // 只要名稱：用本機的股票清單（resolveTarget），不抓日 K 與分析（N7：getStockCard 很重）；要行情時 AI 用 getStockSnapshot
      const target = deps.market.resolveTarget
        ? await Promise.resolve(deps.market.resolveTarget(stock.code, 'tw')).catch(() => null)
        : (await Promise.resolve(deps.market.getStockCard(stock.code)).catch(() => null))?.target
      const name = target && target.code === stock.code ? target.name : ''
      parts.push(name ? `正在看的股票：${name}（${stock.code}）` : `正在看的股票代號：${stock.code}`)
    }
  }

  // 財經新聞頁：和分頁同一份新聞（要有金融股市權限）。另外算上限，不和頁面其他內容搶 contextChars
  let newsText = ''
  if (news) {
    personal = true
    if (deps.canUseStock?.(user) && deps.news?.overview) {
      newsText = clip(await Promise.resolve(deps.news.overview({ userId, ...news })).catch((error) => {
        console.error('小助手讀財經新聞失敗：', error.message)
        return '財經新聞暫時讀不到。'
      }), LIMITS.newsContextChars)
    }
  }

  return {
    text: [clip(parts.join('\n'), LIMITS.contextChars), newsText, narration].filter(Boolean).join('\n'),
    label: context.label || '',
    cacheScope: personal ? null : cacheScopeOf(context) ?? scope.join('|'),
    record,
  }
}

function buildDraw(draw, now) {
  try {
    if (draw.kind === 'thoth') {
      return thothReading.buildThothReading({ mode: 'manual', ...draw.common, cardIds: draw.cardIds, sky: skyAt(draw.at || now) })
    }
    return lenormandReading.buildLenormandReading({ mode: 'manual', ...draw.common, cardIds: draw.cardIds })
  } catch (error) {
    console.error('小助手重算占卜結果失敗：', error.message)
    return null
  }
}

// 學習手冊第 7 章的案例（buildGuideReadings 的結果），第一次用到才組，之後共用
let guideReadingMap = null
function guideReadingByKey() {
  if (!guideReadingMap) {
    guideReadingMap = new Map(
      buildGuideReadings().readings.map((item) => [item.key, { reading: item.reading, title: oneLine(item.reading.question, 60), narrationText: item.narration?.text || '' }]),
    )
  }
  return guideReadingMap
}

module.exports = {
  PAGE_LABELS,
  RECORD_KINDS,
  parseContext,
  storedRefs,
  TEXT_STRIP,
  contextFromStored,
  resolveContext,
  cacheScopeOf,
  describeReading,
  splitNarration,
  matchNarrationSections,
  pickNarration,
  clip,
  oneLine,
  savedDate,
  isRecordId,
}
