// 是非題的主題牌（2026-12-04）：主題牌陣的主題牌是分岔路、雲這類「要停下來」的牌時，
// 是非題的答案偏向先停下來，不能只看吉凶張數（音樂＋分岔路＋鸛鳥 2 吉 1 中性，原本被說成「偏順利」）。
// 只產生結構化結果，文字在 formatter.js。
const { PAUSE_THEME_CARDS } = require('../../../data/lenormand/ruleConfig')

/**
 * @param questionType analyzeQuestionType 的結果
 * @param items [{ index, card, position }]
 * @returns {{ kind: 'pause', index: number, cardId: number } | null}
 */
function analyzeAnswer({ questionType, items }) {
  if (!questionType?.kinds?.includes('yesNo')) return null
  const theme = items.find((item) => item.position?.key === 'theme')
  if (!theme || !PAUSE_THEME_CARDS[theme.card.id]) return null
  return { kind: 'pause', index: theme.index, cardId: theme.card.id }
}

module.exports = { analyzeAnswer }
