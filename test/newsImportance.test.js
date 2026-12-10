// v32 小助手：財經新聞的重要性排序（src/services/assistant/newsImportance.js）。
// 標題都是 2026-12-10 抽查的真實新聞（heuristic-check：正例、反例各至少一個）。
const test = require('node:test')
const assert = require('node:assert/strict')
const { rankByImportance, pickImportant, stripColumns } = require('../src/services/assistant/newsImportance')

const NOW = Date.parse('2026-12-10T03:00:00Z')
let seq = 0
function item(title, { source = 'cnyes-tw', hoursAgo = 1, themes = [], codes = [] } = {}) {
  seq += 1
  return { id: `n${seq}`, title, source, publishedAt: new Date(NOW - hoursAgo * 3600_000).toISOString(), themes, codes }
}
// 湊足一般的新聞量（太少時每個詞都「少見」），每則用字都不同
const FILLER = [
  '美國運通導入生成式 AI 旗下旅遊與訂位平台推自然語言推薦',
  '從數周縮短至數小時 FBI警告AI正在重塑網路攻防戰',
  '比特幣礦企陷危機 幣價恐需回升才解套',
  '資產25年成長近15倍！中租深耕泰國37年',
  '芝加哥期權交易所攜手 Ondo 研擬代幣化',
  'Netflix串流專利戰告捷 上訴法院駁回侵權指控',
  '歐盟兩大機構就數位歐元達成政治協議',
  '馬斯克：SpaceX有望2028年實現無人登月',
  '微軟警告：AI開始用人類看不懂的神經語言溝通',
  '中東局勢緊張 國際油價走揚',
  '日本央行總裁談薪資與物價循環',
  '韓元走弱 首爾股市外資連續賣超',
]
const filler = () => FILLER.map((title, i) => item(title, { source: i % 2 ? 'yahoo-tw' : 'cnyes-intl', hoursAgo: 0.5 + i * 0.1 }))
const byTitle = (ranked, text) => ranked.find((entry) => entry.title.includes(text))
const position = (ranked, text) => ranked.findIndex((entry) => entry.title.includes(text))

test('專欄名稱不算內容（〈台股開盤〉、焦點股：、快訊／），發言者（馬斯克：）留著', () => {
  assert.doesNotMatch(stripColumns('〈台股開盤〉輝達壓線交財報'), /台股開盤/)
  assert.doesNotMatch(stripColumns('焦點股：聖暉*11月營收創高'), /焦點股/)
  assert.doesNotMatch(stripColumns('快訊／台股早盤大漲逾700點'), /快訊/)
  assert.doesNotMatch(stripColumns('Rti精選專題導讀／「黃仁勳一個人說了算」式微'), /導讀/)
  assert.match(stripColumns('馬斯克：SpaceX有望2028年實現無人登月'), /馬斯克/)
})

test('多家媒體在報同一件事的，排在只有一則的較新新聞前面', () => {
  const items = [
    ...filler(),
    item('聯準會升息1碼點陣圖估2027年再升2碼', { source: 'cnyes-intl', hoursAgo: 3, themes: ['rates'] }),
    item('韓國密切監測聯準會升息對韓金融和外匯市場影響，股市穩定基金備戰', { source: 'yahoo-tw', hoursAgo: 2, themes: ['rates'] }),
  ]
  const ranked = rankByImportance(items, { now: NOW })
  const fed = byTitle(ranked, '聯準會升息1碼')
  assert.equal(fed.relatedSources, 2)
  assert.equal(fed.related, 1)
  // 填充的新聞都比較新，但只有一家在報
  assert.ok(position(ranked, '聯準會升息1碼') < position(ranked, '美國運通'))
  assert.ok(position(ranked, '韓國密切監測') < position(ranked, '美國運通'))
})

test('只共有一個公司名不算同一件事（台積電填息 vs 台積電熱區小宅）', () => {
  const ranked = rankByImportance(
    [
      ...filler(),
      item('台股「漲900→245點」！ 台積電秒填息大秀結束 被押回平盤', { source: 'yahoo-tw' }),
      item('〈房產〉高雄台積電熱區小宅交易受寵 楠梓區買氣強占比逆勢衝破7成', { source: 'cnyes-tw' }),
    ],
    { now: NOW },
  )
  assert.equal(byTitle(ranked, '熱區小宅').related, 0)
  // 正例：同一件事（填息）的兩則標題共有「台積電＋秒填息」
  const same = rankByImportance(
    [...filler(), item('台股「漲900→245點」！ 台積電秒填息大秀結束 被押回平盤', { source: 'yahoo-tw' }), item('〈台股開盤〉輝達壓線交財報、台積電秒填息 一度漲逾900點遇月線反壓震盪', { source: 'cnyes-tw' })],
    { now: NOW },
  )
  assert.equal(byTitle(same, '秒填息大秀').relatedSources, 2)
})

