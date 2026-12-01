// 學業領域．同花色（寶劍 × 寶劍）：14 × 13 = 182 組
// 短語表在 ../_phrases/study.js，組合規則在 ../_phrases/build.js（v11 起由產生器統一，原本手寫在 swords.js）
const { buildSame } = require('../_phrases/build')
const table = require('../_phrases/study')

module.exports = { COMBOS: buildSame('swords', table) }
