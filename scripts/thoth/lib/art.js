// 托特牌面的色票與共用圖形（v30 階段 2，計畫書 3-5）。
// 風格：深色底、寶石色調、幾何符號化，和偉特水彩、雷諾曼花園明顯不同。
// 主圖區塊是 240×330 的座標（中心 x=120、y=165），由 frame.js 放到牌面中間。
const { glyph, f } = require('./glyphs')

const P = {
  night: '#14112a',
  deep: '#0b0a18',
  gold: '#d9b864',
  goldDeep: '#a8873e',
  goldLight: '#f1dea4',
  ink: '#ece4cf',
  mute: '#9c94b4',
  violet: '#6d5ba8',
  violetLight: '#a99ad8',
}

// 四個花色各一組主色（main 主色、light 亮部、dark 暗部、glow 背景暈光），大牌用金紫
const SUIT_COLORS = {
  wands: { main: '#e0713a', light: '#f6ae6a', dark: '#8f3a1c', glow: '#4a1f1a' },
  cups: { main: '#38a7a0', light: '#86d8cd', dark: '#1b5c63', glow: '#12333f' },
  swords: { main: '#d6cf9f', light: '#f2edcf', dark: '#8d8f9c', glow: '#2b2d3d' },
  disks: { main: '#7fa457', light: '#c9a86a', dark: '#4f5d2e', glow: '#26301b' },
  major: { main: P.gold, light: P.goldLight, dark: P.violet, glow: '#2a2150' },
}

const colorsOf = (card) => SUIT_COLORS[card.suit || 'major']

// ---- 花色物件：畫在 (x, y)，s 是高度（px） ----

function wand(x, y, s, c) {
  const k = s / 30
  const p = (dx, dy) => `${f(x + dx * k)} ${f(y + dy * k)}`
  return (
    `<path d="M${p(0, 15)}L${p(0, -7)}" stroke="${c.main}" stroke-width="${f(2.6 * k)}" stroke-linecap="round"/>` +
    `<path d="M${p(-3.2, 9)}H${f(x + 3.2 * k)}" stroke="${c.light}" stroke-width="${f(1.4 * k)}" stroke-linecap="round"/>` +
    // 頂端火焰
    `<path d="M${p(0, -15)}Q${p(5.4, -9)} ${p(2.6, -5.6)}Q${p(1.2, -4)} ${p(0, -6.6)}Q${p(-1.2, -4)} ${p(-2.6, -5.6)}Q${p(-5.4, -9)} ${p(0, -15)}Z" fill="${c.light}"/>`
  )
}

function cup(x, y, s, c) {
  const k = s / 30
  const p = (dx, dy) => `${f(x + dx * k)} ${f(y + dy * k)}`
  return (
    `<path d="M${p(-9, -12)}H${f(x + 9 * k)}Q${p(9, 2)} ${p(0, 3)}Q${p(-9, 2)} ${p(-9, -12)}Z" fill="${c.main}" stroke="${c.light}" stroke-width="${f(1.1 * k)}"/>` +
    `<path d="M${p(-7, -9)}Q${p(0, -6.4)} ${p(7, -9)}" fill="none" stroke="${c.light}" stroke-width="${f(1 * k)}"/>` +
    `<path d="M${p(0, 3)}V${f(y + 11 * k)}M${p(-5.6, 13)}H${f(x + 5.6 * k)}" stroke="${c.light}" stroke-width="${f(1.8 * k)}" stroke-linecap="round"/>`
  )
}

function sword(x, y, s, c) {
  const k = s / 30
  const p = (dx, dy) => `${f(x + dx * k)} ${f(y + dy * k)}`
  return (
    `<path d="M${p(0, -15)}L${p(2.4, -11)}V${f(y + 6 * k)}H${f(x - 2.4 * k)}V${f(y - 11 * k)}Z" fill="${c.light}" stroke="${c.dark}" stroke-width="${f(0.7 * k)}"/>` +
    `<path d="M${p(0, -11)}V${f(y + 5 * k)}" stroke="${c.dark}" stroke-width="${f(0.6 * k)}"/>` +
    `<path d="M${p(-6.5, 6.5)}H${f(x + 6.5 * k)}M${p(0, 6.5)}V${f(y + 12.4 * k)}" stroke="${c.main}" stroke-width="${f(2 * k)}" stroke-linecap="round"/>` +
    `<circle cx="${f(x)}" cy="${f(y + 13.6 * k)}" r="${f(1.6 * k)}" fill="${c.main}"/>`
  )
}

