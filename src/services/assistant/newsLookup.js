// v32 小助手看「財經新聞」頁（2026-12-10 使用者：「AI的回答應該優先檢視當前頁面」）。
// 起因：在財經新聞頁問「今天有什麼大新聞」，前端只送 page: 'market'，AI 看不到頁面上那 187 則新聞，
// 只能憑自己記得的回答，混進政治新聞還附上別的網站連結。
// 這裡用和財經新聞分頁同一份資料（最近 3 天、同一事件只算一則、不含觀測站公告的轉貼）：
//   overview：畫面脈絡（篩選、總數、各主題則數、最新 15 則、正在看的那則）
//   search：searchNews 工具（關鍵詞、主題、地區、只看與我追蹤相關）
//   citationsIn：回答提到的頁面新聞 → 來源連結（不是上網查到的）
// 新聞列表快取 1 分鐘：同一則回答裡畫面脈絡與工具會讀好幾次
const { NEWS_THEMES } = require('../../data/newsThemes')
const { clusterNews, isMopsRepost } = require('../market/financeNews')
const { watchMatchers } = require('../market/newsDigest')
const { dateTimeFormat } = require('../../lib/intlFormat')
const { squash } = require('./knowledge')

const NEWS_REGIONS = ['all', 'tw', 'intl']
const REGION_LABELS = { all: '全部', tw: '台灣', intl: '國際' }
const THEME_LABELS = new Map(NEWS_THEMES.map((theme) => [theme.key, theme.label]))
const LATEST_COUNT = 15
const SEARCH_LIMIT = 8
const SEARCH_MAX = 15
// 回答裡出現新聞標題開頭的 14 個字（去掉標點）才算引用那則。AI 常只寫標題的前半（「聯準會主席暗示明年放慢降息步調」），
// 要求整個標題會漏掉；但 2026-12-10 抽查真實新聞 132 則，前 14 字相同的有 4 組（「鉅亨速報 - Factset 最新調查：…」
// 「營收速報 - 2026年12月10日台股…」），這些標題要多比到彼此分得開為止（citeHeads）
const CITE_PREFIX = 14
// 和系統提示「最多列 8 則」一致（2026-12-10 真實 AI 驗證：問 AI／半導體列了 13 則，連結只附得上 6 則）
const CITE_MAX = 8

// 每則新聞要比對的開頭：預設 14 字；和別則（不同標題）的開頭一樣時，加長到分得開為止
function citeHeads(items) {
  const titles = items.map((item) => squash(item.title))
  return items.map((item, index) => {
    const title = titles[index]
    let size = Math.min(CITE_PREFIX, title.length)
    while (size < title.length && titles.some((other, j) => j !== index && other !== title && other.startsWith(title.slice(0, size)))) size++
    return { item, title, head: title.slice(0, size) }
  })
}

const isNewsTheme = (key) => typeof key === 'string' && THEME_LABELS.has(key)

// 「12/10（三）08:30」：給 AI 的時間一律寫出星期，不讓它自己推算（heuristic-check 第 6 節）
const timeParts = () =>
  dateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', weekday: 'narrow', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
function newsTime(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const parts = Object.fromEntries(timeParts().formatToParts(date).map((part) => [part.type, part.value]))
  return `${parts.month}/${parts.day}（${parts.weekday}）${parts.hour}:${parts.minute}`
}

const oneLine = (text, max) => {
  const value = String(text || '').replace(/\s+/g, ' ').trim()
  return value.length > max ? `${value.slice(0, max)}…` : value
}
const themeText = (item) => (item.themes || []).map((key) => THEME_LABELS.get(key)).filter(Boolean).join('、')
const line = (item) => `- ${oneLine(item.title, 80)}｜${item.sourceLabel || item.source || ''}｜${newsTime(item.publishedAt)}${themeText(item) ? `｜${themeText(item)}` : ''}`

/**
 * financeNews：createFinanceNewsSync 的結果（list）；MarketWatch：只看與我追蹤相關時讀追蹤清單
 * listDays、listLimit：和財經新聞分頁一樣（routes/financeNews.js 的 LIST_DAYS、LIST_LIMIT）
 */
