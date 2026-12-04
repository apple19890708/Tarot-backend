// 托特原創牌面（v30 階段 2）：78 個 SVG 檔存在且和來源一致、格式合法、大小在上限內、
// 占星符號畫成路徑（不用 Unicode 字元）、牌面標示和資料一致、/thoth 靜態路由的壓縮與快取
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const http = require('http')
const zlib = require('zlib')
const express = require('express')

const { cards } = require('../src/data/thoth/cards')
const { securityHeaders } = require('../src/lib/securityHeaders')
const { svgSafetyProblems, mountedAfterSecurityHeaders } = require('../scripts/lib/svgSafety')
const { gzipStatic } = require('../src/lib/gzipStatic')
const { renderCard, motifFileOf, MAX_BYTES } = require('../scripts/thoth/buildCardArt')
const { cornerGlyphs, ROMAN } = require('../scripts/thoth/lib/frame')
const { glyph, PLANET_PATHS, SIGN_PATHS, ELEMENT_PATHS } = require('../scripts/thoth/lib/glyphs')
const { quadrantSigns } = require('../scripts/thoth/lib/minor')

const PUBLIC = path.join(__dirname, '..', 'public')
const DIR = path.join(PUBLIC, 'thoth')
const fileOf = (card) => path.join(PUBLIC, card.image)
const read = (card) => fs.readFileSync(fileOf(card), 'utf8')

// 同雷諾曼：簡單的標籤配對檢查（不為了測試加 XML 套件）
function unbalancedTags(svg) {
  const stack = []
  const tagPattern = /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g
  let match
  while ((match = tagPattern.exec(svg))) {
    const [, closing, name, , selfClosing] = match
    if (selfClosing) continue
    if (!closing) {
      stack.push(name)
      continue
    }
    if (stack.pop() !== name) return `多了 </${name}>`
  }
  return stack.length ? `沒關上：${stack.join(', ')}` : null
}

test('托特牌面：78 個檔案都在 public/thoth/，檔名和 cards.js 的 image 一致，沒有多餘的檔；22 張大牌各有主圖模組', () => {
  for (const card of cards) assert.ok(fs.existsSync(fileOf(card)), `${card.slug} 缺 ${card.image}`)
  assert.deepEqual(fs.readdirSync(DIR).sort(), cards.map((c) => path.basename(c.image)).sort())
  for (const card of cards.filter((c) => c.arcana === 'major')) assert.ok(fs.existsSync(motifFileOf(card)), `${card.slug} 沒有主圖模組`)
})

