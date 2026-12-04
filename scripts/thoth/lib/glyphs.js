// 托特牌面的占星與元素符號（v30 階段 2，計畫書 3-5）：一律畫成 SVG 路徑，不用 ♈、♂ 這類 Unicode 字元
// （手機上常被畫成彩色 emoji，風格會跑掉）。
//
// 每個符號畫在 -10～10 的方格裡、中心 (0,0)，只用線條（stroke），由 glyph() 放到指定位置與大小。
// 筆畫粗細用 vector-effect 以外的方式控制：縮放時一起除以比例，讓不同大小的符號線條看起來一樣粗。

const f = (n) => {
  const r = Math.round(n * 10) / 10
  return Object.is(r, -0) ? '0' : String(r)
}

const circle = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`

const PLANET_PATHS = {
  sun: `${circle(0, 0, 8)}M0 -1.2V1.2M-1.2 0H1.2`,
  moon: 'M2 -8.5A8.5 8.5 0 1 0 2 8.5A6.6 6.6 0 1 1 2 -8.5Z',
  mercury: `${circle(0, -1, 4.2)}M0 3.2V10M-3.2 6.8H3.2M-4.2 -9.8Q0 -4.6 4.2 -9.8`,
  venus: `${circle(0, -3.2, 5)}M0 1.8V10M-3.6 6H3.6`,
  mars: `${circle(-2.6, 2.6, 5.2)}M1.1 -1.1L8.5 -8.5M3 -8.5H8.5V-3`,
  jupiter: 'M-7 -5.5Q-2.5 -9.5 -1.5 -4.5Q-1 -0.5 -7 4H8M3.5 -9.5V9.5',
  saturn: 'M-4 -9.5V3M-7 -6.5H-1M-4 -0.5Q-2 -4.5 1.5 -4.5Q5.5 -4.5 4.5 0.5Q3.8 3.5 1.8 5.5Q0.5 7.5 3.5 9.5',
}

const SIGN_PATHS = {
  aries: 'M0 9V-1.5M0 -1.5Q-0.5 -9 -4.8 -8.6Q-9 -8.2 -7.6 -3.4M0 -1.5Q0.5 -9 4.8 -8.6Q9 -8.2 7.6 -3.4',
  taurus: `${circle(0, 3, 5.4)}M-8.5 -8.5Q-6.5 -2.4 0 -2.4Q6.5 -2.4 8.5 -8.5`,
  gemini: 'M-7 -8.5Q0 -5.8 7 -8.5M-7 8.5Q0 5.8 7 8.5M-3.2 -7V7M3.2 -7V7',
  cancer: `${circle(-4.5, -3, 2.6)}M-4.5 -5.6Q3 -8.6 8.8 -3.6${circle(4.5, 3, 2.6)}M4.5 5.6Q-3 8.6 -8.8 3.6`,
  leo: `${circle(-4.6, 2.2, 3)}M-1.8 1.2Q-2.6 -8.4 2.8 -8.4Q8.2 -8.4 6.2 -2.2Q4.2 3 5 6Q6 9.2 9 7.2`,
  virgo: 'M-9.5 -5.5Q-7.5 -8.6 -6.2 -5V7.5M-6.2 -4Q-4.4 -8.6 -2.4 -5V7.5M-2.4 -4Q-0.6 -8.6 1.4 -5V4Q1.4 9 6.2 8M1.4 0.5Q8.4 -3 7.6 2.5Q7 7.5 0.5 9.5',
  libra: 'M-9 6.5H9M-9 2.2H-3.4Q-5.6 -6.6 0 -6.6Q5.6 -6.6 3.4 2.2H9',
  scorpio: 'M-9.5 -5.5Q-7.5 -8.6 -6.2 -5V6M-6.2 -4Q-4.4 -8.6 -2.4 -5V6M-2.4 -4Q-0.6 -8.6 1.4 -5V5Q1.4 8.4 5.6 8.4H9.5M6.8 5.6L9.5 8.4L6.8 11',
  sagittarius: 'M-8.5 8.5L8.5 -8.5M1.8 -8.5H8.5V-1.8M-6.5 -1L1 6.5',
  capricorn: 'M-9.5 -6Q-6.8 -8.6 -5.4 -4.6V6.8M-5.4 -3.4Q-1.6 -9.6 0.8 -2.6Q2 3.4 4.2 6Q7.6 8.8 8.8 4.8Q9.6 0.8 5.4 1.2Q1.6 1.8 0.6 9',
  aquarius: 'M-9.5 -2L-6.3 -5.2L-3.2 -2L0 -5.2L3.2 -2L6.3 -5.2L9.5 -2M-9.5 5.2L-6.3 2L-3.2 5.2L0 2L3.2 5.2L6.3 2L9.5 5.2',
  pisces: 'M-7.5 -9Q-1.8 0 -7.5 9M7.5 -9Q1.8 0 7.5 9M-5.2 0H5.2',
}

// 元素：鍊金術三角形（火▲、水▼、風▲加橫線、土▼加橫線）
const ELEMENT_PATHS = {
  fire: 'M0 -8.5L8.5 7H-8.5Z',
  water: 'M0 8.5L8.5 -7H-8.5Z',
  air: 'M0 -8.5L8.5 7H-8.5ZM-6.4 1.2H6.4',
  earth: 'M0 8.5L8.5 -7H-8.5ZM-6.4 -1.2H6.4',
}

const PATHS = { ...PLANET_PATHS, ...SIGN_PATHS, ...ELEMENT_PATHS }

// 把符號放到 (x, y)，size 是方格邊長（px）；width 是畫出來的線寬（px）
function glyph(key, x, y, size, { color, width = 1.6, fill = 'none' } = {}) {
  const d = PATHS[key]
  if (!d) throw new Error(`沒有這個符號：${key}`)
  const k = size / 20
  // 月亮用填色才看得出是新月；其他只描線
  const isMoon = key === 'moon'
  return `<path d="${d}" transform="translate(${f(x)} ${f(y)}) scale(${f(k * 100) / 100})" fill="${isMoon ? color : fill}" stroke="${color}" stroke-width="${f((width / k) * 10) / 10}" stroke-linecap="round" stroke-linejoin="round"/>`
}

module.exports = { glyph, PLANET_PATHS, SIGN_PATHS, ELEMENT_PATHS, f }
