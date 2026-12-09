// v32 小助手的長度控制（計畫書 2-5、D4）：每次只送「摘要＋最近約 8k token 的原文」給 AI。
// 超出視窗、還沒併進摘要的舊訊息，先用小助手的模型壓進摘要（聊天室的 summary／summaryUpTo），原文照樣留在資料庫給使用者看。
// token 用字數估算：中日韓文字約 1 字 1 token，其他約 4 個字元 1 token（不另外呼叫 tokenizer）。
const { LIMITS } = require('./config')

// 中日韓文字與全形符號：U+3000～U+9FFF、韓文 U+AC00～U+D7AF、相容漢字 U+F900～U+FAFF、全形 U+FF00～U+FFEF
const CJK_RANGES = [[0x3000, 0x9fff], [0xac00, 0xd7af], [0xf900, 0xfaff], [0xff00, 0xffef]]
const CJK = new RegExp(`[${CJK_RANGES.map(([from, to]) => `${String.fromCodePoint(from)}-${String.fromCodePoint(to)}`).join('')}]`, 'g')

function estimateTokens(text) {
  const value = String(text || '')
  const cjk = (value.match(CJK) || []).length
  return cjk + Math.ceil((value.length - cjk) / 4)
}

/**
 * messages：聊天室裡還沒併進摘要的訊息（舊到新，不含這次的問題）。
 * 回傳 { recent（要原文送出的）, overflow（要併進摘要的，舊到新） }。
 * 從最新的往回加，超過 budget 就停；一組問答不拆開（第一則是 AI 回答時一起歸到 overflow）
 */
function splitHistory(messages, budget = LIMITS.recentTokens) {
  let used = 0
  let cut = messages.length
  for (let i = messages.length - 1; i >= 0; i--) {
    const cost = estimateTokens(messages[i].content) + 4
    if (used + cost > budget) break
    used += cost
    cut = i
  }
  // 視窗的第一則不能是 AI 回答（前面的問題被切掉了）
  while (cut < messages.length && messages[cut].role !== 'user') cut++
  return { recent: messages.slice(cut), overflow: messages.slice(0, cut) }
}

// 送給 AI 的歷史：只要文字（工具結果、搜尋結果不留在之後的回合，2-5）；中途出錯的空回答略過
function toChatMessages(messages) {
  return messages
    .filter((message) => message.content && (message.role === 'user' || message.role === 'assistant'))
    .map((message) => ({ role: message.role, content: String(message.content) }))
}

// 聊天室快滿了／滿了（2-5）
function conversationState(conversation) {
  const count = conversation.messageCount || 0
  const tokens = conversation.tokenEstimate || 0
  return {
    nearLimit: count >= LIMITS.nearMessages || tokens >= LIMITS.nearTokens,
    full: count >= LIMITS.conversationMessages || tokens >= LIMITS.conversationTokens,
  }
}

// 沒有 AI 摘要時（例如很短的聊天室就按「接續」）：最近幾則的節錄當成摘要，不花錢
function fallbackSummary(messages, maxChars = LIMITS.summaryChars) {
  const lines = []
  let used = 0
  for (const message of [...messages].reverse()) {
    const line = `- ${message.role === 'user' ? '使用者問' : '小助手答'}：${String(message.content || '').replace(/\s+/g, ' ').slice(0, 160)}`
    if (used + line.length > maxChars) break
    lines.unshift(line)
    used += line.length
  }
  return lines.join('\n')
}

module.exports = { estimateTokens, splitHistory, toChatMessages, conversationState, fallbackSummary }
