const mongoose = require('mongoose')

// v32 AI 小助手的訊息（計畫書 2-6）：一則一筆。
// 不存：搜尋結果原文、工具結果、畫面脈絡全文（只存標籤）；之後的回合也不會再帶著它們（2-4、2-5）。
// usage（token 與費用）只給管理統計用，不回傳給一般會員。
const assistantMessageSchema = new mongoose.Schema(
  {
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'AssistantConversation', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    // 問題最多 1000 字（路由驗證）；回答存檔前截到 8000 字
    content: { type: String, default: '', maxlength: 8000 },
    // 送出時畫面脈絡的標籤（例如「托特學習手冊・第 7 章 案例 8」），歷史頁顯示「在哪一頁問的」
    contextLabel: { type: String, default: '', maxlength: 60 },
    // 送出時畫面脈絡的定位（介面 B，2026-12-09）：只存 id、代號、牌號（context.storedRefs），不存前端的文字。
    // 重新產生、上網查時 body 沒帶 context 就用它重新查（一樣只查本人的）；舊訊息沒有這個欄位＝沒附。不回傳給前端
    contextRefs: { type: mongoose.Schema.Types.Mixed, default: null },
    contextPage: { type: String, default: null, maxlength: 40 },
    citations: { type: [{ _id: false, title: { type: String, maxlength: 200 }, url: { type: String, maxlength: 500 } }], default: [] },
    searchedAt: { type: Date, default: null },
    // AI 判斷畫面與網站的資料答不了、自動上網查的（2026-12-10）；使用者按「上網查」的是 false
    autoSearched: { type: Boolean, default: false },
    // 使用者對這則回答的評分（2026-12-10）：詳細的原因與文字存在 AssistantFeedback，這裡只給列表顯示按鈕狀態
    feedback: { type: String, enum: ['up', 'down', null], default: null },
    // 這則回答用了哪些工具（只記名稱）
    tools: { type: [String], default: [] },
    status: { type: String, enum: ['complete', 'stopped', 'error'], default: 'complete' },
    // site：網站寫好的固定答案；cache：共用快取；ai：這次 AI 產生；使用者的訊息是 null
    source: { type: String, enum: ['ai', 'site', 'cache', null], default: null },
    suggestSearch: { type: Boolean, default: false },
    // 回答因為長度上限被截斷（S8，2026-12-09）：前端在回答下面顯示「回答被截斷」
    truncated: { type: Boolean, default: false },
    usage: {
      model: { type: String, default: null },
      promptTokens: { type: Number, default: null },
      completionTokens: { type: Number, default: null },
      cost: { type: Number, default: null },
    },
  },
  { timestamps: true },
)

assistantMessageSchema.index({ conversation: 1, createdAt: 1 })
// 刪帳號（USER_DATA_MODELS）用 user 刪
assistantMessageSchema.index({ user: 1 })

module.exports = mongoose.model('AssistantMessage', assistantMessageSchema)
