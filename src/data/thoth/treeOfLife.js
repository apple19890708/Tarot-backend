// 生命之樹（v30 3-3-5、附錄 A、附錄 D）：10 質點、22 路徑、三柱、四層、四界。
//
// - 質點的 theme 是給一般使用者看的白話主題（附錄 D，Claude Code 潤飾）。
// - planet：質點對應的天體，T3／T9 用（例如火星的牌落在 Geburah 的位置算「回到本位」）。
//   Kether（原動天）、Chokmah（黃道）、Malkuth（地球）不對應七顆星，填 null。
// - layout：前端樹圖用的相對座標（x 0～2、y 0～6），和生命之樹牌陣的格子一致。
// - 路徑 11～32 各由一張大牌佔用，cardSlug 和 cards.js 的大牌一一對應（托特：皇帝是第 28 路徑、星星是第 15 路徑）。

const { deepFreeze } = require('../../lib/deepFreeze')

const PILLARS = {
  mercy: { key: 'mercy', zh: '慈悲柱', side: 'right', theme: '擴張' },
  severity: { key: 'severity', zh: '嚴厲柱', side: 'left', theme: '收斂' },
  balance: { key: 'balance', zh: '平衡柱', side: 'middle', theme: '平衡' },
}

const TIERS = {
  supernal: { key: 'supernal', zh: '上三角', theme: '理念' },
  ethical: { key: 'ethical', zh: '倫理三角', theme: '價值與意志' },
  astral: { key: 'astral', zh: '星光三角', theme: '情感與想像' },
  material: { key: 'material', zh: '物質', theme: '現實' },
}

const SEPHIROTH = [
  { number: 1, key: 'kether', name: 'Kether', zh: '王冠', theme: '源頭、最純粹的意圖', planet: null, body: '原動天', pillar: 'balance', tier: 'supernal', layout: { x: 1, y: 0 } },
  { number: 2, key: 'chokmah', name: 'Chokmah', zh: '智慧', theme: '原始的動力、衝勁', planet: null, body: '黃道（恆星天）', pillar: 'mercy', tier: 'supernal', layout: { x: 2, y: 1 } },
  { number: 3, key: 'binah', name: 'Binah', zh: '理解', theme: '成形、界線、承接', planet: 'saturn', body: '土星', pillar: 'severity', tier: 'supernal', layout: { x: 0, y: 1 } },
  { number: 4, key: 'chesed', name: 'Chesed', zh: '慈悲', theme: '擴張、建立秩序、給予', planet: 'jupiter', body: '木星', pillar: 'mercy', tier: 'ethical', layout: { x: 2, y: 2 } },
  { number: 5, key: 'geburah', name: 'Geburah', zh: '嚴厲', theme: '削減、力量、裁斷', planet: 'mars', body: '火星', pillar: 'severity', tier: 'ethical', layout: { x: 0, y: 2 } },
  { number: 6, key: 'tiphareth', name: 'Tiphareth', zh: '美', theme: '核心、平衡、自我', planet: 'sun', body: '太陽', pillar: 'balance', tier: 'ethical', layout: { x: 1, y: 3 } },
  { number: 7, key: 'netzach', name: 'Netzach', zh: '勝利', theme: '渴望、情感、吸引', planet: 'venus', body: '金星', pillar: 'mercy', tier: 'astral', layout: { x: 2, y: 4 } },
  { number: 8, key: 'hod', name: 'Hod', zh: '榮耀', theme: '思考、語言、分析', planet: 'mercury', body: '水星', pillar: 'severity', tier: 'astral', layout: { x: 0, y: 4 } },
  { number: 9, key: 'yesod', name: 'Yesod', zh: '基礎', theme: '潛意識、習慣、想像', planet: 'moon', body: '月亮', pillar: 'balance', tier: 'astral', layout: { x: 1, y: 5 } },
  { number: 10, key: 'malkuth', name: 'Malkuth', zh: '王國', theme: '現實、身體、結果', planet: null, body: '地球（四元素）', pillar: 'balance', tier: 'material', layout: { x: 1, y: 6 } },
]

// 22 條路徑：number、連接的兩個質點、佔用的大牌
const PATHS = [
  { number: 11, from: 1, to: 2, cardSlug: 'fool' },
  { number: 12, from: 1, to: 3, cardSlug: 'magus' },
  { number: 13, from: 1, to: 6, cardSlug: 'priestess' },
  { number: 14, from: 2, to: 3, cardSlug: 'empress' },
  { number: 15, from: 2, to: 6, cardSlug: 'star' },
  { number: 16, from: 2, to: 4, cardSlug: 'hierophant' },
  { number: 17, from: 3, to: 6, cardSlug: 'lovers' },
  { number: 18, from: 3, to: 5, cardSlug: 'chariot' },
  { number: 19, from: 4, to: 5, cardSlug: 'lust' },
  { number: 20, from: 4, to: 6, cardSlug: 'hermit' },
  { number: 21, from: 4, to: 7, cardSlug: 'fortune' },
  { number: 22, from: 5, to: 6, cardSlug: 'adjustment' },
  { number: 23, from: 5, to: 8, cardSlug: 'hanged-man' },
  { number: 24, from: 6, to: 7, cardSlug: 'death' },
  { number: 25, from: 6, to: 9, cardSlug: 'art' },
  { number: 26, from: 6, to: 8, cardSlug: 'devil' },
  { number: 27, from: 7, to: 8, cardSlug: 'tower' },
  { number: 28, from: 7, to: 9, cardSlug: 'emperor' },
  { number: 29, from: 7, to: 10, cardSlug: 'moon' },
  { number: 30, from: 8, to: 9, cardSlug: 'sun' },
  { number: 31, from: 8, to: 10, cardSlug: 'aeon' },
  { number: 32, from: 9, to: 10, cardSlug: 'universe' },
]

// 四界：小牌的花色落在哪一界
const WORLDS = {
  wands: { key: 'atziluth', name: 'Atziluth', zh: '原型界', theme: '意志與原始動力' },
  cups: { key: 'briah', name: 'Briah', zh: '創造界', theme: '情感與構想' },
  swords: { key: 'yetzirah', name: 'Yetzirah', zh: '形成界', theme: '思考與規劃' },
  disks: { key: 'assiah', name: 'Assiah', zh: '行動界', theme: '物質與落實' },
}

const sephirahByNumber = Object.fromEntries(SEPHIROTH.map((s) => [s.number, s]))
const pathByNumber = Object.fromEntries(PATHS.map((p) => [p.number, p]))

// 兩個質點之間有沒有路徑相連（不分方向）
function pathBetween(a, b) {
  return PATHS.find((p) => (p.from === a && p.to === b) || (p.from === b && p.to === a)) || null
}

module.exports = deepFreeze({ PILLARS, TIERS, SEPHIROTH, PATHS, WORLDS, sephirahByNumber, pathByNumber, pathBetween })
