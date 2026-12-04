// 產生托特塔羅 78 張原創 SVG 牌面（v30 階段 2，詳見 doc/v30-thoth-tarot-plan.md 3-5）。
//
//   node scripts/thoth/buildCardArt.js
//
// - 牌框：lib/frame.js；色票、花色物件、樹、宮廷徽記：lib/art.js；占星與元素符號（路徑）：lib/glyphs.js
// - 大牌主圖：motifs/<slug>.js，匯出 { draw(h) }，h 是 lib/art.js 的工具。要修某一張只改那一個檔，再跑一次這支。
// - 小牌主圖：lib/minor.js 的版型（數字牌排在生命之樹上、王牌、宮廷徽記），由牌的資料決定，不各寫一個檔。
// - 產出：public/thoth/<slug>.svg（檔名和 src/data/thoth/cards.js 的 image 一致）與預覽頁 scripts/thoth/preview.html
// 不使用哈里斯的原畫（計畫書「不做的事」），不呼叫任何外部服務，也不讀任何圖片。
const fs = require('fs')
const path = require('path')

const { cards } = require('../../src/data/thoth/cards')
const art = require('./lib/art')
const { buildThothSvg } = require('./lib/frame')
const { minorMotif } = require('./lib/minor')

const ROOT = path.join(__dirname, '..', '..')
const OUT_DIR = path.join(ROOT, 'public', 'thoth')
const MOTIF_DIR = path.join(__dirname, 'motifs')
const PREVIEW = path.join(__dirname, 'preview.html')
const MAX_BYTES = 30 * 1024

const motifFileOf = (card) => path.join(MOTIF_DIR, `${card.slug}.js`)

function renderCard(card) {
  const motif = card.arcana === 'major' ? require(motifFileOf(card)).draw(art) : minorMotif(card)
  return buildThothSvg(card, motif)
}

function buildAll() {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const results = []
  const problems = []
  for (const card of cards) {
    if (card.arcana === 'major' && !fs.existsSync(motifFileOf(card))) {
      problems.push(`${card.slug}：還沒有主圖模組`)
      continue
    }
    const svg = renderCard(card)
    const bytes = Buffer.byteLength(svg)
    if (bytes > MAX_BYTES) problems.push(`${card.slug}：${bytes} bytes，超過 ${MAX_BYTES}`)
    if (/[☀-⛿\u{1f300}-\u{1faff}]/u.test(svg)) problems.push(`${card.slug}：有 Unicode 占星符號或 emoji，要改成路徑`)
    fs.writeFileSync(path.join(ROOT, 'public', card.image), svg)
    results.push({ card, bytes })
  }
  fs.writeFileSync(PREVIEW, previewHtml(results))
  return { results, problems }
}

function previewHtml(results) {
  const items = results
    .map(
      ({ card, bytes }) =>
        `<figure><img src="../../public${card.image}" alt="${card.id} ${card.nameZh}" loading="lazy"><figcaption>${card.id} ${card.nameZh}・${(bytes / 1024).toFixed(1)}KB</figcaption></figure>`,
    )
    .join('\n')
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>托特塔羅牌面預覽</title>
<!-- 由 scripts/thoth/buildCardArt.js 產生，直接用瀏覽器打開即可（不需要伺服器） -->
<style>
  body { margin: 0; padding: 16px; background: #1d1a2c; font-family: system-ui, sans-serif; color: #d9d2bd; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  p { margin: 0 0 16px; font-size: 13px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 14px; }
  figure { margin: 0; }
  img { width: 100%; aspect-ratio: 7 / 12; display: block; border-radius: 6px; box-shadow: 0 2px 8px rgba(0,0,0,.5); }
  figcaption { font-size: 12px; text-align: center; margin-top: 4px; }
</style>
</head>
<body>
<h1>托特塔羅・原創牌面（${results.length} 張）</h1>
<p>牌框、主圖、占星符號都是手寫 SVG 原創，不使用哈里斯的原畫。</p>
<div class="grid">
${items}
</div>
</body>
</html>
`
}

if (require.main === module) {
  const { results, problems } = buildAll()
  const sizes = results.map((r) => r.bytes)
  console.log(`產生 ${results.length} 張，大小 ${(Math.min(...sizes) / 1024).toFixed(1)}～${(Math.max(...sizes) / 1024).toFixed(1)} KB`)
  if (problems.length) {
    console.error(problems.join('\n'))
    process.exitCode = 1
  }
}

module.exports = { buildAll, renderCard, motifFileOf, MAX_BYTES, OUT_DIR }
