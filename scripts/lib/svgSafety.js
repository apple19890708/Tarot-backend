// 原創牌面 SVG 的安全檢查（塔羅 v28、雷諾曼 v27、托特 v30 共用，給各自的 *Art.test.js 用）。
//
// 用白名單，不用黑名單：牌面全部由產生器輸出、只用到很少的元素與屬性，列出允許的，其他一律算失敗。
// 黑名單擋不到的寫法（2026-12-04 api-reviewer 審托特階段 2 時實測）：
//   <set attributeName="href" to="javascript:…">（動態設定 href）、onload ="…"（等號前有空白）、<!DOCTYPE>／<!ENTITY>、<style>
// 以後主圖要用新的元素或屬性，確認安全後加進這裡的清單。
//
// 同一個檔放「靜態路由掛在 securityHeaders 後面」的原始碼檢查：掛到前面時牌面不會帶 CSP、nosniff、CORP。

const ELEMENTS = new Set(['svg', 'defs', 'g', 'path', 'circle', 'ellipse', 'rect', 'text', 'radialGradient', 'stop', 'filter', 'feTurbulence', 'feColorMatrix'])

const ATTRIBUTES = new Set([
  'xmlns', 'viewBox', 'width', 'height', 'role', 'aria-label', 'id',
  'x', 'y', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'transform', 'offset',
  'fill', 'fill-opacity', 'opacity', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray',
  'stop-color', 'stop-opacity', 'filter',
  'font-family', 'font-size', 'font-weight', 'text-anchor', 'letter-spacing',
  // 紙紋濾鏡（塔羅、雷諾曼）
  'type', 'values', 'baseFrequency', 'numOctaves', 'seed',
])

// 回傳問題清單（空陣列＝沒問題）。idPrefix：這張牌的 id 前綴，url(#…) 只能指向自己的定義
function svgSafetyProblems(svg, { idPrefix }) {
  const problems = []
  if (/<!|<\?/.test(svg)) problems.push('有 <! 或 <? 開頭的標記（DOCTYPE、ENTITY、CDATA、註解、處理指令）')
  for (const [, name, attrs] of svg.matchAll(/<\/?([a-zA-Z][\w:.-]*)([^>]*)>/g)) {
    if (!ELEMENTS.has(name)) problems.push(`不允許的元素 <${name}>`)
    // 屬性一律 name="value"；剩下沒被吃掉的字（例如 onload ='x'、沒加引號的值）也算問題
    const rest = attrs.replace(/\s+([a-zA-Z_:][\w:.-]*)="([^"<>]*)"/g, (_m, attr, value) => {
      if (!ATTRIBUTES.has(attr)) problems.push(`<${name}> 有不允許的屬性 ${attr}`)
      if (/url\(/i.test(value) && !new RegExp(`^url\\(#${idPrefix}[\\w-]*\\)$`).test(value)) problems.push(`<${name} ${attr}> 的 url() 不是指向自己的定義：${value}`)
      if (/javascript:|data:|expression\(/i.test(value)) problems.push(`<${name} ${attr}> 有可執行的值`)
      return ''
    })
    if (rest.replace(/\/$/, '').trim()) problems.push(`<${name}> 有無法辨認的屬性寫法：${rest.trim().slice(0, 40)}`)
  }
  return problems
}

// server.js 原始碼裡，mountPath 的 app.use 必須排在 app.use(securityHeaders()) 後面
function mountedAfterSecurityHeaders(serverSource, mountPath) {
  const security = serverSource.indexOf('app.use(securityHeaders())')
  const mount = serverSource.indexOf(`app.use('${mountPath}'`)
  return security >= 0 && mount > security
}

module.exports = { svgSafetyProblems, mountedAfterSecurityHeaders, ELEMENTS, ATTRIBUTES }
