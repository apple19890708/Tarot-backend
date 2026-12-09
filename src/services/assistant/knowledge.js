// v32 小助手的網站知識（不呼叫 AI）：
//   - 功能說明 src/data/assistant/siteHelp.md（siteHelp 工具查）
//   - 學習手冊 src/data/guideContent/*.md（searchGuide 工具查；由 scripts/syncGuideContent.js 從前端複製，D9）
//   - 快速提問與名詞小辭典的固定答案 src/data/assistant/quickAnswers.js（D11：不扣次數、不花錢）
// 全部在建立 router 時載入並檢查格式，檔案缺了或格式錯，部署啟動時就失敗（同 guideReadings 的作法）。
// 記憶體：手冊全文約 190KB、功能說明幾十 KB，常駐沒問題；搜尋只做字串比對，不建索引。
const fs = require('fs')
const path = require('path')
const { CHAPTERS } = require('../../models/GuideNote')

const DATA_DIR = path.join(__dirname, '..', '..', 'data')
const SITE_HELP_FILE = path.join(DATA_DIR, 'assistant', 'siteHelp.md')
const GUIDE_DIR = path.join(DATA_DIR, 'guideContent')

const GUIDE_CHAPTERS = CHAPTERS.thoth

// ---- 文字比對 ----

// 問句裡不帶資訊的詞：比對前拿掉，不然「是什麼」「怎麼」會讓每一段都命中
const STOP_PHRASES = ['是什麼意思', '什麼意思', '的意思', '是什麼', '是指什麼', '指的是什麼', '是啥', '什麼是', '何謂', '請問', '怎麼樣', '怎麼', '如何', '為什麼', '可不可以', '可以', '能不能', '有沒有', '要去哪裡', '在哪裡', '在哪', '哪裡', '一下', '這個', '那個', '這段', '這裡', '告訴我', '幫我', '我想', '我要', '嗎', '呢', '吧', '啊']
const PUNCTUATION = /[\s\p{P}\p{S}]+/gu

// 正規化：小寫、去標點與空白
const squash = (text) => String(text || '').toLowerCase().replace(PUNCTUATION, '')

// 查詢詞：拿掉虛詞後，中文取兩字一組（「今日旬牌」→ 今日、日旬、旬牌），英數取整個字
function queryTerms(query) {
  let text = String(query || '').toLowerCase()
  for (const phrase of STOP_PHRASES) text = text.split(phrase).join(' ')
  const terms = new Set()
  for (const chunk of text.split(PUNCTUATION)) {
    if (!chunk) continue
    for (const word of chunk.match(/[a-z0-9]+/g) || []) if (word.length >= 2) terms.add(word)
    const cjk = chunk.replace(/[a-z0-9]+/g, ' ').split(' ').filter(Boolean)
    for (const run of cjk) {
      if (run.length === 1) continue
      for (let i = 0; i < run.length - 1; i++) terms.add(run.slice(i, i + 2))
    }
  }
  return [...terms]
}

// 分數：標題、關鍵詞命中加重；內文每個詞只算一次（長段落不會因為長就贏）
function scoreSection(section, terms) {
  let score = 0
  for (const term of terms) {
    if (section.titleKey.includes(term)) score += 3
    if (section.keywordKey.includes(term)) score += 4
    if (section.bodyKey.includes(term)) score += 1
  }
  return score
}

function searchSections(sections, query, { limit = 3 } = {}) {
  const terms = queryTerms(query)
  if (!terms.length) return []
  return sections
    .map((section) => ({ section, score: scoreSection(section, terms) }))
    .filter((item) => item.score >= Math.min(2, terms.length))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.section)
}

const withKeys = (section) => ({
  ...section,
  titleKey: squash(section.title),
  keywordKey: squash((section.keywords || []).join(' ')),
  bodyKey: squash(section.body),
})

// ---- 功能說明 ----

// 格式：「## 標題」下一行「關鍵詞：a、b、c」，接著內文。不合格式直接丟錯（啟動就失敗）
function parseSiteHelp(markdown) {
  const text = markdown.replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->/g, '')
  const blocks = text.split(/^## /m).slice(1)
  if (!blocks.length) throw new Error('siteHelp.md 沒有任何「## 」主題。')
  const titles = new Set()
  return blocks.map((block) => {
    const [titleLine, keywordLine = '', ...rest] = block.split('\n')
    const title = titleLine.trim()
    if (!title) throw new Error('siteHelp.md 有空白的主題標題。')
    if (titles.has(title)) throw new Error(`siteHelp.md 的主題重複：${title}`)
    titles.add(title)
    const match = /^關鍵詞[:：](.+)$/.exec(keywordLine.trim())
    if (!match) throw new Error(`siteHelp.md 的「${title}」下一行要是「關鍵詞：」。`)
    const keywords = match[1].split(/[、,，]/).map((word) => word.trim()).filter(Boolean)
    const body = rest.join('\n').trim()
    if (!keywords.length || !body) throw new Error(`siteHelp.md 的「${title}」缺關鍵詞或內文。`)
    return withKeys({ title, keywords, body })
  })
}

