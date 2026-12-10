// v32 小助手可以呼叫的網站工具（計畫書 2-3）：AI 要求 → 後端執行 → 結果帶回去再問。
// 網站自己的資料優先於上網：比較準、也便宜。每個結果截到 2,000 字（2-10 第 4 項），只用在這一則，不存進歷史。
// 個人資料只查得到本人的（getMyRecord 的條件一律帶 userId）；股票要有金融股市權限。
const { LIMITS } = require('./config')
const { clip, describeReading, pickNarration, isRecordId, RECORD_KINDS, savedDate } = require('./context')
const thothCards = require('../../data/thoth/cards')
const lenormandCards = require('../../data/lenormand/cards')
const { squash } = require('./knowledge')
const { NEWS_THEMES } = require('../../data/newsThemes')
const { NEWS_REGIONS, NEWS_SORTS, isNewsTheme } = require('./newsLookup')

// OpenRouter（OpenAI 相容）的 function 定義。說明要短：每次請求都會送，算輸入 token
const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'siteHelp',
      description: '查網站功能說明：某個功能在哪一頁、怎麼用、權限與每日次數。',
      parameters: { type: 'object', properties: { query: { type: 'string', description: '要查的功能或問題，例如「AI 解讀次數」' } }, required: ['query'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'lookupCard',
      description: '查一張牌的牌義與對應。deck：tarot（偉特塔羅）、lenormand（雷諾曼）、thoth（托特塔羅）。',
      parameters: {
        type: 'object',
        properties: { deck: { type: 'string', enum: ['tarot', 'lenormand', 'thoth'] }, name: { type: 'string', description: '牌名（中文或英文）' } },
        required: ['deck', 'name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'searchGuide',
      description: '用關鍵字查托特學習手冊的段落（元素尊貴、生命之樹、黃道、旬、牌陣、名詞）。',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getMyRecord',
      description: '查使用者自己的占卜紀錄（牌、分析、當時的 AI 解讀）。給 id 查那一筆；沒給 id 時查畫面上正在看的那筆，沒有就查最近一筆。section 指定想看解讀的哪一段。',
      parameters: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['tarot', 'lenormand', 'thoth'] },
          id: { type: 'string' },
          section: { type: 'string', description: '想看當時 AI 解讀的哪一段：段落小標或牌名，例如「數字與元素」' },
        },
        required: ['kind'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getStockSnapshot',
      description: '查一檔台股的最新報價摘要與技術指標（不是買賣建議）。',
      parameters: { type: 'object', properties: { code: { type: 'string', description: '台股代號，例如 2330' } }, required: ['code'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'searchNews',
      description: '查網站「財經新聞」頁上的新聞（最近 3 天，同一事件只列一則）。問新聞時先用這個，不要用你自己記得的新聞。',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '關鍵詞，空白分開，例如「聯準會 降息」；只看主題時給空字串' },
          theme: { type: 'string', enum: NEWS_THEMES.map((theme) => theme.key), description: '主題' },
          region: { type: 'string', enum: NEWS_REGIONS, description: '地區：tw 台灣、intl 國際' },
          watchedOnly: { type: 'boolean', description: '只看和使用者追蹤清單有關的' },
          sort: { type: 'string', enum: NEWS_SORTS, description: 'important 依重要性（預設，挑重點用）、latest 依時間（問最新消息用）' },
        },
        required: ['query'],
      },
    },
  },
]

const TOOL_NAMES = TOOL_DEFINITIONS.map((tool) => tool.function.name)

// strict 版（2026-12-09 協調：模型支援時加 strict，參數照 schema 產生，少一層「參數壞掉」的錯）。
// strict 的規定：每個屬性都要列在 required、不准多的屬性；原本選填的改成「可以是 null」（getMyRecord 的 id）。
// 模型或服務商不接受時，chat.js 會改用一般版重送，不會壞
function toStrict(tool) {
  const { properties, required = [] } = tool.function.parameters
  const strictProperties = {}
  for (const [key, schema] of Object.entries(properties)) {
    // 選填的改成可以是 null；有 enum 的也要把 null 放進 enum，不然 null 會被 schema 擋掉
    strictProperties[key] = required.includes(key) ? schema : { ...schema, type: [schema.type, 'null'], ...(schema.enum ? { enum: [...schema.enum, null] } : {}) }
  }
  return {
    type: 'function',
    function: {
      ...tool.function,
      strict: true,
      parameters: { type: 'object', properties: strictProperties, required: Object.keys(properties), additionalProperties: false },
    },
  }
}
const STRICT_TOOL_DEFINITIONS = TOOL_DEFINITIONS.map(toStrict)
// 只用到這些工具的回答可以放進共用快取（公開內容，2-10 第 6 項）
const PUBLIC_TOOLS = new Set(['siteHelp', 'lookupCard', 'searchGuide'])

