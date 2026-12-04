// 托特塔羅的牌陣（v30 3-6），沿用塔羅 src/data/spreads.js 的資料形狀：
//   key、name、cardCount、description、grid、positions[{ key, label, prompt, weight, layout }]、relations
// - relations：元素尊貴（規則 T1）看誰和誰相鄰；kind 沿用塔羅的關係種類，另加 dignity（單純相鄰比尊貴）。
// - elements-5 的位置帶 element：牌元素和位置相同時「得位」（規則 T2）。
// - single 的 companion：今日旬牌（不是抽的），由後端依抽牌時間算出，放在旁邊一起看（規則 T1 只和它比）。
// - celtic-cross 的位置與 7 組關係沿用塔羅（doc/v06），每張牌在每個位置顯示自己的提示（cards.js 的 celticHints，D9）。
// - 專屬牌陣（階段 6，規則 T9）：
//   tree-of-life：一個質點一張牌，位置帶 sephirah；relations 是樹上真正有路徑相連的質點對（22 條，kind 'path'）。
//   zodiac-12：一宮一張牌，位置帶 house 與自然星座 sign；第 1 宮在左側中間、逆時針排列（同星盤）；
//     relations 是相鄰的宮（kind 'dignity'）與對宮（kind 'opposition'）；centerPanel 是中間 2×2 留給今日星空與本命旬的區塊。
// - drawModes：可用的抽牌方式（同雷諾曼）：auto 自動、fan 扇形挑牌、input 輸入實體牌。黃道十二宮要挑 12 張，不提供扇形（3-6）。

const { deepFreeze } = require('../../lib/deepFreeze')
const tarotSpreads = require('../spreads')
const { SEPHIROTH, PATHS } = require('./treeOfLife')
const { SIGNS } = require('./astrology')

const ALL_MODES = ['auto', 'fan', 'input']

const tarotCeltic = tarotSpreads.find((s) => s.key === 'celtic-cross')

// 生命之樹牌陣的位置（3-6）：質點編號 → 名稱、提示、權重。核心 Tiphareth 最重，結果 Malkuth 次之
const TREE_POSITIONS = {
  1: { label: '源頭', prompt: '這件事最初、最純粹的意圖', weight: 0.085 },
  2: { label: '動力', prompt: '推動事情的原始衝勁', weight: 0.085 },
  3: { label: '成形', prompt: '讓事情成形的界線與條件', weight: 0.085 },
  4: { label: '擴張', prompt: '可以擴張、給予與建立的地方', weight: 0.085 },
  5: { label: '削減', prompt: '需要削減、裁斷或正面迎擊的地方', weight: 0.085 },
  6: { label: '核心', prompt: '整件事的核心，也是你真正的自我', weight: 0.19 },
  7: { label: '渴望', prompt: '情感、渴望與吸引你的東西', weight: 0.085 },
  8: { label: '思考', prompt: '想法、溝通與分析', weight: 0.085 },
  9: { label: '潛意識', prompt: '潛意識、習慣與想像', weight: 0.085 },
  10: { label: '結果', prompt: '最後落到現實的結果', weight: 0.13 },
}

// 黃道十二宮牌陣（3-6）：自然宮位的生活主題，第 1 宮對應牡羊座、依序到第 12 宮雙魚座
const HOUSES = [
  { label: '自我', prompt: '你的狀態，以及給人的第一印象' },
  { label: '財物', prompt: '金錢、資源與你重視的價值' },
  { label: '溝通', prompt: '溝通、學習、手足與日常往來' },
  { label: '家庭', prompt: '家庭、根基與內心的安全感' },
  { label: '創造', prompt: '創作、戀愛、娛樂與表現自己' },
  { label: '日常', prompt: '工作日常、健康與生活習慣' },
  { label: '伴侶', prompt: '伴侶、合作與一對一的關係' },
  { label: '共享', prompt: '共享的資源、親密與深層的轉變' },
  { label: '遠方', prompt: '遠行、進修、信念與更大的視野' },
  { label: '事業', prompt: '事業、名聲與在社會上的位置' },
  { label: '群體', prompt: '朋友、群體與對未來的願景' },
  { label: '隱藏', prompt: '潛意識、隱藏的事與需要休息的地方' },
]
// 4×4 外圈 12 格：第 1 宮在左側中間（地平線下方），逆時針往下走，和星盤方向一致；對宮對稱於中心
const ZODIAC_CELLS = [
  { col: 1, row: 3 }, { col: 1, row: 4 }, { col: 2, row: 4 }, { col: 3, row: 4 },
  { col: 4, row: 4 }, { col: 4, row: 3 }, { col: 4, row: 2 }, { col: 4, row: 1 },
  { col: 3, row: 1 }, { col: 2, row: 1 }, { col: 1, row: 1 }, { col: 1, row: 2 },
]