// ---- 學習手冊 ----

// 去掉給前端的元件標記（[[table:…]] 等）與 HTML 註解，每個 ##／### 小節一段
function parseGuideChapter(markdown, chapter) {
  const text = markdown
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\s*\[\[[a-z]+:[^\]]+\]\]\s*$/gm, '')
  const titleMatch = /^# (.+)$/m.exec(text)
  const chapterTitle = titleMatch ? titleMatch[1].trim() : chapter.slug
  const sections = []
  let current = null
  const push = () => {
    if (current && current.lines.join('').trim()) {
      sections.push(withKeys({ chapter: chapter.slug, number: chapter.number, chapterTitle, title: current.title, keywords: [], body: current.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() }))
    }
  }
  for (const line of text.split('\n')) {
    const heading = /^#{2,3} (.+)$/.exec(line)
    if (heading) {
      push()
      current = { title: heading[1].trim(), lines: [] }
    } else if (/^# /.test(line)) {
      push()
      current = { title: chapterTitle, lines: [] }
    } else if (current) {
      current.lines.push(line)
    } else {
      current = { title: chapterTitle, lines: [line] }
    }
  }
  push()
  return sections
}

// 檔名 NN-xxx.md，章號 NN 對到 GuideNote 的章節清單（和前端 GUIDE_CHAPTERS 同順序）
function loadGuideContent(dir = GUIDE_DIR) {
  const files = fs.readdirSync(dir).filter((name) => /^\d{2}-[a-z0-9-]+\.md$/.test(name)).sort()
  if (files.length !== GUIDE_CHAPTERS.length) {
    throw new Error(`學習手冊內容有 ${files.length} 個檔案，章節清單是 ${GUIDE_CHAPTERS.length} 章；請執行 node scripts/syncGuideContent.js。`)
  }
  return files.flatMap((name) => {
    const number = Number(name.slice(0, 2))
    const slug = GUIDE_CHAPTERS[number]
    if (!slug) throw new Error(`學習手冊沒有第 ${number} 章：${name}`)
    return parseGuideChapter(fs.readFileSync(path.join(dir, name), 'utf8'), { slug, number })
  })
}

// ---- 快速提問與名詞小辭典 ----

const ID_PATTERN = /^[a-z0-9-]{2,60}$/

function validateQuickAnswers({ PAGE_PROMPTS, GLOSSARY }) {
  const ids = new Set()
  const takeId = (id, where) => {
    if (!ID_PATTERN.test(id || '')) throw new Error(`快速提問的 id 格式不對：${where}`)
    if (ids.has(id)) throw new Error(`快速提問的 id 重複：${id}`)
    ids.add(id)
  }
  const prompts = new Map()
  const pageLabels = new Map()
  for (const [page, entry] of Object.entries(PAGE_PROMPTS || {})) {
    if (!entry?.label || !Array.isArray(entry.prompts) || !entry.prompts.length) throw new Error(`快速提問的頁面「${page}」缺 label 或 prompts。`)
    pageLabels.set(page, entry.label)
    for (const prompt of entry.prompts) {
      takeId(prompt.id, page)
      if (!prompt.question || prompt.question.length > 30) throw new Error(`快速提問 ${prompt.id} 的題目要 1～30 字。`)
      if (!prompt.ai && !prompt.answer) throw new Error(`快速提問 ${prompt.id} 沒有答案，也沒有標 ai。`)
      prompts.set(prompt.id, { ...prompt, page, ai: Boolean(prompt.ai) })
    }
  }
  const terms = new Map()
  const glossary = (GLOSSARY || []).map((entry) => {
    takeId(entry.id, 'glossary')
    if (!entry.term || !entry.answer) throw new Error(`名詞 ${entry.id} 缺 term 或 answer。`)
    for (const name of [entry.term, ...(entry.aliases || [])]) {
      const key = normalizeQuestion(name)
      if (!key) throw new Error(`名詞 ${entry.id} 的名稱是空的。`)
      if (terms.has(key)) throw new Error(`名詞或別名重複：${name}`)
      terms.set(key, entry.id)
    }
    if (entry.chapter && !GUIDE_CHAPTERS.includes(entry.chapter)) throw new Error(`名詞 ${entry.id} 的章節不存在：${entry.chapter}`)
    return { ...entry, aliases: [...(entry.aliases || [])] }
  })
  return { prompts, pageLabels, glossary, terms }
}