// 畫面上回答上方顯示的「正在做什麼」
const STATUS_LABELS = {
  siteHelp: '查網站說明中',
  lookupCard: '查牌義中',
  searchGuide: '搜尋學習手冊中',
  getMyRecord: '查你的紀錄中',
  getStockSnapshot: '查股票資料中',
  searchNews: '查財經新聞中',
}

const asText = (value) => (typeof value === 'string' ? value.trim() : '')

// ---- 牌義 ----

function findLocalCard(list, name) {
  const key = squash(name)
  if (!key) return null
  return (
    list.find((card) => [card.nameZh, card.nameEn, card.slug, card.rwsName].some((value) => value && squash(value) === key)) ||
    list.find((card) => [card.nameZh, card.nameEn].some((value) => value && squash(value).includes(key))) ||
    null
  )
}

function thothCardText(card) {
  const lines = [`托特塔羅「${card.nameZh}」（${card.nameEn}）`, `關鍵詞：${(card.keywords || []).join('、')}`]
  const meaning = card.meaning || {}
  if (meaning.core) lines.push(`核心：${meaning.core}`)
  for (const [key, label] of [['love', '感情'], ['career', '工作'], ['money', '財務']]) if (meaning[key]) lines.push(`${label}：${meaning[key]}`)
  if (card.blocked?.core) lines.push(`受阻時：${card.blocked.core}`)
  if (card.correspondenceNote) lines.push(`對應：${card.correspondenceNote}`)
  return lines.join('\n')
}

function lenormandCardText(card) {
  const lines = [`雷諾曼「${card.nameZh}」（${card.nameEn}，第 ${card.id} 號）`, `關鍵詞：${(card.keywords || []).join('、')}`]
  const meaning = card.meaning || {}
  for (const [key, label] of [['core', '核心'], ['love', '感情'], ['work', '工作'], ['money', '財務'], ['health', '健康'], ['modifier', '當形容詞']]) {
    if (meaning[key]) lines.push(`${label}：${meaning[key]}`)
  }
  return lines.join('\n')
}

function tarotCardText(card) {
  const lines = [`偉特塔羅「${card.nameZh}」（${card.nameEn || ''}）`]
  if (card.keywords?.length) lines.push(`關鍵詞：${card.keywords.join('、')}`)
  if (card.summary) lines.push(card.summary)
  for (const [key, value] of Object.entries(card.sections || {})) {
    const text = Array.isArray(value) ? value.join(' ') : typeof value === 'string' ? value : ''
    if (text) lines.push(`${key}：${text}`)
  }
  return lines.join('\n')
}

/**
 * 建立這一則回答用的工具執行器。
 * deps：
 *   knowledge（createKnowledge）、findTarotCard(name) → 卡片或 null
 *   records[kind](userId, id|null) → reading（含 narration 文字）或 null；id 為 null 時回最近一筆
 *   market.getStockCard(code)、canUseStock(user)
 * contextRecord：畫面脈絡附的紀錄 { kind, id }（getMyRecord 沒給 id 時用）
 */
