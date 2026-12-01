// 人際領域．同花色（聖杯 × 聖杯）：14 × 13 = 182 組
// 短語表在 ../_phrases/social.js，組合規則在 ../_phrases/build.js（v11 起由產生器統一，原本手寫在 cups.js）
const { buildSame } = require('../_phrases/build')
const table = require('../_phrases/social')

module.exports = { COMBOS: buildSame('cups', table) }
