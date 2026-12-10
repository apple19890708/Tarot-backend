const mongoose = require('mongoose')

// v32 AI 小助手的回饋（2026-12-10 使用者：「要有針對回復做出回饋，方便你後續校正」）。
// 一則回答一筆（同一人重送就覆蓋）。回饋當下另外存一份快照（問題、回答、頁面、脈絡摘要、有沒有上網查、工具、模型），
// 給管理者 API（/api/admin/assistant-feedback）與匯出腳本（scripts/exportAssistantFeedback.js）看，用來校正提示詞與行為。
// 刪聊天室時保留（使用者是送出給開發者看的），刪帳號時一起刪（accountDeletion 的 USER_DATA_MODELS）。
const FEEDBACK_REASONS = Object.freeze({
  ignoredPage: '沒有用畫面上的資料',
  offTopic: '答非所問',
  wrong: '內容錯誤',
  outdated: '資料過時',
  unwantedSearch: '不需要上網查',
  tooLong: '太長或難讀',
  other: '其他',
})

const assistantFeedbackSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    message: { type: mongoose.Schema.Types.ObjectId, ref: 'AssistantMessage', required: true },
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'AssistantConversation', required: true },
    rating: { type: String, enum: ['up', 'down'], required: true },
    reasons: { type: [{ type: String, enum: Object.keys(FEEDBACK_REASONS) }], default: [] },
    comment: { type: String, default: '', maxlength: 500 },
    // 回饋當下的快照（回答之後被重新產生或刪掉，回饋照樣看得懂）
    snapshot: {
      question: { type: String, default: '', maxlength: 1000 },
      answer: { type: String, default: '', maxlength: 8000 },
      answeredAt: { type: Date, default: null },
      status: { type: String, default: null },
      source: { type: String, default: null },
      contextLabel: { type: String, default: '', maxlength: 60 },
      contextPage: { type: String, default: null, maxlength: 40 },
      // 只有定位（id、代號、牌號、新聞篩選），和訊息的 contextRefs 一樣
      contextRefs: { type: mongoose.Schema.Types.Mixed, default: null },
      // 回饋當下依定位重新查的畫面脈絡（新聞會變：回答當時的內容可能不同），截到 3000 字
      contextDigest: { type: String, default: '', maxlength: 3000 },
      searchedAt: { type: Date, default: null },
      autoSearched: { type: Boolean, default: false },
      tools: { type: [String], default: [] },
      citations: { type: [{ _id: false, title: { type: String, maxlength: 200 }, url: { type: String, maxlength: 500 } }], default: [] },
      truncated: { type: Boolean, default: false },
      model: { type: String, default: null },
    },
  },
  { timestamps: true },
)

// 保存期限：最後一次送出後 180 天自動刪除（LIMITS.feedbackKeepDays）
assistantFeedbackSchema.add({ expireAt: { type: Date, default: null } })
assistantFeedbackSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 })

assistantFeedbackSchema.index({ user: 1, message: 1 }, { unique: true })
// 管理者依時間、評分列出
assistantFeedbackSchema.index({ updatedAt: -1, _id: -1 })
assistantFeedbackSchema.index({ rating: 1, updatedAt: -1 })

module.exports = mongoose.model('AssistantFeedback', assistantFeedbackSchema)
module.exports.FEEDBACK_REASONS = FEEDBACK_REASONS