test('托特牌面：合法的 SVG（7:12、標籤成對、沒有腳本或外部資源），每張不超過 30KB，id 有前綴', () => {
  for (const card of cards) {
    const svg = read(card)
    const label = card.slug
    assert.ok(Buffer.byteLength(svg) <= MAX_BYTES, `${label} 太大：${Buffer.byteLength(svg)}`)
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 350 600"/, label)
    assert.ok(svg.endsWith('</svg>'), label)
    assert.equal(unbalancedTags(svg), null, label)
    // 白名單：只允許產生器用到的元素與屬性（scripts/lib/svgSafety.js，三套牌共用）
    assert.deepEqual(svgSafetyProblems(svg, { idPrefix: `th${String(card.id).padStart(2, '0')}` }), [], `${label} 有不允許的內容`)
    assert.doesNotMatch(svg, /NaN|undefined|Infinity|\[object/, `${label} 有算錯的數字`)
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    const prefix = `th${String(card.id).padStart(2, '0')}`
    assert.ok(ids.length > 0 && ids.every((id) => id.startsWith(prefix)), `${label} id 沒有前綴`)
  }
})

test('托特牌面：檔案和來源一致（改了主圖、牌框或牌的資料要重跑 node scripts/thoth/buildCardArt.js）', () => {
  for (const card of cards) assert.equal(read(card), renderCard(card), `${card.slug} 的 SVG 過期了`)
})

test('托特牌面：占星符號畫成路徑，不出現 Unicode 占星字元或 emoji（3-5）；不用偉特名稱', () => {
  for (const card of cards) {
    const svg = read(card)
    assert.doesNotMatch(svg, /[☀-⛿\u{1f300}-\u{1faff}]/u, `${card.slug} 有 Unicode 符號`)
    // 比對整段文字（「塔」是「高塔」的一部分，不能用 includes）
    assert.ok(!svg.includes(`>${card.rwsName}<`) || card.rwsName === card.nameZh, `${card.slug} 出現偉特名稱 ${card.rwsName}`)
  }
  // 12 星座、7 行星、4 元素都有路徑，畫得出來
  assert.equal(Object.keys(SIGN_PATHS).length, 12)
  assert.equal(Object.keys(PLANET_PATHS).length, 7)
  assert.equal(Object.keys(ELEMENT_PATHS).length, 4)
  for (const key of [...Object.keys(SIGN_PATHS), ...Object.keys(PLANET_PATHS), ...Object.keys(ELEMENT_PATHS)]) {
    assert.match(glyph(key, 10, 10, 20, { color: '#fff' }), /^<path d="M/, key)
  }
  assert.throws(() => glyph('pluto', 0, 0, 20, { color: '#fff' }), /沒有這個符號/)
})

test('托特牌面：牌名、編號、希伯來字母、質點、標題、右上角符號和 cards.js 一致', () => {
  for (const card of cards) {
    const svg = read(card)
    const label = card.slug
    assert.ok(svg.includes(`>${card.nameZh}</text>`), `${label} 沒有中文名`)
    assert.ok(svg.includes(`>${card.nameEn.toUpperCase()}</text>`), `${label} 沒有英文名`)
    if (card.arcana === 'major') {
      assert.ok(svg.includes(`>${ROMAN[card.id]}</text>`), `${label} 羅馬數字`)
      assert.ok(svg.includes(`>${card.hebrew.letter}</text>`), `${label} 希伯來字母`)
      assert.ok(svg.includes(`第 ${card.path} 路徑・${card.hebrew.name}`), `${label} 路徑`)
    } else {
      assert.ok(svg.includes(`font-weight="600" fill="`) && svg.includes(`>${card.sephirah}</text>`), `${label} 質點編號`)
    }
    if (card.title) assert.ok(svg.includes(`>${card.title.zh}</text>`), `${label} 標題`)
    if (card.subElement) assert.ok(svg.includes(`>${card.subElement.zh}</text>`), `${label} 子元素`)
  }
  // 右上角：數字牌是「行星在星座」、宮廷與公主是兩個元素、大牌依對應種類
  const bySlug = Object.fromEntries(cards.map((c) => [c.slug, c]))
  assert.deepEqual(cornerGlyphs(bySlug['wands-02']), ['mars', 'aries'])
  assert.deepEqual(cornerGlyphs(bySlug['disks-10']), ['mercury', 'virgo'])
  assert.deepEqual(cornerGlyphs(bySlug['cups-queen']), ['water', 'water'])
  assert.deepEqual(cornerGlyphs(bySlug['swords-princess']), ['earth', 'air'])
  assert.deepEqual(cornerGlyphs(bySlug['wands-ace']), ['fire'])
  assert.deepEqual(cornerGlyphs(bySlug.lust), ['leo'])
  assert.deepEqual(cornerGlyphs(bySlug.magus), ['mercury'])
  assert.deepEqual(cornerGlyphs(bySlug.fool), ['air'])
  // 王牌下方的三個星座就是它管的象限
  assert.deepEqual(quadrantSigns(bySlug['disks-ace'].astrology), ['aries', 'taurus', 'gemini'])
  assert.deepEqual(quadrantSigns(bySlug['wands-ace'].astrology), ['cancer', 'leo', 'virgo'])
})

test('/thoth 靜態路由：SVG 以 image/svg+xml 提供、gzip、可跨網域、快取 7 天、ETag 304；不接受 gzip 的拿原檔；server.js 有掛', async () => {
  const app = express()
  app.use(securityHeaders())
  app.use('/thoth', gzipStatic(DIR, { maxAgeSeconds: 7 * 24 * 60 * 60 }))
  app.use('/thoth', express.static(DIR, { maxAge: '7d' }))
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance))
  })
  const base = `http://127.0.0.1:${server.address().port}`
  const card = cards[11]
  const raw = fs.readFileSync(fileOf(card))
  const get = (headers) =>
    new Promise((resolve, reject) => {
      http
        .request(`${base}${card.image}`, { headers }, (res) => {
          const chunks = []
          res.on('data', (c) => chunks.push(c))
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
        })
        .on('error', reject)
        .end()
    })
  try {
    const gz = await get({ 'Accept-Encoding': 'gzip' })
    assert.equal(gz.status, 200)
    assert.equal(gz.headers['content-encoding'], 'gzip')
    assert.match(gz.headers['content-type'], /^image\/svg\+xml/)
    assert.equal(gz.headers['cross-origin-resource-policy'], 'cross-origin')
    assert.match(gz.headers['cache-control'], /max-age=604800/)
    assert.deepEqual(zlib.gunzipSync(gz.body), raw)
    assert.equal((await get({ 'Accept-Encoding': 'gzip', 'If-None-Match': gz.headers.etag })).status, 304)
    const plain = await get({ 'Accept-Encoding': 'identity' })
    assert.equal(plain.status, 200)
    assert.deepEqual(plain.body, raw)
    assert.equal((await fetch(`${base}/thoth/nope.svg`)).status, 404)
    assert.equal((await fetch(`${base}/thoth/..%2Fcards%2Fcups-01.jpg`)).status, 404)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
  const middleware = gzipStatic(DIR, { maxAgeSeconds: 60 })
  assert.equal(middleware.files.size, 78)
  const total = [...middleware.files.values()].reduce((sum, f) => sum + f.body.length, 0)
  assert.ok(total < 200 * 1024, `78 張壓縮後合計 ${total} bytes`)
  const serverSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'server.js'), 'utf8')
  assert.match(serverSource, /app\.use\('\/thoth', gzipStatic\(THOTH_DIR, \{ maxAgeSeconds: 7 \* 24 \* 60 \* 60 \}\)\)/)
  assert.match(serverSource, /app\.use\('\/thoth', express\.static\(THOTH_DIR, \{ maxAge: '7d' \}\)\)/)
  // 掛在 securityHeaders 後面，牌面才會帶 CSP、nosniff、CORP
  assert.ok(mountedAfterSecurityHeaders(serverSource, '/thoth'))
})
