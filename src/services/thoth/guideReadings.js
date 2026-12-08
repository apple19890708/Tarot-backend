// 學習手冊「AI 解讀案例集」（v31 新的一章 ai-readings；2026-12-08 使用者要求「做一章，用 AI 解答各種案例集合」）。
// GET /api/thoth/guide/readings 公開，不用登入；只在讀到這一章時才載入（內容幾萬字，不塞進 /api/thoth/guide）。
// - 18 個案例，六種牌陣各 3 個。分析與今日星空都用規則引擎實際算（作法同 guide.js 的 CASES），內容不會隨時間變。
// - 解讀文字由 Claude 照 narration.js 的系統提示手寫（使用者選定：不呼叫 OpenRouter、也不呼叫任何 AI），
//   一個案例一個檔：src/data/thoth/guideReadings/<key>.md。檔尾「這段解讀從哪來」2～3 行，指出哪幾句依據哪條規則。
// - 回應標明是「範例解讀（網站撰寫，示範 AI 解讀的寫法）」，不能讓人以為是真的 AI 輸出。
// - 不給牌義：牌只有 id、名稱、圖（buildThothReading 的 cardJSON），對應資料前端從 /api/thoth/guide 拿。
// 改牌、改日期要一起改解讀文字：測試鎖住每篇依賴的規則結果。
const fs = require('fs')
const path = require('path')
const { cardBySlug } = require('../../data/thoth/cards')
const { skyAt } = require('../../lib/astro/sky')
const { validateCommon, buildThothReading } = require('./reading')

const NOTICE = '範例解讀（網站撰寫，示範 AI 解讀的寫法）'
const TEXT_DIR = path.join(__dirname, '../../data/thoth/guideReadings')

// 「這段解讀從哪來」的規則標籤（和結果頁的分析段落同一套名稱）
const RULE_LABELS = {
  dignity: '元素尊貴',
  elements: '元素分布',
  astrology: '行星與星座',
  aspects: '黃道輪的相位',
  tree: '生命之樹',
  courts: '宮廷牌',
  sky: '今日星空',
  birth: '本命旬',
  spread: '牌陣專屬',
}

// 抽牌時間（UTC）。挑了六個星空不同的時刻，含水星、金星、木星、土星逆行與一次滿月
const AT = {
  mar: '2026-03-10T04:00:00Z', // 太陽雙魚第 2 旬（聖杯九）；水星、木星逆行（木星停滯）
  apr: '2026-04-20T04:00:00Z', // 太陽金牛第 1 旬（圓盤五）；沒有逆行
  jun: '2026-06-10T04:00:00Z', // 太陽雙子第 2 旬（寶劍九）；沒有逆行
  sep: '2026-09-25T12:00:00Z', // 太陽天秤第 1 旬（寶劍二）；滿月、土星逆行
  oct: '2026-10-28T04:00:00Z', // 太陽天蠍第 1 旬（聖杯五）；水星、金星、土星逆行
  jan: '2026-01-15T04:00:00Z', // 太陽摩羯第 3 旬（圓盤四）；木星逆行
}