const spreads = [
  {
    key: 'single',
    name: '單張與今日星空',
    cardCount: 1,
    description: '抽一張牌，和今日太陽所在的旬牌並列，看這件事和當下天象的關係。',
    grid: { cols: 2, rows: 1 },
    positions: [
      { key: 'card', label: '抽到的牌', prompt: '這件事目前最核心的能量', weight: 1, layout: { col: 1, row: 1 } },
    ],
    drawModes: ALL_MODES,
    companion: { key: 'decan', label: '今日旬牌', prompt: '抽牌當下太陽所在的旬，代表此刻天上的主調', layout: { col: 2, row: 1 } },
    relations: [],
  },
  {
    key: 'dignity-3',
    name: '三張元素尊貴',
    cardCount: 3,
    description: '中間是主牌，兩旁的牌決定它發揮得好還是受阻，是托特最常見的讀法。',
    grid: { cols: 3, rows: 1 },
    drawModes: ALL_MODES,
    positions: [
      { key: 'left', label: '左側影響', prompt: '從一邊推動或牽制主牌的力量', weight: 0.25, layout: { col: 1, row: 1 } },
      { key: 'center', label: '主牌', prompt: '這件事的核心，發揮得好不好看兩旁', weight: 0.5, layout: { col: 2, row: 1 } },
      { key: 'right', label: '右側影響', prompt: '從另一邊推動或牽制主牌的力量', weight: 0.25, layout: { col: 3, row: 1 } },
    ],
    relations: [
      { from: 0, to: 1, kind: 'dignity' },
      { from: 1, to: 2, kind: 'dignity' },
    ],
  },
  {
    key: 'elements-5',
    name: '四元素十字',
    cardCount: 5,
    description: '中心是核心，四方各看一種元素：想法、行動、現實與感受。',
    grid: { cols: 3, rows: 3 },
    drawModes: ALL_MODES,
    positions: [
      { key: 'core', label: '核心', prompt: '這件事的中心', weight: 0.32, layout: { col: 2, row: 2 } },
      { key: 'air', label: '風：想法', prompt: '你怎麼想、怎麼溝通與判斷', weight: 0.17, element: 'air', layout: { col: 2, row: 1 } },
      { key: 'fire', label: '火：行動', prompt: '你的意志、動力與做法', weight: 0.17, element: 'fire', layout: { col: 3, row: 2 } },
      { key: 'earth', label: '土：現實', prompt: '資源、身體與實際條件', weight: 0.17, element: 'earth', layout: { col: 2, row: 3 } },
      { key: 'water', label: '水：感受', prompt: '情緒、關係與內心的需要', weight: 0.17, element: 'water', layout: { col: 1, row: 2 } },
    ],
    relations: [
      { from: 0, to: 1, kind: 'dignity' },
      { from: 0, to: 2, kind: 'dignity' },
      { from: 0, to: 3, kind: 'dignity' },
      { from: 0, to: 4, kind: 'dignity' },
    ],
  },
  {
    key: 'celtic-cross',
    name: '凱爾特十字',
    cardCount: 10,
    description: '最完整的經典牌陣：現況、阻礙、根源、內心想要的、環境與可能的走向。每張牌在每個位置都有自己的提示。',
    // 深拷貝：下面 deepFreeze 只凍結自己這份，不能連帶凍住塔羅 src/data/spreads.js 的 grid、layout
    grid: structuredClone(tarotCeltic.grid),
    drawModes: ALL_MODES,
    positions: structuredClone(tarotCeltic.positions),
    relations: structuredClone(tarotCeltic.relations),
  },
  {
    key: 'tree-of-life',
    name: '生命之樹',
    cardCount: 10,
    description: '一個質點放一張牌，從源頭的意圖一路看到落在現實的結果；樹上相連的位置互相影響。',
    grid: { cols: 3, rows: 7 },
    drawModes: ALL_MODES,
    positions: SEPHIROTH.map((s) => ({
      key: s.key,
      label: TREE_POSITIONS[s.number].label,
      prompt: TREE_POSITIONS[s.number].prompt,
      weight: TREE_POSITIONS[s.number].weight,
      sephirah: s.number,
      layout: { col: s.layout.x + 1, row: s.layout.y + 1 },
    })),
    // 位置 index＝質點編號 − 1
    relations: PATHS.map((p) => ({ from: p.from - 1, to: p.to - 1, kind: 'path', path: p.number })),
  },
  {
    key: 'zodiac-12',
    name: '黃道十二宮',
    cardCount: 12,
    description: '一宮一張牌，看生活的十二個面向；每一宮對應一個星座，牌和宮的星座相同時特別有力。',
    grid: { cols: 4, rows: 4 },
    drawModes: ['auto', 'input'],
    positions: HOUSES.map((h, i) => ({
      key: `house-${i + 1}`,
      label: `第 ${i + 1} 宮・${h.label}`,
      prompt: h.prompt,
      weight: i === 0 ? 0.12 : 0.08,
      house: i + 1,
      sign: SIGNS[i].key,
      layout: ZODIAC_CELLS[i],
    })),
    relations: [
      ...HOUSES.map((_, i) => ({ from: i, to: (i + 1) % 12, kind: 'dignity' })),
      ...HOUSES.slice(0, 6).map((_, i) => ({ from: i, to: i + 6, kind: 'opposition' })),
    ],
    centerPanel: { key: 'sky', label: '今日星空與本命旬', layout: { col: 2, row: 2, colSpan: 2, rowSpan: 2 } },
  },
]

const spreadByKey = new Map(spreads.map((s) => [s.key, s]))

module.exports = deepFreeze({ spreads, spreadByKey })
