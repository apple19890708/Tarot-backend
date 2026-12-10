// v32 AI 小助手 API（詳見 doc/v32-ai-assistant-plan.md 2-7）。掛在 /api/assistant，整個 router 要登入，只看得到自己的。
//
//   GET    /usage                         今天剩幾則、幾次搜尋、是否因月預算暫停
//   GET    /conversations?cursor=         聊天室列表（第一頁另外附釘選的）
//   POST   /conversations                 開新聊天室（AI 權限；可帶 continueFrom 接續）
//   GET    /conversations/:id             單一聊天室
//   GET    /conversations/:id/messages    訊息（新到舊，?before= 分頁）
//   PATCH  /conversations/:id             改名、釘選
//   DELETE /conversations/:id             刪除聊天室與訊息
//   POST   /conversations/:id/messages    送出問題（AI 權限）→ NDJSON 串流
//
// 讀、改名、刪除只要登入：被收回 AI 權限的人仍然看得到、刪得掉自己的紀錄。
// 送出問題的順序（CLAUDE.md、aiStream.js）：一開始 watchClose → 驗證 → 固定答案／共用快取（不扣次數）→
// 上鎖（同一人所有聊天室一把）→ 檢查每日次數與月預算 → 呼叫 AI 前再確認沒有中斷 → streamAiResponse（中斷停止計費、出錯退還）。
const express = require('express')
const mongoose = require('mongoose')
const { rateLimit } = require('express-rate-limit')

const ConversationModel = require('../models/AssistantConversation')
const MessageModel = require('../models/AssistantMessage')
const AnswerCacheModel = require('../models/AssistantAnswerCache')
const FeedbackModel = require('../models/AssistantFeedback')
const { FEEDBACK_REASONS } = FeedbackModel
const MarketAiUsage = require('../models/MarketAiUsage')
const { userCanUseAi } = require('../middleware/auth')
const { isNarrationAvailable, streamChat } = require('../services/narrationService')
const { streamAiResponse, watchClose, endAborted } = require('../services/aiStream')
const { startNdjson } = require('../lib/ndjsonStream')
const { LIMITS } = require('../services/assistant/config')
const { createAssistantQuota } = require('../services/assistant/quota')
const { createKnowledge } = require('../services/assistant/knowledge')
const { parseContext, resolveContext, cacheScopeOf, isRecordId, storedRefs, contextFromStored, TEXT_STRIP } = require('../services/assistant/context')
const { createToolRunner, PUBLIC_TOOLS } = require('../services/assistant/tools')
const { runAssistantTurn, summarize, mergeUsage } = require('../services/assistant/chat')
const { buildSystemMessage, buildSummaryMessages } = require('../services/assistant/prompt')
const { estimateTokens, splitHistory, toChatMessages, conversationState, fallbackSummary } = require('../services/assistant/history')
const { questionCacheable, answerCacheable, contentVersion, cacheKey } = require('../services/assistant/cachePolicy')
const { SYSTEM_PROMPT, AUTO_SEARCH_INSTRUCTIONS, NO_SEARCH_INSTRUCTIONS } = require('../services/assistant/prompt')
const { ASSISTANT_MODEL, ASSISTANT_STRONG_MODEL, priceOf } = require('../services/assistant/config')
const { pickAssistantModel } = require('../services/assistant/routing')
const { cleanAiText } = require('../lib/zhText')
const { capListItems, stripLeakedLabels } = require('../services/assistant/answerFormat')
// 回答對到頁面新聞至少幾則才算新聞列表（列表最多 8 則的整理只對新聞列表做）
const NEWS_LIST_MIN = 5

const AI_DENIED = 'AI 小助手需要管理者開通 AI 權限，請聯絡管理者。'
const NOT_FOUND = '找不到這個聊天室，可能已經刪除，請重新整理。'
const MESSAGE_NOT_FOUND = '找不到這則訊息，可能已經更新，請重新整理。'
// 同一人上一則還在產生、5 秒內沒有停下來（aiStream 的 BUSY_MESSAGE 寫的是「AI 解讀」，小助手另外寫）
const BUSY = '上一則還在回答中，請等它完成，或按停止後再送出。'
const FULL_MESSAGE = '這個聊天室已經很長了，請開新聊天室並接續。'
// 標題不收的字元：控制字元與雙向覆寫（N9），和畫面標籤共用 context.js 的 TEXT_STRIP
const TITLE_STRIP = TEXT_STRIP
// 問題保留換行與 tab，只拿掉雙向覆寫與其他控制字元（含 C1：\u0085、CSI \u009b，匯出到終端機時會被解讀，2026-12-10 審查）
const CONTENT_STRIP = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g
const PAGE_SIZE = 20
const MESSAGE_PAGE_SIZE = 30
// 載入歷史時最多看幾則（還沒併進摘要的）；超過的會在下一次被併進摘要
const HISTORY_LOAD = 80

const CONVERSATION_FIELDS = 'title pinned messageCount tokenEstimate lastMessageAt createdAt continuedFrom summary summaryUpTo'
const MESSAGE_FIELDS = 'conversation role content contextLabel citations searchedAt autoSearched tools status source suggestSearch truncated feedback createdAt'

// 每個會員每分鐘的上限（記憶體計數，Cloud Run 多實例各算各的，只當第一道；每日次數以資料庫為準）
function createUserLimiter({ limit, message }) {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => `assistant:${req.auth?.userId}`,
    message: { message },
  })
}

function defaultCanUseStock(user) {
  if (!user || user.disabled) return false
  if (typeof user.canUseStock === 'function') return user.canUseStock()
  return user.role === 'admin' || Boolean(user.stockAccess)
}

function conversationJSON(conversation) {
  const state = conversationState(conversation)
  return {
    id: String(conversation._id),
    title: conversation.title || '',
    pinned: Boolean(conversation.pinned),
    messageCount: conversation.messageCount || 0,
    lastMessageAt: conversation.lastMessageAt,
    createdAt: conversation.createdAt,
    continuedFrom: conversation.continuedFrom ? String(conversation.continuedFrom) : null,
    nearLimit: state.nearLimit,
    full: state.full,
  }
}

function messageJSON(message) {
  return {
    id: String(message._id),
    conversationId: String(message.conversation),
    role: message.role,
    content: message.content || '',
    contextLabel: message.contextLabel || '',
    citations: (message.citations || []).map(({ title, url }) => ({ title, url })),
    searchedAt: message.searchedAt || null,
    tools: [...(message.tools || [])],
    status: message.status || 'complete',
    source: message.source ?? null,
    suggestSearch: Boolean(message.suggestSearch),
    autoSearched: Boolean(message.autoSearched),
    feedback: message.feedback === 'up' || message.feedback === 'down' ? message.feedback : null,
    truncated: Boolean(message.truncated),
    createdAt: message.createdAt,
  }
}