function createNewsLookup({ financeNews, MarketWatch = null, listDays = 3, listLimit = 200, now = () => Date.now(), ttl = 60_000 }) {
  let cache = null

  // 同一事件只留一則（群裡最新的），觀測站公告的轉貼不給 AI（多半是小型股的月營收、董事會決議）
  function events() {
    if (!cache || now() - cache.at > ttl) {
      const promise = Promise.resolve(financeNews.list({ days: listDays, limit: listLimit })).then((items) =>
        clusterNews((items || []).filter((item) => !isMopsRepost(item)))
          .filter((item) => item.clusterId === item.id)
          .map(({ clusterId, digestTone, digestVersion, ...item }) => item),
      )
      cache = { at: now(), promise }
      promise.catch(() => {
        if (cache?.promise === promise) cache = null
      })
    }
    return cache.promise
  }

  async function matchersOf(userId) {
    if (!MarketWatch || !userId) return []
    return watchMatchers((await MarketWatch.find({ user: userId })) || [])
  }

  async function filtered({ userId, region = 'all', theme = null, watchedOnly = false }) {
    let items = await events()
    if (region && region !== 'all') items = items.filter((item) => item.region === region)
    if (theme) items = items.filter((item) => (item.themes || []).includes(theme))
    if (watchedOnly) {
      const matchers = await matchersOf(userId)
      items = items.filter((item) => {
        const mentions = new Set(item.mentions || [])
        const text = `${item.title} ${item.summary || ''}`
        return matchers.some((matcher) => mentions.has(matcher.key) || matcher.test(text))
      })
    }
    return items
  }

  /** 畫面脈絡：使用者正在看的財經新聞頁 */
  async function overview({ userId, region = 'all', theme = null, watchedOnly = false, openedId = null }) {
    const items = await filtered({ userId, region, theme, watchedOnly })
    const filters = [`地區：${REGION_LABELS[region] || '全部'}`, `主題：${theme ? THEME_LABELS.get(theme) : '全部'}`]
    if (watchedOnly) filters.push('只看與我追蹤相關')
    const lines = ['### 財經新聞頁（使用者正在看的新聞列表）', `- 篩選：${filters.join('、')}`]
    lines.push(`- 最近 ${listDays} 天共 ${items.length} 則（同一事件只算一則）${items.length ? `，最新一則是 ${newsTime(items[0].publishedAt)}` : ''}`)
    const counts = new Map()
    for (const item of items) for (const key of item.themes || []) counts.set(key, (counts.get(key) || 0) + 1)
    const byTheme = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([key, count]) => `${THEME_LABELS.get(key) || key} ${count}`)
    if (byTheme.length) lines.push(`- 各主題則數：${byTheme.join('、')}`)
    if (openedId) {
      const opened = (await events()).find((item) => item.id === openedId)
      if (opened) lines.push('#### 使用者打開的這則新聞', line(opened), `  摘要：${oneLine(opened.summary, 300) || '（沒有摘要）'}`)
    }
    if (items.length) {
      lines.push(`#### 最新 ${Math.min(LATEST_COUNT, items.length)} 則（新的在前；標題｜來源｜時間｜主題）`, ...items.slice(0, LATEST_COUNT).map(line))
      if (items.length > LATEST_COUNT) lines.push(`其他 ${items.length - LATEST_COUNT} 則用 searchNews 依關鍵詞或主題查。`)
    } else {
      lines.push('這個篩選目前沒有新聞。')
    }
    return lines.join('\n')
  }

  /** searchNews 工具：關鍵詞（空白分開、全部都要出現在標題或摘要）、主題、地區 */
  async function search({ userId, query = '', theme = null, region = 'all', watchedOnly = false, limit = SEARCH_LIMIT }) {
    const terms = String(query || '')
      .slice(0, 100)
      .split(/\s+/)
      .map(squash)
      .filter(Boolean)
      .slice(0, 5)
    let items = await filtered({ userId, region, theme, watchedOnly })
    if (terms.length) items = items.filter((item) => terms.every((term) => squash(`${item.title} ${item.summary || ''}`).includes(term)))
    if (!items.length) return `財經新聞頁最近 ${listDays} 天沒有符合的新聞。`
    const shown = items.slice(0, Math.min(SEARCH_MAX, Math.max(1, Number.isInteger(limit) ? limit : SEARCH_LIMIT)))
    const lines = [`財經新聞頁符合的有 ${items.length} 則${items.length > shown.length ? `，列出最新 ${shown.length} 則` : ''}：`]
    for (const item of shown) lines.push(line(item), `  摘要：${oneLine(item.summary, 120) || '（沒有摘要）'}`)
    return lines.join('\n')
  }

  /** 回答裡提到的頁面新聞（標題開頭的一段出現在回答裡，見 citeHeads）→ 來源連結 */
  async function citationsIn(answer) {
    const text = squash(answer)
    if (!text) return []
    const found = []
    const seenTitles = new Set()
    for (const { item, title, head } of citeHeads(await events())) {
      if (!/^https?:\/\//.test(item.url || '')) continue
      // 同一個標題（不同來源轉載）只附一次
      const at = head.length < 8 || seenTitles.has(title) ? -1 : text.indexOf(head)
      if (at < 0) continue
      seenTitles.add(title)
      found.push({ at, title: oneLine(item.title, 200), url: item.url })
    }
    // 照回答裡出現的順序（不是新聞列表的順序），超過上限的從後面截掉
    return found
      .sort((a, b) => a.at - b.at)
      .slice(0, CITE_MAX)
      .map(({ title, url }) => ({ title, url }))
  }

  return { overview, search, citationsIn }
}

module.exports = { createNewsLookup, NEWS_REGIONS, isNewsTheme, newsTime }
