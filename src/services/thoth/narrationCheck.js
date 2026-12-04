// 托特 AI 解讀寫完的程式檢查（v30 階段 8，詳見 doc/v30-thoth-tarot-plan.md 3-10）。
// 第一版只抓明顯錯誤，結果只給前端與統計參考，不擋顯示、不重寫：
//   orientation  寫出正位／逆位（托特沒有正逆位，受阻看元素尊貴）
//   waiteNames   用了偉特的牌名或階級
//   noDecanCard  結果頁有今日旬牌，解讀卻完全沒提到（寫出牌名，或「今日／今天的旬牌」；只寫「本命旬牌」不算，api-reviewer 2026-12-04）
const { cardBySlug } = require('../../data/thoth/cards')

const ORIENTATION = /正位|逆位/
// 偉特的牌名。力量、正義、節制、審判、世界是一般用語（「力量順利發揮」「節制開支」「全世界」），
// 只有加了引號、或後面接「牌」時才算；魔術師、命運之輪、侍者、國王、錢幣在托特的解讀裡不會自然出現，直接算。
// 「騎士」不收：托特本來就有騎士（相當於偉特的國王）
const WAITE_PLAIN = /魔術師|命運之輪|侍者|國王|錢幣/
// 「牌面」「牌陣」不算（「這股力量牌面上看得出來」）
const WAITE_QUOTED = /[「『](?:力量|正義|節制|審判|世界)[」』]|(?:力量|正義|節制|審判|世界)牌(?![面陣])/

// 「今日旬牌」「今天太陽走到的那張旬牌」都算；中間夾「本」的（「今天也是你的本命旬牌」）不算
const TODAY_DECAN = /今[日天][^。！？\n本]{0,10}旬牌/

function checkThothNarration(text, { decanCard = null } = {}) {
  const content = String(text || '')
  const checks = []
  if (ORIENTATION.test(content)) checks.push('orientation')
  if (WAITE_PLAIN.test(content) || WAITE_QUOTED.test(content)) checks.push('waiteNames')
  const decan = decanCard ? cardBySlug.get(decanCard) : null
  if (decan && !content.includes(decan.nameZh) && !TODAY_DECAN.test(content)) checks.push('noDecanCard')
  return checks
}

module.exports = { checkThothNarration }