// 每個案例的註解寫它示範的規則結果（測試會檢查）
const READING_CASES = [
  // ---- 單張 ----
  // 魔法師＝水星，水星正在逆行（T7 行星大牌 × 逆行）
  { key: 'single-quit', spreadKey: 'single', at: AT.mar, domain: 'work', question: '這個月該不該提離職？', slugs: ['magus'] },
  // 聖杯王子和今日旬牌聖杯五同是水：發揮得好
  { key: 'single-ex', spreadKey: 'single', at: AT.oct, domain: 'love', question: '前任突然聯絡我，該回應嗎？', slugs: ['cups-prince'] },
  // 出生在雙子座第一旬（約 5 月 21 日～31 日）：戀人是本命星座的大牌（T8）
  { key: 'single-grad-school', spreadKey: 'single', at: AT.jun, domain: 'study', question: '研究所要讀本科，還是轉換跑道？', slugs: ['lovers'], birthDecan: 6 },
  // ---- 三張（元素尊貴）----
  // 中間的圓盤六兩邊是水、土：發揮得好
  { key: 'three-invest', spreadKey: 'dignity-3', at: AT.apr, domain: 'money', question: '這筆存款要不要拿去投資？', slugs: ['cups-04', 'disks-06', 'disks-02'] },
  // 中間的寶劍七兩邊都是圓盤（風土相剋）：受阻
  { key: 'three-credit', spreadKey: 'dignity-3', at: AT.sep, domain: 'social', question: '同事搶了我的功勞，該當面說嗎？', slugs: ['disks-03', 'swords-07', 'disks-queen'] },
  // 中間的權杖八一邊水（相剋）一邊風（相生）：拉扯
  { key: 'three-overseas', spreadKey: 'dignity-3', at: AT.jan, domain: 'decision', question: '要接受外派到國外的機會嗎？', slugs: ['cups-08', 'wands-08', 'swords-06'] },
  // ---- 五張（四元素）----
  // 太陽重複（T3）、太陽大牌 × 星空、寶劍四的旬主星木星逆行（T7）
  { key: 'five-half-year', spreadKey: 'elements-5', at: AT.mar, question: '接下來半年的整體狀態如何？', slugs: ['sun', 'swords-04', 'wands-07', 'disks-09', 'cups-06'] },
  // 戀人拉扯；金星、土星、水星逆行分別落在三張數字牌的旬主星（T7）
  { key: 'five-dating', spreadKey: 'elements-5', at: AT.oct, domain: 'love', question: '這段曖昧有機會變成正式交往嗎？', slugs: ['lovers', 'swords-02', 'wands-04', 'disks-07', 'cups-03'] },
  // 土星重複（T3）、中柱空著（T5）
  { key: 'five-new-team', spreadKey: 'elements-5', at: AT.apr, domain: 'work', question: '主管要我接新部門，我撐得住嗎？', slugs: ['wands-02', 'swords-03', 'wands-05', 'disks-07', 'cups-08'] },
  // ---- 凱爾特十字 ----
  // 高塔的火星守護皇帝的牡羊（T3 守護）、月亮連通（T5）、高塔 × 火星、水星與金星逆行（T7）、受阻兩張
  { key: 'celtic-layoff', spreadKey: 'celtic-cross', at: AT.oct, domain: 'work', question: '公司在裁員，我的位置保得住嗎？', slugs: ['tower', 'emperor', 'disks-05', 'swords-10', 'wands-03', 'cups-07', 'disks-knight', 'swords-05', 'moon', 'disks-06'] },
  // 出生在巨蟹座第一旬（約 6 月 21 日～7 月 1 日）：聖杯二是本命旬牌、聖杯女王的範圍包含本命旬（T8）；星星連通（T5）；女祭司 × 月亮
  { key: 'celtic-reunion', spreadKey: 'celtic-cross', at: AT.sep, domain: 'love', question: '我們分手後還有可能復合嗎？', slugs: ['cups-02', 'swords-03', 'cups-queen', 'death', 'star', 'swords-06', 'cups-08', 'wands-queen', 'priestess', 'cups-10'], birthDecan: 9 },
  // 木星重複五張（T3）、命運 × 逆行的木星、抽到今日旬牌圓盤四（T7）、隱士連通（T5）
  { key: 'celtic-shop', spreadKey: 'celtic-cross', at: AT.jan, domain: 'money', question: '開店的資金規劃可行嗎？', slugs: ['fortune', 'disks-02', 'wands-06', 'disks-04', 'emperor', 'cups-09', 'disks-queen', 'swords-04', 'hermit', 'disks-10'] },
  // ---- 生命之樹 ----
  // 寶劍四、寶劍八回到本位（T9）；隱士、藝術連通（T5）；木星重複（T3）
  { key: 'tree-exam', spreadKey: 'tree-of-life', at: AT.jun, domain: 'study', question: '準備國考這一年，我該怎麼安排？', slugs: ['wands-06', 'hermit', 'cups-09', 'swords-04', 'disks-02', 'art', 'wands-ace', 'swords-08', 'cups-03', 'disks-knight'] },
  // 命運落在 Chesed、高塔落在 Geburah：行星回到本位（T9）；命運守護月亮的雙魚（T3）；命運、高塔 × 星空（T7）
  { key: 'tree-family', spreadKey: 'tree-of-life', at: AT.mar, domain: 'social', question: '家人之間的緊張要怎麼化解？', slugs: ['cups-princess', 'swords-10', 'wands-04', 'fortune', 'tower', 'cups-07', 'swords-03', 'moon', 'disks-05', 'wands-queen'] },
  // 寶劍九回到本位（T9）；宇宙連通（T5）、宇宙 × 土星（T7）；太陽重複（T3）
  { key: 'tree-hometown', spreadKey: 'tree-of-life', at: AT.apr, domain: 'decision', question: '要留在台北，還是回老家發展？', slugs: ['fool', 'cups-06', 'swords-knight', 'disks-08', 'wands-03', 'chariot', 'cups-10', 'wands-09', 'swords-09', 'universe'] },
  // ---- 黃道十二宮 ----
  // 皇帝在第 1 宮入廟、高塔在第 8 宮守護（T9）；高塔守護皇帝（T3）；土星逆行（T7）
  { key: 'zodiac-new-year', spreadKey: 'zodiac-12', at: AT.sep, question: '新的一年，各方面要注意什麼？', slugs: ['emperor', 'swords-04', 'cups-08', 'wands-02', 'disks-07', 'star', 'cups-06', 'tower', 'disks-09', 'swords-07', 'lust', 'wands-08'] },
  // 出生在摩羯座第二旬（約 1 月 1 日～10 日）：圓盤三是本命旬牌（T8）；權杖女王在第 1 宮入廟、命運在第 12 宮守護（T9）；受阻多
  { key: 'zodiac-finance', spreadKey: 'zodiac-12', at: AT.jan, domain: 'money', question: '今年的財務該怎麼規劃？', slugs: ['wands-queen', 'cups-10', 'disks-03', 'swords-06', 'hierophant', 'wands-10', 'cups-04', 'hermit', 'swords-02', 'disks-07', 'wands-05', 'fortune'], birthDecan: 28 },
  // 戀人在第 3 宮入廟、女皇在第 7 宮守護（T9）；女皇 × 逆行的金星（T7）
  { key: 'zodiac-partner', spreadKey: 'zodiac-12', at: AT.oct, domain: 'love', question: '我適合什麼樣的伴侶？', slugs: ['swords-09', 'cups-03', 'lovers', 'wands-07', 'disks-04', 'swords-05', 'empress', 'wands-knight', 'cups-09', 'disks-06', 'cups-prince', 'swords-queen'] },
]

