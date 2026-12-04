// 托特塔羅的牌陣（v30 3-6），沿用塔羅 src/data/spreads.js 的資料形狀：
//   key、name、cardCount、description、grid、positions[{ key, label, prompt, weight, layout }]、relations
// - relations：元素尊貴（規則 T1）看誰和誰相鄰；kind 沿用塔羅的關係種類，另加 dignity（單純相鄰比尊貴）。
// - elements-5 的位置帶 element：牌元素和位置相同時「得位」（規則 T2）。
// - single 的 companion：今日旬牌（不是抽的），由後端依抽牌時間算出，放在旁邊一起看（規則 T1 只和它比）。
// - celtic-cross 的位置與 7 組關係沿用塔羅（doc/v06），每張牌在每個位置顯示自己的提示（cards.js 的 celticHints，D9）。
// - 專屬牌陣 tree-of-life、zodiac-12 在階段 6 加入。

const { deepFreeze } = require('../../lib/deepFreeze')
const tarotSpreads = require('../spreads')

const tarotCeltic = tarotSpreads.find((s) => s.key === 'celtic-cross')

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
    companion: { key: 'decan', label: '今日旬牌', prompt: '抽牌當下太陽所在的旬，代表此刻天上的主調', layout: { col: 2, row: 1 } },
    relations: [],
  },
  {
    key: 'dignity-3',
    name: '三張元素尊貴',
    cardCount: 3,
    description: '中間是主牌，兩旁的牌決定它發揮得好還是受阻，是托特最常見的讀法。',
    grid: { cols: 3, rows: 1 },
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
    positions: structuredClone(tarotCeltic.positions),
    relations: structuredClone(tarotCeltic.relations),
  },
]

const spreadByKey = new Map(spreads.map((s) => [s.key, s]))

module.exports = deepFreeze({ spreads, spreadByKey })