// 列表的游標：最後活動時間＋id，編成不透明字串
const encodeCursor = (conversation) => Buffer.from(`${new Date(conversation.lastMessageAt).getTime()}.${conversation._id}`).toString('base64url')
function decodeCursor(raw) {
  if (typeof raw !== 'string' || raw.length > 64) return null
  const [ms, id] = Buffer.from(raw, 'base64url').toString('utf8').split('.')
  const time = Number(ms)
  if (!Number.isSafeInteger(time) || !isRecordId(id)) return null
  return { at: new Date(time), id }
}

/**
 * 依賴都可以注入，測試不必連資料庫、絕不呼叫 OpenRouter：
 *   ai.stream 是 streamChat 形狀的函式（測試給假串流）；records、findTarotCard、market 由 server.js 接上
 */
function createAssistantRouter({
  requireAuth,
  ensureDatabase = () => true,
  Conversation = ConversationModel,
  Message = MessageModel,
  AnswerCache = AnswerCacheModel,
  quota = createAssistantQuota({ Usage: MarketAiUsage }),
  ai = { isAvailable: isNarrationAvailable, stream: streamChat },
  knowledge = createKnowledge(),
  records = {},
  findTarotCard = null,
  market = null,
  // 財經新聞頁（2026-12-10）：createNewsLookup 的結果（overview、search、citationsIn）
  news = null,
  // 回饋（2026-12-10）
  Feedback = FeedbackModel,
  canUseStock = defaultCanUseStock,
  // 分流的模型（routing.js 的 models）：評測腳本用來強制同一個模型；正式環境不傳，用 config 的設定
  models = {},
  now = () => new Date(),
  sendLimiter = createUserLimiter({ limit: 10, message: '送出太頻繁了，請稍後再試。' }),
  createLimiter = createUserLimiter({ limit: 10, message: '開聊天室太頻繁了，請稍後再試。' }),
  feedbackLimiter = createUserLimiter({ limit: 30, message: '回饋送出太頻繁了，請稍後再試。' }),
} = {}) {
  if (typeof requireAuth !== 'function') throw new Error('createAssistantRouter 需要 requireAuth。')
  const router = express.Router()
  router.use(requireAuth)

  const deps = { knowledge, records, findTarotCard, market, news, canUseStock, now }
  // 共用快取的內容版本：提示詞、功能說明、名詞、手冊、模型任何一個改了，舊答案就不再命中（S1）
  // 上網查的說明會改變 AI 判斷「要不要查」，也算進去（2026-12-10）
  const cacheVersion = contentVersion([SYSTEM_PROMPT, AUTO_SEARCH_INSTRUCTIONS, NO_SEARCH_INSTRUCTIONS, knowledge.version || '', models.standard || ASSISTANT_MODEL, models.strong || ASSISTANT_STRONG_MODEL])

  const requireAi = (req, res, next) => (userCanUseAi(req.user) ? next() : res.status(403).json({ message: AI_DENIED }))

  async function findOwnConversation(id, userId) {
    if (!isRecordId(id)) return null
    return Conversation.findOne({ _id: id, user: userId }).select(CONVERSATION_FIELDS)
  }

  // 寫入新訊息後更新聊天室（則數、累計 token、最後活動時間、預設標題）。
  // 條件用路由的 userId：查聊天室時有 select 欄位，conversation.user 不在裡面（審查發現：用它會一筆都對不到）。
  // 聊天室已經刪掉（產生途中刪聊天室、刪帳號、超過 200 個被清掉）時回 null（介面 C），呼叫端要把剛寫的訊息刪掉
  async function touchConversation(conversation, userId, { added, tokens, title }) {
    const updated = await Conversation.findOneAndUpdate(
      { _id: conversation._id, user: userId },
      { $inc: { messageCount: added, tokenEstimate: Math.max(0, Math.round(tokens || 0)) }, $set: { lastMessageAt: now() } },
      { returnDocument: 'after' },
    )
    if (!updated) return null
    // 預設標題只在「現在還是空的」時寫入（N8：產生途中使用者改了名，不要被自動標題蓋掉）
    const autoTitle = String(title || '').replace(TITLE_STRIP, '').replace(/\s+/g, ' ').trim().slice(0, 20)
    if (!updated.title && autoTitle) {
      const titled = await Conversation.findOneAndUpdate({ _id: conversation._id, user: userId, title: { $in: ['', null] } }, { $set: { title: autoTitle } }, { returnDocument: 'after' })
      if (titled) return titled
    }
    return updated
  }

  // 聊天室不在了：這次寫進去的訊息一起刪掉，不留沒有聊天室的訊息（S4）
  async function dropOrphans(conversationId, userId) {
    await Message.deleteMany({ conversation: conversationId, user: userId })
  }

  // D6：每人最多 200 個，超過刪最舊的未釘選聊天室（連同訊息）
  async function trimConversations(userId) {
    const total = await Conversation.countDocuments({ user: userId })
    const excess = total - LIMITS.conversationsPerUser
    if (excess <= 0) return
    const oldest = await Conversation.find({ user: userId, pinned: { $ne: true } }).sort({ lastMessageAt: 1, _id: 1 }).limit(excess).select('_id')
    const ids = oldest.map((item) => item._id)
    if (!ids.length) return
    await Message.deleteMany({ user: userId, conversation: { $in: ids } })
    await Conversation.deleteMany({ user: userId, _id: { $in: ids } })
  }

  router.get('/usage', async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      res.json(await quota.usageFor(req.auth))
    } catch (error) {
      next(error)
    }
  })

  // ---- 聊天室 ----

  router.get('/conversations', async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const userId = req.auth.userId
      let cursor = null
      if (req.query.cursor !== undefined) {
        cursor = decodeCursor(req.query.cursor)
        if (!cursor) return res.status(400).json({ message: 'cursor 格式不正確。' })
      }
      const filter = { user: userId, pinned: { $ne: true } }
      if (cursor) filter.$or = [{ lastMessageAt: { $lt: cursor.at } }, { lastMessageAt: cursor.at, _id: { $lt: cursor.id } }]
      const rows = await Conversation.find(filter).sort({ lastMessageAt: -1, _id: -1 }).limit(PAGE_SIZE + 1).select(CONVERSATION_FIELDS)
      const page = rows.slice(0, PAGE_SIZE)
      const body = { conversations: page.map(conversationJSON), nextCursor: rows.length > PAGE_SIZE ? encodeCursor(page[page.length - 1]) : null }
      if (!cursor) {
        const pinned = await Conversation.find({ user: userId, pinned: true }).sort({ lastMessageAt: -1, _id: -1 }).limit(LIMITS.pinnedPerUser).select(CONVERSATION_FIELDS)
        body.pinned = pinned.map(conversationJSON)
      }
      res.json(body)
    } catch (error) {
      next(error)
    }
  })

  router.post('/conversations', requireAi, createLimiter, async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const userId = req.auth.userId
      const body = req.body || {}
      let summary = ''
      let continuedFrom = null
      if (body.continueFrom !== undefined && body.continueFrom !== null) {
        const source = await findOwnConversation(body.continueFrom, userId)
        if (!source) return res.status(404).json({ message: NOT_FOUND })
        continuedFrom = source._id
        // 來源的 AI 摘要只涵蓋到 summaryUpTo；之後最近的原文（最多 10 則）節錄接在後面，不花錢。
        // 沒有摘要（短聊天室）就只有節錄（M2：原本有摘要時只帶摘要，最近的對話整段漏掉）
        const recentFilter = { conversation: source._id, user: userId }
        if (source.summary && source.summaryUpTo) recentFilter.createdAt = { $gt: source.summaryUpTo }
        const recent = await Message.find(recentFilter).sort({ createdAt: -1, _id: -1 }).limit(10).select('role content').lean()
        const excerpt = fallbackSummary(recent.reverse())
        summary = [source.summary, excerpt && source.summary ? `最近的對話：\n${excerpt}` : excerpt].filter(Boolean).join('\n\n')
      }
      const conversation = await Conversation.create({ user: userId, summary, continuedFrom, lastMessageAt: now() })
      await trimConversations(userId)
      res.status(201).json({ conversation: conversationJSON(conversation) })
    } catch (error) {
      next(error)
    }
  })

  router.get('/conversations/:id', async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const conversation = await findOwnConversation(req.params.id, req.auth.userId)
      if (!conversation) return res.status(404).json({ message: NOT_FOUND })
      res.json({ conversation: conversationJSON(conversation) })
    } catch (error) {
      next(error)
    }
  })

  router.get('/conversations/:id/messages', async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const userId = req.auth.userId
      const conversation = await findOwnConversation(req.params.id, userId)
      if (!conversation) return res.status(404).json({ message: NOT_FOUND })
      const filter = { conversation: conversation._id, user: userId }
      if (req.query.before !== undefined) {
        if (!isRecordId(req.query.before)) return res.status(400).json({ message: 'before 格式不正確。' })
        const anchor = await Message.findOne({ _id: req.query.before, conversation: conversation._id, user: userId }).select('createdAt')
        if (!anchor) return res.status(404).json({ message: MESSAGE_NOT_FOUND })
        filter.$or = [{ createdAt: { $lt: anchor.createdAt } }, { createdAt: anchor.createdAt, _id: { $lt: anchor._id } }]
      }
      const rows = await Message.find(filter).sort({ createdAt: -1, _id: -1 }).limit(MESSAGE_PAGE_SIZE + 1).select(MESSAGE_FIELDS)
      res.json({ messages: rows.slice(0, MESSAGE_PAGE_SIZE).map(messageJSON), hasMore: rows.length > MESSAGE_PAGE_SIZE })
    } catch (error) {
      next(error)
    }
  })

  router.patch('/conversations/:id', async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const userId = req.auth.userId
      const body = req.body || {}
      const set = {}
      if (body.title !== undefined) {
        const title = typeof body.title === 'string' ? body.title.replace(TITLE_STRIP, '').trim() : ''
        if (!title || title.length > LIMITS.titleMax) return res.status(400).json({ message: `標題要 1～${LIMITS.titleMax} 字。` })
        set.title = title
      }
      if (body.pinned !== undefined) {
        if (typeof body.pinned !== 'boolean') return res.status(400).json({ message: 'pinned 要是 true 或 false。' })
        set.pinned = body.pinned
      }
      if (!Object.keys(set).length) return res.status(400).json({ message: '沒有要修改的欄位。' })
      const conversation = await findOwnConversation(req.params.id, userId)
      if (!conversation) return res.status(404).json({ message: NOT_FOUND })
      if (set.pinned && !conversation.pinned) {
        const pinned = await Conversation.countDocuments({ user: userId, pinned: true })
        if (pinned >= LIMITS.pinnedPerUser) return res.status(409).json({ code: 'PIN_LIMIT', message: `最多釘選 ${LIMITS.pinnedPerUser} 個聊天室。` })
      }
      const updated = await Conversation.findOneAndUpdate({ _id: conversation._id, user: userId }, { $set: set }, { returnDocument: 'after' }).select(CONVERSATION_FIELDS)
      if (!updated) return res.status(404).json({ message: NOT_FOUND })
      // 同時釘選好幾個（N3）：前面的數量檢查可能都通過；更新後再數一次，超過就把這個退回
      if (set.pinned && !conversation.pinned) {
        const pinnedNow = await Conversation.countDocuments({ user: userId, pinned: true })
        if (pinnedNow > LIMITS.pinnedPerUser) {
          // 只退回釘選；同一個請求的改名已經寫入，附上目前的聊天室讓前端照樣更新標題（審查）
          const reverted = await Conversation.findOneAndUpdate({ _id: conversation._id, user: userId }, { $set: { pinned: false } }, { returnDocument: 'after' }).select(CONVERSATION_FIELDS)
          return res.status(409).json({ code: 'PIN_LIMIT', message: `最多釘選 ${LIMITS.pinnedPerUser} 個聊天室。`, conversation: reverted ? conversationJSON(reverted) : null })
        }
      }
      res.json({ conversation: conversationJSON(updated) })
    } catch (error) {
      next(error)
    }
  })

  router.delete('/conversations/:id', async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const userId = req.auth.userId
      if (!isRecordId(req.params.id)) return res.status(404).json({ message: NOT_FOUND })
      const result = await Conversation.deleteOne({ _id: req.params.id, user: userId })
      if (!result?.deletedCount) return res.status(404).json({ message: NOT_FOUND })
      await Message.deleteMany({ conversation: req.params.id, user: userId })
      // 回饋一起刪：訊息不在了，使用者就沒有按鈕可以收回（2026-12-10 審查）
      await Feedback.deleteMany({ conversation: req.params.id, user: userId })
      res.json({ deleted: true })
    } catch (error) {
      next(error)
    }
  })

  // ---- 回饋（2026-12-10 使用者：「要有針對回復做出回饋，方便你後續校正」）----

  function parseFeedback(body) {
    if (body.rating !== 'up' && body.rating !== 'down') return { error: 'rating 要是 up 或 down。' }
    let reasons = []
    if (body.reasons !== undefined && body.reasons !== null) {
      if (!Array.isArray(body.reasons) || body.reasons.length > 5 || !body.reasons.every((reason) => typeof reason === 'string' && Object.hasOwn(FEEDBACK_REASONS, reason))) {
        return { error: '回饋原因不正確。' }
      }
      reasons = [...new Set(body.reasons)]
      if (reasons.length && body.rating === 'up') return { error: '只有「沒幫助」可以選原因。' }
    }
    let comment = ''
    if (body.comment !== undefined && body.comment !== null) {
      if (typeof body.comment !== 'string') return { error: '回饋文字格式不正確。' }
      comment = body.comment.replace(CONTENT_STRIP, '').trim()
      if (comment.length > LIMITS.feedbackCommentMax) return { error: `回饋文字最多 ${LIMITS.feedbackCommentMax} 字。` }
    }
    return { rating: body.rating, reasons, comment }
  }

  const feedbackJSON = (feedback) => ({
    rating: feedback.rating,
    reasons: feedback.reasons || [],
    comment: feedback.comment || '',
    updatedAt: feedback.updatedAt ? new Date(feedback.updatedAt).toISOString() : null,
  })

  async function findOwnReply(id, userId) {
    if (!isRecordId(id)) return null
    return Message.findOne({ _id: id, user: userId, role: 'assistant' })
  }

  // 回饋當下的快照：這則回答、它前面那個問題、當時附的畫面（依定位重新查，只查本人的）
  async function feedbackSnapshot(reply, userId, user) {
    const question = await Message.findOne({ conversation: reply.conversation, user: userId, role: 'user', createdAt: { $lte: reply.createdAt } })
      .sort({ createdAt: -1, _id: -1 })
      .select('content contextLabel contextRefs contextPage')
    let contextDigest = ''
    const context = question ? contextFromStored(question.contextRefs, question.contextPage) : null
    if (context) {
      const resolved = await resolveContext(context, { userId, user, deps, question: question.content }).catch((error) => {
        console.error('小助手回饋重新查畫面脈絡失敗：', error.message)
        return null
      })
      contextDigest = String(resolved?.text || '').slice(0, 3000)
    }
    return {
      question: String(question?.content || '').slice(0, 1000),
      answer: String(reply.content || '').slice(0, LIMITS.answerMax),
      answeredAt: reply.createdAt || null,
      status: reply.status || null,
      source: reply.source || null,
      contextLabel: question?.contextLabel || '',
      contextPage: question?.contextPage || null,
      contextRefs: question?.contextRefs || null,
      contextDigest,
      searchedAt: reply.searchedAt || null,
      autoSearched: Boolean(reply.autoSearched),
      tools: reply.tools || [],
      citations: (reply.citations || []).map(({ title, url }) => ({ title, url })),
      truncated: Boolean(reply.truncated),
      model: reply.usage?.model || null,
    }
  }

  // 給回饋（同一則重送就覆蓋）。只要登入、只能評自己的回答；不需要 AI 權限、不扣次數
  router.put('/messages/:id/feedback', feedbackLimiter, async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const userId = req.auth.userId
      const parsed = parseFeedback(req.body || {})
      if (parsed.error) return res.status(400).json({ message: parsed.error })
      const reply = await findOwnReply(req.params.id, userId)
      if (!reply) return res.status(404).json({ message: MESSAGE_NOT_FOUND })
      const existing = await Feedback.findOne({ user: userId, message: reply._id }).select('_id')
      if (!existing && (await Feedback.countDocuments({ user: userId })) >= LIMITS.feedbackPerUser) {
        return res.status(409).json({ code: 'FEEDBACK_LIMIT', message: `每人最多保留 ${LIMITS.feedbackPerUser} 則回饋。` })
      }
      // 快照只在第一次建（重送只改評分與原因，不再重查畫面脈絡）；每次送出都延長保存期限
      const update = {
        $set: { conversation: reply.conversation, rating: parsed.rating, reasons: parsed.reasons, comment: parsed.comment, expireAt: new Date(now().getTime() + LIMITS.feedbackKeepDays * 86_400_000) },
      }
      if (!existing) update.$setOnInsert = { snapshot: await feedbackSnapshot(reply, userId, req.user) }
      const filter = { user: userId, message: reply._id }
      let saved
      try {
        saved = await Feedback.findOneAndUpdate(filter, update, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true })
      } catch (error) {
        // 同一則同時送兩次：唯一索引擋下第二個新增，改成更新
        if (error?.code !== 11000) throw error
        saved = await Feedback.findOneAndUpdate(filter, update, { returnDocument: 'after' })
      }
      await Message.updateOne({ _id: reply._id, user: userId }, { $set: { feedback: parsed.rating } })
      res.json({ feedback: feedbackJSON(saved) })
    } catch (error) {
      next(error)
    }
  })

  router.delete('/messages/:id/feedback', async (req, res, next) => {
    try {
      if (!ensureDatabase(res)) return
      const userId = req.auth.userId
      if (!isRecordId(req.params.id)) return res.status(404).json({ message: MESSAGE_NOT_FOUND })
      // 回答已經被重新產生取代、不在了，也收得回自己的回饋（只刪本人的）
      const result = await Feedback.deleteOne({ user: userId, message: req.params.id })
      const reply = await findOwnReply(req.params.id, userId)
      if (!reply && !result?.deletedCount) return res.status(404).json({ message: MESSAGE_NOT_FOUND })
      if (reply) await Message.updateOne({ _id: reply._id, user: userId }, { $set: { feedback: null } })
      res.json({ deleted: true })
    } catch (error) {
      next(error)
    }
  })

  // ---- 送出問題 ----

  function parseMessageBody(body) {
    let content = null
    if (body.content !== undefined && body.content !== null) {
      if (typeof body.content !== 'string') return { error: '問題格式不正確。' }
      content = body.content.replace(CONTENT_STRIP, '').trim()
      if (content.length > LIMITS.contentMax) return { error: `問題最多 ${LIMITS.contentMax} 字。` }
      if (!content) content = null
    }
    let regenerateOf = null
    if (body.regenerateOf !== undefined && body.regenerateOf !== null) {
      if (!isRecordId(body.regenerateOf)) return { error: 'regenerateOf 格式不正確。' }
      regenerateOf = body.regenerateOf
    }
    if (body.search !== undefined && typeof body.search !== 'boolean') return { error: 'search 要是 true 或 false。' }
    // 介面 A：「還想問 → 問 AI」略過名詞的固定答案與共用快取，直接問 AI
    if (body.skipFixed !== undefined && typeof body.skipFixed !== 'boolean') return { error: 'skipFixed 要是 true 或 false。' }
    if (!content && !regenerateOf) return { error: '請輸入問題。' }
    const context = parseContext(body.context)
    if (context.error) return { error: context.error }
    if (context.dropped?.length) console.warn('小助手：畫面脈絡有格式不對的項目，當成沒附：', context.dropped.join('、'))
    return { content, regenerateOf, search: body.search === true, skipFixed: body.skipFixed === true, context: context.value }
  }

  // 固定答案、共用快取命中：一樣走串流（start → 一個 delta → done），不扣次數
  async function sendInstant(res, { req, conversation, question, answer, source, context, tools = [] }) {
    const userId = req.auth.userId
    const userMessage = await Message.create(userMessageFields({ conversation, userId, question, context }))
    const reply = await Message.create({ conversation: conversation._id, user: userId, role: 'assistant', content: answer, source, tools, status: 'complete' })
    const updated = await touchConversation(conversation, userId, { added: 2, tokens: 0, title: question })
    if (!updated) {
      await dropOrphans(conversation._id, userId)
      return res.status(404).json({ message: NOT_FOUND })
    }
    startNdjson(res)
    const write = (event) => res.write(`${JSON.stringify(event)}\n`)
    write({ type: 'start', userMessage: messageJSON(userMessage), assistantMessageId: String(reply._id), conversation: conversationJSON(updated) })
    write({ type: 'delta', text: answer })
    // 標頭已經送出：查用量失敗就不附，不能再交給全域錯誤處理（它會再設狀態碼）
    write({ type: 'done', message: messageJSON(reply), usage: await quota.usageFor(req.auth).catch(() => null), conversation: conversationJSON(updated) })
    res.end()
  }

  // 使用者那則訊息：問題、畫面標籤，以及畫面脈絡的定位（介面 B）
  function userMessageFields({ conversation, userId, question, context }) {
    return {
      conversation: conversation._id,
      user: userId,
      role: 'user',
      content: question,
      contextLabel: context?.label || '',
      contextRefs: storedRefs(context),
      contextPage: context?.page || null,
    }
  }

  // 重新產生：只能是最後一則 AI 回答，用它前面那個問題重答。回傳 { previous, userMessage } 或 { status, body }
  async function findRegenerateTarget(conversationId, userId, messageId) {
    const previous = await Message.findOne({ _id: messageId, conversation: conversationId, user: userId, role: 'assistant' })
    if (!previous) return { status: 404, body: { message: MESSAGE_NOT_FOUND } }
    const latest = await Message.findOne({ conversation: conversationId, user: userId }).sort({ createdAt: -1, _id: -1 }).select('_id')
    if (!latest || String(latest._id) !== String(previous._id)) return { status: 409, body: { code: 'NOT_LATEST', message: '只能重新產生最後一則回答。' } }
    const userMessage = await Message.findOne({ conversation: conversationId, user: userId, role: 'user', createdAt: { $lte: previous.createdAt }, _id: { $ne: previous._id } }).sort({ createdAt: -1, _id: -1 })
    if (!userMessage) return { status: 404, body: { message: MESSAGE_NOT_FOUND } }
    return { previous, userMessage }
  }

  router.post('/conversations/:id/messages', requireAi, sendLimiter, async (req, res, next) => {
    // 一開始就監聽斷線：等待（查資料、等鎖）期間斷線就不呼叫 AI
    const controller = watchClose(res)
    try {
      const parsed = parseMessageBody(req.body || {})
      if (parsed.error) return res.status(400).json({ message: parsed.error })
      if (!ensureDatabase(res)) return
      const userId = req.auth.userId
      const conversation = await findOwnConversation(req.params.id, userId)
      if (!conversation) return res.status(404).json({ message: NOT_FOUND })
      if (conversationState(conversation).full && !parsed.regenerateOf) {
        return res.status(409).json({ code: 'CONVERSATION_FULL', message: FULL_MESSAGE })
      }

      // 重新產生的對象在上鎖後才查：同一人前一則還在產生時，要等它存好（被取代時會存成 stopped）
      let question = parsed.content

      // 固定答案（D11）：問題剛好是名詞小辭典的名詞（快速提問 2026-12-09 拿掉）
      if (!parsed.regenerateOf && !parsed.search && !parsed.skipFixed) {
        const fixed = knowledge.matchFixed(question)
        if (fixed) return sendInstant(res, { req, conversation, question, answer: fixed.answer, source: 'site', context: parsed.context })
      }

      // 共用快取（2-10 第 6 項）：公開內容、聊天室的第一個問題、沒有上網查、沒講到「現在」。
      // 範圍只看畫面脈絡的種類（不必查資料）；「第一個問題」除了計數器，也實際確認聊天室裡還沒有訊息
      const scope = cacheScopeOf(parsed.context)
      let cacheable =
        Boolean(AnswerCache) &&
        !parsed.search &&
        !parsed.skipFixed &&
        !parsed.regenerateOf &&
        scope !== null &&
        !conversation.messageCount &&
        !conversation.summary &&
        !conversation.continuedFrom &&
        question.length <= LIMITS.cacheQuestionMax &&
        // 講到時間、日期、星空（旬牌、逆行、月相）的不共用：系統提示有現在時間，答案很快過時
        questionCacheable(question)
      if (cacheable) cacheable = !(await Message.findOne({ conversation: conversation._id, user: userId }).select('_id'))
      const key = cacheable ? cacheKey(question, scope, cacheVersion) : null
      if (key) {
        const hit = await Promise.resolve(AnswerCache.findOne({ key, expireAt: { $gt: now() } })).catch(() => null)
        if (hit?.answer) {
          void Promise.resolve(AnswerCache.updateOne({ _id: hit._id }, { $inc: { hits: 1 } })).catch(() => {})
          return sendInstant(res, { req, conversation, question, answer: hit.answer, source: 'cache', context: parsed.context, tools: [...(hit.tools || [])] })
        }
      }

      // 不把環境變數名稱給一般使用者看（log 才寫）
      if (!ai.isAvailable()) {
        console.error('AI 小助手尚未設定 OPENROUTER_API_KEY')
        return res.status(503).json({ code: 'AI_UNAVAILABLE', message: 'AI 小助手暫時無法使用，請稍後再試，或聯絡管理者。' })
      }

      // 同一人同時只能一個：先上鎖再檢查次數；新請求取代同一人進行中的舊請求，拿不到才 409
      if (!(await quota.takeOver(userId, controller))) {
        if (controller.signal.aborted) endAborted(res)
        else res.status(409).json({ code: 'BUSY', message: BUSY })
        return
      }
      try {
        const allowed = await quota.check(req.auth, { search: parsed.search })
        if (!allowed.allowed) return res.status(allowed.status).json({ code: allowed.code, message: allowed.message, usage: allowed.usage })
        // 自動上網查（2026-12-10）：今天還有上網查次數才讓 AI 要求（admin 不限）
        const autoSearch = !parsed.search && (req.auth.role === 'admin' || Number(allowed.usage?.searchRemaining) > 0)
        // 上鎖後重新讀聊天室與重新產生的對象：同一人連按兩次、或前一則剛存好時，等鎖前的檢查可能已經過時
        const current = await findOwnConversation(req.params.id, userId)
        if (!current) return res.status(404).json({ message: NOT_FOUND })
        if (conversationState(current).full && !parsed.regenerateOf) return res.status(409).json({ code: 'CONVERSATION_FULL', message: FULL_MESSAGE })
        let previous = null
        let userMessage = null
        let context = parsed.context
        if (parsed.regenerateOf) {
          const target = await findRegenerateTarget(current._id, userId, parsed.regenerateOf)
          if (target.status) return res.status(target.status).json(target.body)
          ;({ previous, userMessage } = target)
          question = userMessage.content
          // 介面 B：重新產生、上網查沒帶 context 時，用那則問題存下的定位重新查（舊訊息沒有＝沒附）
          if (!context) context = contextFromStored(userMessage.contextRefs, userMessage.contextPage)
        }
        // 畫面脈絡：依 id 自己查（只查本人的）。放在次數與預算檢查之後：用完的人不再觸發股票下載或重建紀錄
        const resolved = await resolveContext(context, { userId, user: req.user, deps, question })
        if (controller.signal.aborted) return endAborted(res)
        await answerWithAi({ req, res, controller, conversation: current, question, previous, userMessage, context, resolved, search: parsed.search, autoSearch, cacheKey: key })
      } finally {
        quota.release(userId)
      }
    } catch (error) {
      next(error)
    }
  })

  // 還沒開始產生就結束（AI 拒絕、開始前出錯、等待時斷線）：這次新存的問題刪掉，不留沒有回答的問題（S7）；
  // 前端重試時會再送一次，不刪的話歷史裡同一個問題會出現兩次
  async function answerWithAi(args) {
    const { req, conversation, question, userMessage: existingUser, context } = args
    const userId = req.auth.userId
    const userMessage = existingUser || (await Message.create(userMessageFields({ conversation, userId, question, context })))
    const state = { started: false }
    const dropQuestion = async () => {
      if (existingUser) return
      await Promise.resolve(Message.deleteOne({ _id: userMessage._id, conversation: conversation._id, user: userId })).catch((error) =>
        console.error('小助手刪除沒有回答的問題失敗：', error.message),
      )
    }
    try {
      const outcome = await streamAnswer({ ...args, userMessage, state, newQuestion: !existingUser })
      if (outcome === 'refused' || (outcome === 'aborted' && !state.started)) await dropQuestion()
    } catch (error) {
      if (!state.started) await dropQuestion()
      throw error
    }
  }

  async function streamAnswer({ req, res, controller, conversation, question, previous, userMessage, context, resolved, search, autoSearch = false, cacheKey: key, state, newQuestion }) {
    const userId = req.auth.userId
    const assistantId = new mongoose.Types.ObjectId()
    // 自動上網查時改成那一刻（2026-12-10）
    let searchedAt = search ? now() : null
    let autoSearched = false

    // 還沒併進摘要的歷史（不含這次的問題、不含要重新產生的那則）
    const exclude = new Set([String(userMessage._id), previous ? String(previous._id) : ''])
    const historyFilter = { conversation: conversation._id, user: userId }
    if (conversation.summaryUpTo) historyFilter.createdAt = { $gt: conversation.summaryUpTo }
    const loaded = await Message.find(historyFilter).sort({ createdAt: -1, _id: -1 }).limit(HISTORY_LOAD).select('role content status createdAt').lean()
    const history = loaded.reverse().filter((message) => !exclude.has(String(message._id)))
    // 超出視窗時一次切到預算的一半再摘要：之後幾則不用每則都再摘要一次（審查：否則 AI 呼叫數翻倍）
    let { recent, overflow } = splitHistory(history)
    if (overflow.length) ({ recent, overflow } = splitHistory(history, Math.floor(LIMITS.recentTokens / 2)))

    let writeEvent = () => {}
    let partial = ''
    let turn = null
    let searchPending = null
    let promptTokens = 0
    // 出錯時已經花掉的費用（退還次數，但要記進月預算）
    let failedUsage = null
    let failedModel = null
    // 已經跑完的各輪累計用量與這次的 assistant 用量紀錄（S3：中途停止時拿來記費用）
    let roundUsage = null
    let roundModel = null
    // 這一則挑到的模型（依題型）與「有沒有一輪 AI 沒跑完」：中途停止時估沒跑完那一輪的費用
    let route = null
    let roundsUnfinished = 0
    let assistantPending = null
    // 有沒有開始產生（送出標頭、記用量）
    let started = false

    // 存 AI 回答（完成、停止、出錯）；失敗只寫 log，回傳 null
    async function saveReply({ status, content }) {
      try {
        const reply = await Message.create({
          _id: assistantId,
          conversation: conversation._id,
          user: userId,
          role: 'assistant',
          // 停止、出錯時存的是串流途中的文字（partial），一樣修掉簡體字、英文虛詞與照抄的說明字樣（完成的已經修過，再修一次結果不變）
          content: stripLeakedLabels(cleanAiText(String(content || ''))).slice(0, LIMITS.answerMax),
          source: 'ai',
          status,
          tools: turn?.toolsUsed || [],
          citations: status === 'complete' ? turn?.citations || [] : [],
          searchedAt: status === 'complete' ? searchedAt : null,
          autoSearched: status === 'complete' && autoSearched,
          suggestSearch: status === 'complete' && Boolean(turn?.suggestSearch),
          truncated: status === 'complete' && Boolean(turn?.truncated),
          usage: { model: turn?.model || null, promptTokens: turn?.usage?.prompt_tokens ?? null, completionTokens: turn?.usage?.completion_tokens ?? null, cost: turn?.usage?.cost ?? null },
        })
        // 重新產生：新的存好才刪舊的
        if (previous) await Message.deleteOne({ _id: previous._id, conversation: conversation._id, user: userId })
        const added = (newQuestion ? 1 : 0) + 1 - (previous ? 1 : 0)
        const updated = await touchConversation(conversation, userId, { added, tokens: promptTokens, title: question })
        if (!updated) {
          await dropOrphans(conversation._id, userId)
          return { gone: true }
        }
        return { reply, conversation: updated }
      } catch (error) {
        console.error('小助手存回答失敗：', error.message)
        return null
      }
    }

    const outcome = await streamAiResponse({
      res,
      controller,
      label: 'AI 小助手',
      // 出錯的說明在出錯當下才讀：已經顯示部分內容的照算次數（見下面的 refund）
      messages: {
        refused: 'AI 無法回答這個問題，換個問法試試。',
        get failed() {
          return partial.trim()
            ? 'AI 小助手中途發生錯誤，已經顯示的部分照算一次；可以按「再試一次」。'
            : 'AI 小助手中途發生錯誤，請再試一次（這一則不扣次數）。'
        },
      },
      usage: {
        record: () => {
          started = true
          state.started = true
          if (search) searchPending = quota.record(userId, 'assistantSearch')
          assistantPending = quota.record(userId, 'assistant')
          return assistantPending
        },
        // 出錯：使用者沒看到任何內容才退還次數（看到了就照算，避免故意讓 AI 出錯來免費使用）；
        // 不論退不退，已經花掉的費用都另外記一筆 assistantFailed，算進月預算
        refund: async (pending) => {
          if (failedUsage && Number(failedUsage.cost) > 0) void quota.report(quota.record(userId, 'assistantFailed'), failedUsage, failedModel)
          if (partial.trim()) return
          await Promise.all([quota.refund(pending), searchPending ? quota.refund(searchPending) : null])
        },
        report: (pending, usage, model) => quota.report(pending, usage, model),
      },
      onStarted: (write) => {
        writeEvent = write
        write({ type: 'start', userMessage: messageJSON(userMessage), assistantMessageId: String(assistantId), conversation: conversationJSON(conversation) })
      },
      run: async ({ signal, onStart, onDelta }) => {
        // 等鎖、存問題、讀歷史的期間斷線：還沒開始，不記用量
        if (signal.aborted) throw new Error('已中斷')
        // 一開始就送標頭與 start 事件、記一次用量（摘要與工具來回期間前端看得到狀態）
        onStart()
        let summary = conversation.summary || ''
        if (overflow.length) {
          writeEvent({ type: 'status', label: '整理前面的對話中' })
          try {
            const result = await summarize({ stream: ai.stream, messages: buildSummaryMessages({ previousSummary: summary, messages: overflow }), signal })
            void quota.report(quota.record(userId, 'assistantSummary'), result.usage, result.model)
            if (result.text) {
              summary = result.text
              const upTo = overflow[overflow.length - 1].createdAt
              await Conversation.updateOne({ _id: conversation._id, user: userId }, { $set: { summary, summaryUpTo: upTo } })
            }
          } catch (error) {
            if (signal.aborted) throw error
            // 摘要失敗不擋回答；已經花掉的費用照樣記進月預算。
            // 改用不花錢的節錄接在舊摘要後面，並推進摘要進度（S2：不然之後每一則都再呼叫一次摘要、每次都失敗）
            if (error.usage) void quota.report(quota.record(userId, 'assistantSummary'), error.usage, null)
            console.error('小助手摘要失敗，改用節錄：', error.message)
            const excerpt = fallbackSummary(overflow)
            summary = [summary.slice(0, LIMITS.summaryChars), excerpt].filter(Boolean).join('\n')
            const upTo = overflow[overflow.length - 1].createdAt
            await Promise.resolve(Conversation.updateOne({ _id: conversation._id, user: userId }, { $set: { summary, summaryUpTo: upTo } })).catch((saveError) =>
              console.error('小助手存節錄摘要失敗：', saveError.message),
            )
          }
        }
        const tools = createToolRunner({ deps, userId, user: req.user, contextRecord: resolved.record })
        const messagesFor = (searchThis) => [
          buildSystemMessage({ summary, contextText: resolved.text, now: now(), search: searchThis, autoSearch }),
          ...toChatMessages(recent),
          { role: 'user', content: question },
        ]
        const messages = messagesFor(search)
        // 挑模型（2026-12-10，routing.js）：預設 DeepSeek；指著前面回答的追問、解讀本人的紀錄才用較強的模型。
        // 自動上網查的第二輪也用同一個。有沒有前面的對話：還沒併進摘要的歷史或摘要；本人的紀錄：後端查得到的才算
        route = pickAssistantModel({ question, hasHistory: history.length > 0 || Boolean(summary), hasOwnRecord: Boolean(resolved.record), models })
        // 只有成功跑完的那一輪才扣掉：停止時串流會丟錯，那一輪 OpenRouter 已經收費但不回報
        // 已經中斷才開始的那一輪不會真的送出（fetch 直接失敗），不算
        const stream = (options) => {
          const counted = !options.signal?.aborted
          if (counted) roundsUnfinished += 1
          return Promise.resolve(ai.stream(options)).then((result) => {
            if (counted) roundsUnfinished -= 1
            return result
          })
        }
        // 聊天室的累計 token（2-5 的上限）：每則算一次送出的輸入估算，不加總工具來回的每一輪（審查：加總會在 10 則左右就滿）
        promptTokens = messages.reduce((sum, message) => sum + estimateTokens(typeof message.content === 'string' ? message.content : message.content.map((part) => part.text).join('')), 0)
        try {
          turn = await runAssistantTurn({
          stream,
          messages,
          model: route.model,
          fallback: route.fallback,
          executeTool: tools.execute,
          search,
          signal,
          onStatus: (label) => writeEvent({ type: 'status', label }),
          onUsage: (usage, model) => {
            roundUsage = usage
            roundModel = model
          },
          onDelta: (text) => {
            partial += text
            onDelta(text)
          },
          })
          // AI 判斷畫面和網站的資料答不了、要上網（整則只寫了標記，一個字都沒送出）：同一個請求接著上網查（2026-12-10）
          if (turn.needsSearch && !signal.aborted) {
            const first = turn
            if (autoSearch) {
              writeEvent({ type: 'status', label: '畫面上的資料不夠，改上網查' })
              searchedAt = now()
              autoSearched = true
              searchPending = quota.record(userId, 'assistantSearch')
              const second = await runAssistantTurn({
                stream,
                messages: messagesFor(true),
                model: route.model,
                fallback: route.fallback,
                executeTool: tools.execute,
                search: true,
                signal,
                onStatus: (label) => writeEvent({ type: 'status', label }),
                onUsage: (usage, model) => {
                  roundUsage = mergeUsage(first.usage, usage)
                  roundModel = model
                },
                onDelta: (text) => {
                  partial += text
                  onDelta(text)
                },
              }).catch((error) => {
                error.usage = mergeUsage(first.usage, error.usage)
                throw error
              })
              turn = { ...second, usage: mergeUsage(first.usage, second.usage), toolsUsed: [...new Set([...first.toolsUsed, ...second.toolsUsed])] }
            } else {
              // 沒有告訴它可以要求上網（次數用完）卻還是寫了標記：給一句說明，不留空白回答
              const note = '這個問題需要網路上的最新資料，但今天的上網查已經用完（台灣時間明天 0:00 恢復）。可以換個和這一頁有關的問法。'
              partial += note
              onDelta(note)
            }
          }
        } catch (error) {
          failedUsage = error.usage || null
          failedModel = error.model || null
          throw error
        }
        return { model: turn.model, usage: turn.usage }
      },
      onComplete: async ({ text: written }) => {
        // 寫完後的整理（answerFormat.js）：拿掉照抄的說明字樣；引用了財經新聞頁的新聞時，列表最多 8 則
        let text = stripLeakedLabels(written)
        // 回答提到財經新聞頁的新聞：附上那幾則的連結（頁面上的資料，不是上網查到的）。用整理後的全文比對，拿掉的那幾則不附
        if ((context?.refs?.news || turn.toolsUsed.includes('searchNews')) && canUseStock(req.user) && deps.news?.citationsIn && text.trim()) {
          const citationsOf = (value) => Promise.resolve(deps.news.citationsIn(value)).catch(() => [])
          let fromPage = await citationsOf(text)
          // 是新聞列表（對到頁面新聞至少 NEWS_LIST_MIN 則）才截；順帶提到一兩則新聞的回答不動（2026-12-10 審查）
          if (fromPage.length >= NEWS_LIST_MIN) {
            const capped = capListItems(text)
            if (capped !== text) {
              text = capped
              fromPage = await citationsOf(text)
            }
          }
          const seen = new Set(turn.citations.map((item) => item.url))
          turn = { ...turn, citations: [...turn.citations, ...fromPage.filter((item) => item.url.length <= 500 && !seen.has(item.url))] }
        }
        if (turn.citations.length) writeEvent({ type: 'citations', items: turn.citations, searchedAt })
        const saved = await saveReply({ status: 'complete', content: text })
        // 只用公開工具、沒有建議上網查的回答才放進共用快取
        // 答案裡有日期、當下的時間詞或星空主題的也不存（S1）
        // 要是「可以上網查、AI 自己判斷不用查」的回答（autoSearch）：次數用完時 AI 不能要求上網，
        // 只能憑記憶回答，這種不能發給還有次數的人（2026-12-10 審查）
        if (saved?.reply && key && !history.length && autoSearch && !searchedAt && !turn.needsSearch && !turn.suggestSearch && !turn.truncated && answerCacheable(saved.reply.content) && turn.toolsUsed.every((name) => PUBLIC_TOOLS.has(name))) {
          const expireAt = new Date(now().getTime() + LIMITS.cacheDays * 86_400_000)
          void Promise.resolve(
            AnswerCache.updateOne({ key }, { $setOnInsert: { key, answer: saved.reply.content, tools: turn.toolsUsed, expireAt } }, { upsert: true }),
          ).catch((error) => console.error('小助手快取寫入失敗：', error.message))
        }
        // 聊天室在產生途中被刪掉：不附訊息與聊天室（前端照樣收尾）
        if (saved?.gone) return { message: null, usage: await quota.usageFor(req.auth).catch(() => null) }
        return {
          message: saved ? messageJSON(saved.reply) : null,
          usage: await quota.usageFor(req.auth).catch(() => null),
          conversation: conversationJSON(saved?.conversation || conversation),
        }
      },
    })

    if (outcome === 'aborted') {
      // 中途停止：已經跑完的各輪費用記到這次的用量紀錄（S3）。最後沒跑完的那一輪 OpenRouter 不回報，
      // 用單價估一個保守的值加上去：輸入＝這次送出的估算，輸出＝已出的字＋推理預算（上限的一半），不超過上限（2026-12-10 審查）
      let usage = roundUsage
      if (roundsUnfinished > 0 && route) {
        const price = priceOf(route.model)
        const output = Math.min(LIMITS.maxTokens, estimateTokens(partial) + LIMITS.maxTokens / 2)
        const cost = (promptTokens * price.input + output * price.output) / 1_000_000
        usage = mergeUsage(usage, { prompt_tokens: promptTokens, completion_tokens: output, cost })
      }
      if (assistantPending && usage) void quota.report(assistantPending, usage, roundModel || route?.model || null)
      // 使用者停止（或被同一人的新請求取代）：已產生的部分存成 stopped，次數照算。
      // 重新產生還沒出字就停止：不存空白的那則、也不刪舊回答（審查：否則舊回答永久消失，連按兩次時第二個請求還會 404）
      // 還沒開始產生就斷線（等鎖、存問題期間，N10）：不記次數，問題也刪掉，不存空白回答
      if (started && !(previous && !partial.trim())) await saveReply({ status: 'stopped', content: partial })
    }
    // 出錯（次數已退還）：存成 error 讓使用者看得到、可以重新產生；重新產生失敗時保留原本那則，不另外存
    if (outcome === 'failed' && !previous) await saveReply({ status: 'error', content: partial })
    return outcome
  }

  return router
}

module.exports = { createAssistantRouter, conversationJSON, messageJSON, encodeCursor, decodeCursor }
