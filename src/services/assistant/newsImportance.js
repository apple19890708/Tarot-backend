// v32 小助手：財經新聞的重要性排序（2026-12-10 協調，使用者要回答「更精確、更有條理」）。
// 起因：財經新聞頁的畫面脈絡只附「最新 15 則」，問「今天有什麼大新聞」答出來的其實是最新的新聞。
//
// 重要性 = 有幾家媒體在報同一件事（最重要）＋相關報導則數＋所屬主題的熱度，再乘上時間與例行新聞的折扣。
// 「同一件事」不用 clusterNews 的合併條件：那個條件很嚴（一則標題的用字要全部出現在另一則），
// 2026-12-10 抽查真實新聞 132 則一組都沒合併。這裡改成「兩則標題共有的少見用字夠多」：
//   - 用字：financeNews.featuresOf（中文兩字一組、英文單字），先拿掉專欄名稱（〈台股開盤〉、焦點股：、快訊／）。
//   - 少見：出現在 5% 以上新聞的用字（營收、速報、台股、美元…）不算；其餘依少見程度加權（idf）。
//   - 夠多：加權總和 ≥ RELATED_MIN。只共有一個公司名（台積電 6.2、黃仁勳 6.5、聯準會 7.6）不算同一件事，
//     要再多一個少見的詞（「聯準會＋升」11.8、「輝達＋補交季報」15.7）。
// 排序只用標題，不呼叫 AI；結果和新聞列表一起快取（newsLookup 的 events()，1 分鐘）。
const { featuresOf } = require('../market/financeNews')

// 兩則共有的少見用字加權 ≥ 8 才算相關報導（真實資料抽查的門檻，見上方說明）
const RELATED_MIN = 8
// 而且共有的少見用字至少 3 個（中文兩字一組、英文單字）：2026-12-10 真實 AI 驗證時（約 130 則），
// 「網路攻擊／網路攻防」「壓力升溫」只靠一個三、四字的詞組（2 個用字）就湊到門檻，把不同的事當成相關報導排到前面
const RELATED_UNITS = 3
// 加權 ≥ 14 算同一件事的重複報導：挑重要新聞時只留一則，其他算進「相關報導」
const DUPLICATE_MIN = 14
// 出現在超過 5% 新聞的用字不算（太常見，不代表同一件事）
const COMMON_SHARE = 0.05
// 相關報導要在 36 小時內（和 clusterNews 一樣）
const RELATED_WINDOW_MS = 36 * 3600_000
// 例行新聞（速報、目標價、焦點股、資金流向）重要性打對折：財經新聞分析也要求「例行的個股營收速報、目標價調整不必逐則寫」
const ROUTINE = /速報|目標價|焦點股|資金流向|【公告】/
// 行情與財報的套語：不同公司、不同事件都會寫（「營收創新高」「一度漲逾」「創同期高」），共有它們不代表同一件事。
// 2026-12-10 抽查：新思科技 Q4 財報和《新聞裡的產業課》因為「營收創新高」被當成相關報導
const GENERIC_PHRASES = ['創新高', '創同期高', '創高', '一度', '漲逾', '跌逾', '漲停', '跌停', '大漲', '大跌', '盤前', '盤中', '盤後', '早盤', '尾盤', '年增', '月增', '年減', '月減', '億元', '萬元', '美元', '營收', '年增率', '高達']
const GENERIC = new Set(GENERIC_PHRASES.flatMap((phrase) => [...phrase].slice(0, -1).map((char, index) => char + phrase[index + 1])))
// 同一家媒體的不同頻道算一家（鉅亨網的台股、國際股）
const outletOf = (source) => String(source || '').replace(/-.*$/, '')
// 時間折扣：24 小時內 1、48 小時內 0.6、更舊 0.35（三天前的大事不該蓋過今天的）
function recencyWeight(ageMs) {
  if (ageMs <= 24 * 3600_000) return 1
  if (ageMs <= 48 * 3600_000) return 0.6
  return 0.35
}

// 專欄名稱不是內容：〈台股開盤〉《新聞裡的產業課》、「焦點股：」、「快訊／」「美股盤後／」「Rti精選專題導讀／」。
// 「馬斯克：」「SEMI：」是發言者，留著
function stripColumns(title) {
  return String(title || '')
    .replace(/[〈《][^〉》]{1,12}[〉》]/g, ' ')
    .replace(/^\s*[^／\s「」]{1,10}／/, ' ')
    .replace(/^\s*焦點股[：:]/, ' ')
}