test('只共有一個詞組（網路攻擊／網路攻防、壓力升溫）不算同一件事；英文的人名算得上（2026-12-10 真實 AI 驗證）', () => {
  // 和真實資料一樣約 130 則（新聞少時一個詞的權重比較低，湊不到門檻，測不出這條規則）；每則用不同的字
  const bulk = Array.from({ length: 112 }, (_, i) => item(Array.from({ length: 12 }, (_, k) => String.fromCharCode(0x5000 + i * 12 + k)).join(''), { hoursAgo: 0.2 }))
  const ranked = rankByImportance(
    [
      ...filler(),
      ...bulk,
      item('全球農機巨頭愛科遭網路攻擊 精準農業業務受創恐衝擊第四季財報', { source: 'yahoo-tw' }),
      item('從數周縮短至數小時 FBI警告AI正在重塑網路攻防戰', { source: 'cnyes-intl' }),
      item('日銀若不夠鷹派恐加劇日圓貶值壓力，匯市干預風險升溫', { source: 'yahoo-tw' }),
      item('新債王示警信用惡化！Fed暗示續升息 企業再融資壓力升溫', { source: 'cnyes-intl' }),
      item('Nvidia’s Jensen Huang forfeited up to $189 million when he resigned', { source: 'cnbc' }),
      item('Jensen Huang’s Nvidia pay is now just $1 — while his fellow executives get big bonuses', { source: 'marketwatch' }),
    ],
    { now: NOW },
  )
  assert.equal(byTitle(ranked, '愛科').related, 0)
  assert.equal(byTitle(ranked, '日銀若不夠鷹派').related, 0)
  assert.equal(byTitle(ranked, 'forfeited').relatedSources, 2)
})

test('行情與財報的套語（營收創新高、一度漲逾）不算同一件事', () => {
  const ranked = rankByImportance(
    [
      ...filler(),
      item('〈財報〉AI晶片需求引爆訂單！新思科技Q4營收創新高 訂單積壓飆至140億美元', { source: 'cnyes-intl' }),
      item('《新聞裡的產業課》營收創新高，漲價佔多少？用物價指數平減就能看出來', { source: 'cnyes-tw' }),
      item('瑞博生物與Sobi達成44億美元藥物開發項目授權協議，早盤一度飆漲逾33%', { source: 'yahoo-tw' }),
      item('快訊／台股早盤大漲逾700點聯發科漲4.4%', { source: 'cnyes-tw' }),
    ],
    { now: NOW },
  )
  assert.equal(byTitle(ranked, '新聞裡的產業課').related, 0)
  assert.equal(byTitle(ranked, '瑞博生物').related, 0)
})

test('例行新聞（營收速報）彼此標題很像也不互相加分，重要性打折', () => {
  const ranked = rankByImportance(
    [
      ...filler(),
      item('營收速報 - 萊德光電-KY(7717)11月營收1.22億元年增率高達104.42％'),
      item('營收速報 - 洋基工程(6691)11月營收46.78億元年增率高達151.02％'),
      item('營收速報 - 方土昶(6265)11月營收3.75億元年增率高達261.49％'),
      item('聯準會升息1碼點陣圖估2027年再升2碼', { source: 'cnyes-intl', hoursAgo: 3 }),
      item('韓國密切監測聯準會升息對韓金融和外匯市場影響，股市穩定基金備戰', { source: 'yahoo-tw', hoursAgo: 2 }),
    ],
    { now: NOW },
  )
  assert.ok(position(ranked, '聯準會升息1碼') < position(ranked, '萊德光電'))
  assert.ok(byTitle(ranked, '萊德光電').importance < 1)
  // 同一個專欄的速報標題共有「Factset 最新調查」，算相關報導，但例行新聞不靠它加分
  const factset = rankByImportance(
    [
      ...filler(),
      item('鉅亨速報 - Factset 最新調查：新應材(4749-TW)目標價調升至950元'),
      item('鉅亨速報 - Factset 最新調查：Modine Manufacturing Co.(MOD-US)EPS預估上修'),
      item('鉅亨速報 - Factset 最新調查：聯發科(2454-TW)目標價調降至1500元'),
    ],
    { now: NOW },
  )
  const head = byTitle(factset, '新應材')
  assert.ok(head.related >= 1)
  assert.equal(head.importance, 0)
})

test('同一家媒體的不同頻道算一家；三天前的大事不會蓋過今天的', () => {
  const sameOutlet = rankByImportance(
    [...filler(), item('聯準會升息1碼點陣圖估2027年再升2碼', { source: 'cnyes-intl' }), item('聯準會升息1碼 台股早盤震盪', { source: 'cnyes-tw' })],
    { now: NOW },
  )
  assert.equal(byTitle(sameOutlet, '點陣圖').relatedSources, 1)

  const old = rankByImportance(
    [
      ...filler(),
      item('聯準會升息1碼點陣圖估2027年再升2碼', { source: 'cnyes-intl', hoursAgo: 60 }),
      item('韓國密切監測聯準會升息對韓金融和外匯市場影響', { source: 'yahoo-tw', hoursAgo: 59 }),
      item('輝達20年來首度遲交財報 新增近7000字揭露新風險', { source: 'yahoo-tw', hoursAgo: 2 }),
      item('〈台股開盤〉輝達壓線交財報、台積電秒填息', { source: 'cnyes-tw', hoursAgo: 1 }),
    ],
    { now: NOW },
  )
  assert.ok(position(old, '輝達20年來') < position(old, '點陣圖'))
})

test('挑重要新聞時同一件事的重複報導只列一則', () => {
  const ranked = rankByImportance(
    [
      ...filler(),
      item('聽證會後黃仁勳形象受挫！46%美國人對他反感 過半認為AI有害人類', { source: 'cnyes-intl' }),
      item('黃仁勳聽證會後 美議員：AI模型若害人 企業高層恐坐牢', { source: 'cnyes-intl' }),
    ],
    { now: NOW },
  )
  const picked = pickImportant(ranked, 20)
  assert.equal(picked.filter((entry) => entry.title.includes('黃仁勳')).length, 1)
  assert.equal(picked.length, ranked.length - 1)
  assert.deepEqual(rankByImportance([], { now: NOW }), [])
})