// 問句正規化：比對「名詞完全對上」用。去掉標點空白，再去掉頭尾的問法（「請問」「什麼是」「…是什麼意思」）
const LEADING = ['請問一下', '請問', '什麼是', '何謂', '解釋一下', '解釋']
const TRAILING = ['是什麼意思', '是什麼東西', '指的是什麼', '是指什麼', '什麼意思', '的意思', '是什麼', '是啥', '代表什麼', '嗎', '呢']
function normalizeQuestion(text) {
  let key = squash(text)
  for (let changed = true; changed; ) {
    changed = false
    for (const lead of LEADING) {
      if (key.startsWith(lead) && key.length > lead.length) {
        key = key.slice(lead.length)
        changed = true
      }
    }
    for (const tail of TRAILING) {
      if (key.endsWith(tail) && key.length > tail.length) {
        key = key.slice(0, -tail.length)
        changed = true
      }
    }
  }
  return key
}

/**
 * 建立網站知識。測試可以注入自己的內容（siteHelpText、guideDir、quickAnswers）
 */
function createKnowledge({ siteHelpText = null, guideDir = GUIDE_DIR, quickAnswers = null } = {}) {
  const siteHelp = parseSiteHelp(siteHelpText ?? fs.readFileSync(SITE_HELP_FILE, 'utf8'))
  const guide = loadGuideContent(guideDir)
  const quick = validateQuickAnswers(quickAnswers || require('../../data/assistant/quickAnswers'))
  const glossaryById = new Map(quick.glossary.map((entry) => [entry.id, entry]))

  // 問題剛好是快速提問的題目、或名詞小辭典的名詞（含別名）→ 固定答案；沒有回 null
  function matchFixed(question) {
    const key = normalizeQuestion(question)
    if (!key) return null
    const termId = quick.terms.get(key)
    if (termId) {
      const entry = glossaryById.get(termId)
      return { id: entry.id, answer: glossaryAnswer(entry) }
    }
    for (const prompt of quick.prompts.values()) {
      if (prompt.answer && normalizeQuestion(prompt.question) === key) return { id: prompt.id, answer: prompt.answer }
    }
    return null
  }

  // quickId → { question, answer（null＝要問 AI） }；不存在回 null
  function quickById(id) {
    const prompt = quick.prompts.get(id)
    if (prompt) return { id, question: prompt.question, answer: prompt.ai ? null : prompt.answer }
    const entry = glossaryById.get(id)
    if (entry) return { id, question: `${entry.term}是什麼？`, answer: glossaryAnswer(entry) }
    return null
  }

  // GET /quick-answers 的內容：不含答案
  function quickList() {
    const pages = {}
    for (const prompt of quick.prompts.values()) {
      pages[prompt.page] ||= { label: quick.pageLabels.get(prompt.page), prompts: [] }
      pages[prompt.page].prompts.push({ id: prompt.id, question: prompt.question, ai: prompt.ai })
    }
    return { pages, glossary: quick.glossary.map(({ id, term, aliases, chapter }) => ({ id, term, aliases, chapter: chapter || null })) }
  }

  return {
    siteHelp,
    guide,
    searchSiteHelp: (query, options) => searchSections(siteHelp, query, options),
    searchGuide: (query, options) => searchSections(guide, query, options),
    guideSections: (chapter) => guide.filter((section) => section.chapter === chapter),
    matchFixed,
    quickById,
    quickList,
  }
}

const CHAPTER_LINKS = new Map(GUIDE_CHAPTERS.map((slug, number) => [slug, number]))

// 名詞的固定答案：有章節的附上「學習手冊第 N 章」
function glossaryAnswer(entry) {
  if (!entry.chapter) return entry.answer
  return `${entry.answer}\n\n想多看一點：托特學習手冊第 ${CHAPTER_LINKS.get(entry.chapter)} 章。`
}

module.exports = { createKnowledge, parseSiteHelp, parseGuideChapter, loadGuideContent, validateQuickAnswers, normalizeQuestion, queryTerms, searchSections, squash }