/**
 * items：同一事件合併後的新聞（新的在前，含 id、title、source、publishedAt、themes、codes）。
 * 回傳新的陣列（依重要性排序），每則多三個欄位：
 *   importance：分數；related：相關報導則數；relatedSources：連自己在內幾家媒體在報（同一家媒體的不同頻道算一家）；duplicates：重複報導的 id（挑選時略過）
 */
function rankByImportance(items, { now = Date.now() } = {}) {
  const list = items || []
  if (!list.length) return []
  const features = list.map((item) => featuresOf(stripColumns(item.title)))
  const counts = new Map()
  for (const set of features) for (const feature of set) counts.set(feature, (counts.get(feature) || 0) + 1)
  const total = list.length
  // 太常見的不算；資料太少（20 則以下）時 5% 不到一則，至少容許出現 2 次
  const commonMax = Math.max(2, Math.floor(total * COMMON_SHARE))
  // 少見程度至少用 100 則來算：新聞少的時候（清晨、測試）一個詞的權重不會小到同一件事也湊不到門檻
  const scale = Math.max(total, 100)
  const weightOf = (feature) => (GENERIC.has(feature) || counts.get(feature) > commonMax ? 0 : Math.log(scale / counts.get(feature)))
  const times = list.map((item) => Date.parse(item.publishedAt))
  const codeSets = list.map((item) => new Set(item.codes || []))

  function shared(i, j) {
    const [small, large] = features[i].size <= features[j].size ? [features[i], features[j]] : [features[j], features[i]]
    let weight = 0
    let units = 0
    for (const feature of small) {
      if (!large.has(feature)) continue
      const value = weightOf(feature)
      if (!value) continue
      weight += value
      units += 1
    }
    if (units < RELATED_UNITS) return 0
    // 兩則都提到同一檔台股（代號）：也算一個少見的詞
    if ((list[j].codes || []).some((code) => codeSets[i].has(code))) weight += RELATED_MIN / 2
    return weight
  }

  const related = list.map(() => [])
  for (let i = 0; i < total; i++) {
    for (let j = i + 1; j < total; j++) {
      if (!(Math.abs(times[i] - times[j]) <= RELATED_WINDOW_MS)) continue
      const weight = shared(i, j)
      if (weight < RELATED_MIN) continue
      related[i].push({ j, weight })
      related[j].push({ j: i, weight })
    }
  }

  // 主題熱度：這則所屬主題裡，則數最多的那個主題佔全部的比例（0～1）
  const themeCounts = new Map()
  for (const item of list) for (const key of item.themes || []) themeCounts.set(key, (themeCounts.get(key) || 0) + 1)
  const heatOf = (item) => Math.max(0, ...(item.themes || []).map((key) => (themeCounts.get(key) || 0) / total))

  const ranked = list.map((item, i) => {
    const outlet = outletOf(item.source)
    const sources = new Set([outlet, ...related[i].map(({ j }) => outletOf(list[j].source))])
    // 相關報導：別家媒體的算 1，同一家的算 0.5（同一家常是同一個專欄的套版標題）；最多算到 6。
    // 例行新聞不算相關報導（營收速報彼此標題幾乎一樣，2026-12-10 抽查 5 則速報互相加分、排到第 10 名）
    const routine = ROUTINE.test(item.title)
    const coverage = routine ? 0 : related[i].reduce((sum, { j }) => sum + (outletOf(list[j].source) === outlet ? 0.5 : 1), 0)
    const base = (sources.size - 1) * 2 + Math.min(coverage, 6) + heatOf(item) * 2
    const age = Number.isFinite(times[i]) ? Math.max(0, now - times[i]) : Infinity
    const importance = base * recencyWeight(age) * (routine ? 0.5 : 1)
    const duplicates = related[i].filter(({ weight }) => weight >= DUPLICATE_MIN).map(({ j }) => list[j].id)
    return { ...item, importance: Math.round(importance * 100) / 100, related: related[i].length, relatedSources: sources.size, duplicates, _order: i }
  })
  // 分數相同時新的在前（原本的順序）
  ranked.sort((a, b) => b.importance - a.importance || a._order - b._order)
  return ranked.map(({ _order, ...item }) => item)
}

/**
 * 從排好的新聞挑前 limit 則，同一件事的重複報導只留分數最高的那則
 * （「黃仁勳聽證會後形象受挫」和「黃仁勳聽證會後 美議員：…」只列一則，另一則算進相關報導）
 */
function pickImportant(ranked, limit) {
  const picked = []
  const skipped = new Set()
  for (const item of ranked) {
    if (picked.length >= limit) break
    if (skipped.has(item.id)) continue
    picked.push(item)
    for (const id of item.duplicates || []) skipped.add(id)
  }
  return picked
}

module.exports = { rankByImportance, pickImportant, stripColumns, RELATED_MIN, DUPLICATE_MIN }