// 圓盤：托特的圓盤是轉動的輪子
function disk(x, y, s, c) {
  const k = s / 30
  const r = 12 * k
  let spokes = ''
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 3) * i + Math.PI / 6
    spokes += `M${f(x + Math.cos(a) * 4 * k)} ${f(y + Math.sin(a) * 4 * k)}L${f(x + Math.cos(a) * r * 0.86)} ${f(y + Math.sin(a) * r * 0.86)}`
  }
  return (
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${c.dark}" stroke="${c.light}" stroke-width="${f(1.3 * k)}"/>` +
    `<path d="${spokes}" stroke="${c.main}" stroke-width="${f(1.2 * k)}" stroke-linecap="round"/>` +
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(3.4 * k)}" fill="${c.light}"/>`
  )
}

const SUIT_OBJECT = { wands: wand, cups: cup, swords: sword, disks: disk }
const suitObject = (suit, x, y, s, c) => SUIT_OBJECT[suit](x, y, s, c)

// ---- 生命之樹：數字牌把 n 個物件放在第 1～n 個質點上 ----

// 樹的 layout（x 0～2、y 0～6）換到主圖區塊的座標
const TREE_X = (x) => 40 + x * 80
const TREE_Y = (y) => 22 + y * 48

function treeSkeleton(sephiroth, paths, { upTo, color, highlight }) {
  const pos = Object.fromEntries(sephiroth.map((s) => [s.number, { x: TREE_X(s.layout.x), y: TREE_Y(s.layout.y) }]))
  // 路徑：兩端都已點亮的較亮，其餘很淡
  const lit = []
  const dim = []
  for (const p of paths) {
    const a = pos[p.from]
    const b = pos[p.to]
    const seg = `M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}`
    ;(p.from <= upTo && p.to <= upTo ? lit : dim).push(seg)
  }
  let out = ''
  if (dim.length) out += `<path d="${dim.join('')}" stroke="${P.mute}" stroke-width=".7" opacity=".28"/>`
  if (lit.length) out += `<path d="${lit.join('')}" stroke="${color}" stroke-width="1" opacity=".55"/>`
  for (const s of sephiroth) {
    const { x, y } = pos[s.number]
    if (s.number > upTo) out += `<circle cx="${f(x)}" cy="${f(y)}" r="3" fill="none" stroke="${P.mute}" stroke-width=".7" opacity=".45"/>`
  }
  // 這張牌自己的質點加一圈光暈
  if (highlight) {
    const { x, y } = pos[highlight]
    out += `<circle cx="${f(x)}" cy="${f(y)}" r="24" fill="none" stroke="${color}" stroke-width=".8" opacity=".5"/><circle cx="${f(x)}" cy="${f(y)}" r="28" fill="none" stroke="${color}" stroke-width=".5" opacity=".3"/>`
  }
  return { svg: out, pos }
}

// ---- 宮廷牌的階級徽記（不畫人像）：騎士＝長矛與翼、女王＝王座上的新月、王子＝戰車輪、公主＝祭壇 ----

