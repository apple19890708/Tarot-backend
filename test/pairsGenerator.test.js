// v11 小牌 × 小牌產生器（scripts/pairs/_phrases/build.js）的驗收標準（doc/v11-tarot-pair-voice-plan.md §5.4、§15.7）。
// 只讀原始檔，不連資料庫。
const test = require('node:test')
const assert = require('node:assert/strict')

const DOMAINS = ['love', 'work', 'money', 'social', 'study']
const MAJORS = new Set(['愚人', '魔術師', '女祭司', '女皇', '皇帝', '教皇', '戀人', '戰車', '力量', '隱士', '命運之輪',
  '正義', '吊人', '死神', '節制', '惡魔', '塔', '星星', '月亮', '太陽', '審判', '世界'])
const isMinorPair = ([from, to]) => !MAJORS.has(from) && !MAJORS.has(to)

test('每個領域仍是 6006 組、每組 4 句，牌對不重複（同花色改由產生器後總數不變）', () => {
  for (const domain of DOMAINS) {
    const { COMBOS } = require(`../scripts/pairs/${domain}.js`)
    assert.equal(COMBOS.length, 6006, domain)
    assert.equal(new Set(COMBOS.map(([from, to]) => `${from}>${to}`)).size, 6006, domain)
    assert.ok(COMBOS.every((row) => row[2].length === 4), domain)
  }
})

test('小×小：42 字以上、整句不重複、沒有「既…也…」、單一開頭重複少於 30 次、沒有外文', () => {
  for (const domain of DOMAINS) {
    const { COMBOS } = require(`../scripts/pairs/${domain}.js`)
    const texts = COMBOS.filter(isMinorPair).flatMap((row) => row[2])
    assert.equal(texts.length, 12320, domain)
    assert.equal(new Set(texts).size, texts.length, `${domain} 有整句重複`)
    const short = texts.filter((text) => [...text].length < 42)
    assert.deepEqual(short, [], `${domain} 有不足 42 字的句子`)
    assert.ok(!texts.some((text) => /^既.+也.+/.test(text)), `${domain} 還有「既…也…」`)
    assert.ok(!texts.some((text) => /[A-Za-z]/.test(text)), `${domain} 有外文`)
    const heads = {}
    texts.forEach((text) => {
      const head = text.split(/[，。]/)[0]
      heads[head] = (heads[head] || 0) + 1
    })
    const [worst, count] = Object.entries(heads).sort((a, b) => b[1] - a[1])[0]
    assert.ok(count < 30, `${domain} 開頭「${worst}」重複 ${count} 次`)
  }
})

test('小×小：同一組四句之內，著力點、機制句、狀態子句都不重複（用「，；。：」切開比對）', () => {
  const { rowClauseRepeats } = require('../scripts/pairs/_phrases/clauses')
  for (const domain of DOMAINS) {
    const { COMBOS } = require(`../scripts/pairs/${domain}.js`)
    const hits = COMBOS.filter(isMinorPair)
      .map(([from, to, texts]) => [from, to, rowClauseRepeats(texts)])
      .filter(([, , repeats]) => repeats.length)
    assert.deepEqual(hits.slice(0, 5), [], `${domain} 有 ${hits.length} 組同組子句重複`)
  }
})

test('同一組牌每次產生同一句（可重現），極性看語意：負面牌逆位是好事', () => {
  const { buildSame } = require('../scripts/pairs/_phrases/build')
  const table = require('../scripts/pairs/_phrases/love')
  assert.deepEqual(buildSame('swords', table), buildSame('swords', table))

  // 寶劍三（正位壞、逆位好）→ 寶劍九（正位壞、逆位好）：逆逆兩邊都在好轉，不得用壞×壞的連接詞
  const row = buildSame('swords', table).find(([from, to]) => from === '寶劍三' && to === '寶劍九')
  assert.doesNotMatch(row[2][3], /再加上|而且|偏偏/)
})