function createToolRunner({ deps, userId, user, contextRecord = null }) {
  const handlers = {
    async siteHelp({ query }) {
      const found = deps.knowledge.searchSiteHelp(asText(query))
      if (!found.length) return '功能說明裡找不到相關的內容。'
      return found.map((section) => `## ${section.title}\n${section.body}`).join('\n\n')
    },

    async lookupCard({ deck, name }) {
      const cardName = asText(name)
      if (!cardName) return '請給牌名。'
      if (deck === 'thoth') {
        const card = findLocalCard(thothCards.cards, cardName)
        return card ? thothCardText(card) : `托特塔羅找不到「${cardName}」這張牌。`
      }
      if (deck === 'lenormand') {
        const card = findLocalCard(lenormandCards.cards, cardName)
        return card ? lenormandCardText(card) : `雷諾曼找不到「${cardName}」這張牌。`
      }
      if (deck === 'tarot') {
        const card = deps.findTarotCard ? await deps.findTarotCard(cardName) : null
        return card ? tarotCardText(card) : `偉特塔羅找不到「${cardName}」這張牌。`
      }
      return 'deck 要是 tarot、lenormand 或 thoth。'
    },

    async searchGuide({ query }) {
      const found = deps.knowledge.searchGuide(asText(query))
      if (!found.length) return '學習手冊裡找不到相關的段落。'
      return found.map((section) => `## ${section.chapterTitle}・${section.title}\n${clip(section.body, 700)}`).join('\n\n')
    },

    async getMyRecord({ kind, id, section }) {
      if (!RECORD_KINDS.includes(kind) || !deps.records?.[kind]) return 'kind 要是 tarot、lenormand 或 thoth。'
      let recordId = null
      if (id !== undefined && id !== null && id !== '') {
        if (!isRecordId(id)) return '紀錄 id 格式不正確。'
        recordId = id
      } else if (contextRecord?.kind === kind) {
        recordId = contextRecord.id
      }
      const reading = await deps.records[kind](userId, recordId)
      if (!reading) return recordId ? '找不到這筆紀錄（只查得到你自己的）。' : '你還沒有這種紀錄。'
      // 解讀優先（S6：10 張以上的牌陣，牌與分析 1.0～1.3k 字＋解讀約 4k 會超過上限，原本切掉的是解讀的尾段）：
      // 解讀先算（給了 section 就優先放那一段，上限 narrationChars），牌與分析用剩下的額度，至少留 600 字
      const narration = reading.narrationText ? pickNarration(reading.narrationText, { question: asText(section), title: '當時的 AI 解讀' }) : '這筆紀錄沒有存 AI 解讀。'
      const head = [describeReading(reading, { title: '紀錄' })]
      if (reading.createdAt) head.push(`保存時間：${savedDate(reading.createdAt)}`)
      const room = Math.max(600, LIMITS.recordToolChars - narration.length - 40)
      return [clip(head.join('\n'), room), narration].join('\n')
    },

    async getStockSnapshot({ code }) {
      const value = asText(code).toUpperCase()
      if (!/^\d{4,6}[A-Z]?$/.test(value)) return '台股代號格式不正確（例如 2330）。'
      if (!deps.canUseStock?.(user)) return '這個帳號沒有金融股市權限，查不到股票資料；可以請管理者開通。'
      if (!deps.market?.getStockCard) return '股票資料暫時無法使用。'
      const card = await deps.market.getStockCard(value)
      if (!card) return '找不到這檔台股，或行情暫時取不到。'
      return formatStockCard(card)
    },

    // 財經新聞頁的新聞（2026-12-10：回答先看頁面）。和分頁同一份資料，要有金融股市權限
    async searchNews({ query, theme, region, watchedOnly, sort }) {
      if (!deps.canUseStock?.(user)) return '這個帳號沒有金融股市權限，看不到財經新聞頁；可以請管理者開通。'
      if (!deps.news?.search) return '財經新聞暫時無法使用。'
      if (theme !== undefined && theme !== null && theme !== '' && !isNewsTheme(theme)) return `theme 要是 ${NEWS_THEMES.map((item) => item.key).join('、')} 其中之一。`
      return deps.news.search({
        userId,
        query: asText(query),
        theme: isNewsTheme(theme) ? theme : null,
        region: NEWS_REGIONS.includes(region) ? region : 'all',
        watchedOnly: watchedOnly === true,
        sort: NEWS_SORTS.includes(sort) ? sort : 'important',
      })
    },
  }

  // 回傳 { name, content }；參數壞掉、工具不存在、執行失敗都回文字給 AI，不中斷回答
  async function execute(name, rawArguments) {
    // 只認自己的工具（AI 給 constructor、toString 這類名稱時不會碰到原型鏈）
    if (!Object.hasOwn(handlers, name)) return `沒有「${String(name).slice(0, 40)}」這個工具。`
    let args = {}
    try {
      args = rawArguments ? JSON.parse(rawArguments) : {}
      if (!args || typeof args !== 'object' || Array.isArray(args)) args = {}
    } catch {
      return '工具參數不是正確的 JSON。'
    }
    try {
      return clip(await handlers[name](args), name === 'getMyRecord' ? LIMITS.recordToolChars : LIMITS.toolResultChars)
    } catch (error) {
      console.error(`小助手工具 ${name} 失敗：`, error.message)
      return '這個工具暫時查不到資料。'
    }
  }

  return { execute }
}

// 股票卡片：只挑報價與指標，不帶 K 線
function formatStockCard(card) {
  const target = card.target || {}
  const lines = [`${target.name || ''}（${target.code || ''}）`]
  const summary = card.summary || {}
  for (const [key, value] of Object.entries(summary)) {
    if (value === null || value === undefined || typeof value === 'object') continue
    lines.push(`${key}：${value}`)
  }
  if (card.analysis) lines.push(`分析：${JSON.stringify(card.analysis)}`)
  return lines.join('\n')
}

module.exports = { TOOL_DEFINITIONS, STRICT_TOOL_DEFINITIONS, TOOL_NAMES, PUBLIC_TOOLS, STATUS_LABELS, createToolRunner, findLocalCard, formatStockCard }