function emblem(rank, x, y, s, c) {
  const k = s / 60
  const p = (dx, dy) => `${f(x + dx * k)} ${f(y + dy * k)}`
  const stroke = (w) => `fill="none" stroke="${c.light}" stroke-width="${f(w * k)}" stroke-linecap="round" stroke-linejoin="round"`
  if (rank === 'knight') {
    return (
      `<path d="M${p(0, 28)}V${f(y - 22 * k)}" ${stroke(2.4)}/>` +
      `<path d="M${p(0, -30)}L${p(4.5, -20)}H${f(x - 4.5 * k)}Z" fill="${c.light}"/>` +
      `<path d="M${p(-2, -6)}Q${p(-22, -16)} ${p(-28, -2)}Q${p(-18, -4)} ${p(-14, 4)}Q${p(-8, -2)} ${p(-2, 2)}M${p(2, -6)}Q${p(22, -16)} ${p(28, -2)}Q${p(18, -4)} ${p(14, 4)}Q${p(8, -2)} ${p(2, 2)}" fill="${c.main}" stroke="${c.light}" stroke-width="${f(1 * k)}"/>`
    )
  }
  if (rank === 'queen') {
    return (
      `<path d="M${p(-22, 26)}H${f(x + 22 * k)}M${p(-18, 26)}V${f(y + 2 * k)}H${f(x + 18 * k)}V${f(y + 26 * k)}M${p(-18, 2)}V${f(y - 14 * k)}" ${stroke(2)}/>` +
      `<path d="M${p(18, 2)}V${f(y - 14 * k)}" ${stroke(2)}/>` +
      // 王座上方的新月（兩角朝上）：外圈半圓走下方，內圈用較大的半徑走回來，夾出月牙
      `<path d="M${p(-14, -30)}A${f(14 * k)} ${f(14 * k)} 0 0 0 ${p(14, -30)}A${f(19 * k)} ${f(19 * k)} 0 0 1 ${p(-14, -30)}Z" fill="${c.light}"/>` +
      `<circle cx="${f(x)}" cy="${f(y - 4 * k)}" r="${f(3 * k)}" fill="${c.main}"/>`
    )
  }
  if (rank === 'prince') {
    let spokes = ''
    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI / 4) * i
      spokes += `M${p(0, 8)}L${f(x + Math.cos(a) * 17 * k)} ${f(y + 8 * k + Math.sin(a) * 17 * k)}`
    }
    return (
      `<path d="M${p(-26, -18)}Q${p(0, -34)} ${p(26, -18)}M${p(-22, -20)}V${f(y - 6 * k)}M${p(22, -20)}V${f(y - 6 * k)}M${p(-26, -6)}H${f(x + 26 * k)}" ${stroke(1.8)}/>` +
      `<circle cx="${f(x)}" cy="${f(y + 8 * k)}" r="${f(17 * k)}" ${stroke(2)}/>` +
      `<path d="${spokes}" stroke="${c.main}" stroke-width="${f(1.2 * k)}"/>`
    )
  }
  // princess：從斜上方看的祭壇方塊，上面一點火光
  return (
    `<path d="M${p(0, -14)}L${p(22, -4)}L${p(0, 6)}L${p(-22, -4)}Z" fill="${c.main}" stroke="${c.light}" stroke-width="${f(1.2 * k)}"/>` +
    `<path d="M${p(-22, -4)}V${f(y + 22 * k)}L${p(0, 32)}L${p(22, 22)}V${f(y - 4 * k)}M${p(0, 6)}V${f(y + 32 * k)}" ${stroke(1.4)}/>` +
    `<path d="M${p(0, -30)}Q${p(5, -22)} ${p(0, -16)}Q${p(-5, -22)} ${p(0, -30)}Z" fill="${c.light}"/>`
  )
}

// 放射線（王牌與部分大牌用）
function rays(x, y, r1, r2, n, color, { width = 0.8, opacity = 0.6, rot = 0 } = {}) {
  let d = ''
  for (let i = 0; i < n; i += 1) {
    const a = ((360 / n) * i + rot) * (Math.PI / 180)
    d += `M${f(x + Math.cos(a) * r1)} ${f(y + Math.sin(a) * r1)}L${f(x + Math.cos(a) * r2)} ${f(y + Math.sin(a) * r2)}`
  }
  return `<path d="${d}" stroke="${color}" stroke-width="${width}" opacity="${opacity}" stroke-linecap="round"/>`
}

// 只描線的屬性字串
const line = (color, width = 1.4, opacity = 1) =>
  `fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${opacity < 1 ? ` opacity="${opacity}"` : ''}`

// 阿基米德螺線：從半徑 r0 轉 turns 圈到 r1；dir 1 順時針、-1 逆時針
function spiral(x, y, r0, r1, turns, { rot = 0, dir = 1 } = {}) {
  const steps = Math.max(12, Math.round(turns * 28))
  const pts = []
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps
    const a = (rot * Math.PI) / 180 + dir * t * turns * 2 * Math.PI
    const r = r0 + (r1 - r0) * t
    pts.push(`${f(x + Math.cos(a) * r)} ${f(y + Math.sin(a) * r)}`)
  }
  return `M${pts.join('L')}`
}

// 正多邊形或星形的頂點路徑
function polygon(x, y, r, n, { rot = -90, step = 1 } = {}) {
  const pts = []
  for (let i = 0; i < n; i += 1) {
    const a = ((360 / n) * ((i * step) % n) + rot) * (Math.PI / 180)
    pts.push(`${f(x + Math.cos(a) * r)} ${f(y + Math.sin(a) * r)}`)
  }
  return `M${pts.join('L')}Z`
}

module.exports = { P, SUIT_COLORS, colorsOf, suitObject, treeSkeleton, TREE_X, TREE_Y, emblem, rays, polygon, line, spiral, glyph, f }
