const mongoose = require('mongoose')

// v32 AI 小助手的聊天室（計畫書 2-6）。訊息一則一筆存在 AssistantMessage（不塞進這裡，避開 16MB 上限）。
// summary／summaryUpTo：較舊的訊息壓成的摘要（D4），summaryUpTo 之前（含）的訊息不再送給 AI，原文仍保存給使用者看。
// tokenEstimate：累計送給 AI 的輸入 token，一律是估算（字數換算，每則記一次送出的輸入，不加總工具來回），到約 300k 時提示開新聊天室（2-5）。
// 保存（D6）：每人最多 200 個，超過時刪最舊的未釘選聊天室（routes/assistant.js）；不設時間期限。
const assistantConversationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // 預設取第一個問題的前 20 字（不另外呼叫 AI），可改名
    title: { type: String, default: '', maxlength: 40 },
    summary: { type: String, default: '' },
    summaryUpTo: { type: Date, default: null },
    messageCount: { type: Number, default: 0, min: 0 },
    tokenEstimate: { type: Number, default: 0, min: 0 },
    // 「開新聊天室並接續」的來源聊天室（來源刪掉後仍留著 id，前端顯示「接續自已刪除的聊天室」）
    continuedFrom: { type: mongoose.Schema.Types.ObjectId, default: null },
    lastMessageAt: { type: Date, default: Date.now },
    pinned: { type: Boolean, default: false },
  },
  { timestamps: true },
)

assistantConversationSchema.index({ user: 1, lastMessageAt: -1 })
assistantConversationSchema.index({ user: 1, pinned: 1, lastMessageAt: -1 })

module.exports = mongoose.model('AssistantConversation', assistantConversationSchema)