function caseReading({ key, spreadKey, at, domain, question, slugs, birthDecan }) {
  const common = validateCommon({ spreadKey, question, domain, birthDecan })
  if (common.error) throw new Error(`解讀案例 ${key} 的設定錯誤：${common.error}`)
  const cardIds = slugs.map((slug) => {
    const card = cardBySlug.get(slug)
    if (!card) throw new Error(`解讀案例 ${key} 找不到牌：${slug}`)
    return card.id
  })
  return buildThothReading({ mode: 'manual', ...common, cardIds, sky: skyAt(new Date(at)) })
}

// 解讀檔：正文，接著「## 這段解讀從哪來」，底下每行「- 規則鍵：說明」
const SOURCES_HEADING = '## 這段解讀從哪來'

function parseNarration(key, raw) {
  const content = raw.replace(/\r\n/g, '\n').trim()
  const at = content.lastIndexOf(`\n${SOURCES_HEADING}\n`)
  if (at < 0) throw new Error(`解讀案例 ${key} 缺少「${SOURCES_HEADING}」`)
  const text = content.slice(0, at).trim()
  const sources = content
    .slice(at + SOURCES_HEADING.length + 2)
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => {
      const match = /^- (\w+)：(.+)$/.exec(line.trim())
      if (!match || !RULE_LABELS[match[1]]) throw new Error(`解讀案例 ${key} 的來源格式不對：${line}`)
      return { rule: match[1], label: RULE_LABELS[match[1]], text: match[2].trim() }
    })
  if (sources.length < 2 || sources.length > 3) throw new Error(`解讀案例 ${key} 的來源要 2～3 行`)
  return { text, sources }
}

function readNarration(key) {
  return parseNarration(key, fs.readFileSync(path.join(TEXT_DIR, `${key}.md`), 'utf8'))
}

let cached = null

function buildGuideReadings() {
  if (cached) return cached
  cached = {
    notice: NOTICE,
    readings: READING_CASES.map((item) => ({
      key: item.key,
      reading: caseReading(item),
      narration: { kind: 'sample', label: NOTICE, ...readNarration(item.key) },
    })),
  }
  return cached
}

module.exports = { buildGuideReadings, caseReading, parseNarration, READING_CASES, RULE_LABELS, NOTICE, AT }
