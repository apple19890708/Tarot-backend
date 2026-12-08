// 內容固定的 JSON 回應（v31 學習手冊 /api/thoth/guide）：建立時就把 JSON 與 gzip 算好放在記憶體，帶 ETag，重新驗證時回 304。
// 為什麼不走 res.json（jsonCompression）：手冊約 29KB gzip，每次請求都要重新 stringify 加 gzip（約 3.4ms），
// 而且 gzip 路徑沒有 ETag，max-age 一過期就整包重抓（2026-12-08 審查）。做法比照 lib/gzipStatic.js。
// - 壓縮與否由 Accept-Encoding 決定，兩種內容的 ETag 不同（"gz-…" 與 "id-…"），並帶 Vary: Accept-Encoding。
// - 記憶體：原文加 gzip 各一份（手冊約 180KB＋29KB），建立一次，不會每個請求重做。
const crypto = require('crypto')
const zlib = require('zlib')
const { acceptsGzip } = require('./acceptEncoding')

const JSON_TYPE = 'application/json; charset=utf-8'

function precompressJson(data) {
  const raw = Buffer.from(JSON.stringify(data), 'utf8')
  const gzip = zlib.gzipSync(raw, { level: 9 })
  const hash = crypto.createHash('sha1').update(raw).digest('base64url').slice(0, 20)
  return { raw, gzip, etags: { gzip: `"gz-${hash}"`, identity: `"id-${hash}"` } }
}

// cacheControl：Cache-Control 標頭；回傳 express 的 handler
function sendPrecompressed(payload, { cacheControl }) {
  return (req, res) => {
    const zipped = acceptsGzip(req)
    res.vary('Accept-Encoding')
    // 304 只帶驗證與快取需要的標頭（ETag、Cache-Control、Vary），內容相關的等確定要送內容再設
    res.set({ 'Cache-Control': cacheControl, ETag: zipped ? payload.etags.gzip : payload.etags.identity })
    if (req.fresh) {
      res.status(304).end()
      return
    }
    const body = zipped ? payload.gzip : payload.raw
    res.set('Content-Type', JSON_TYPE)
    if (zipped) res.set('Content-Encoding', 'gzip')
    res.set('Content-Length', String(body.length))
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    res.end(body)
  }
}

module.exports = { precompressJson, sendPrecompressed }
