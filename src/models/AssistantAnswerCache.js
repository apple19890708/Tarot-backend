const mongoose = require('mongoose')

// v32 小助手的共用答案快取（計畫書 2-10 第 6 項、D11）：問題是關於公開內容（功能說明、牌義、學習手冊）時，
// 以「正規化後的問題＋內容位置」的雜湊當 key 存回答 7 天，別人問同樣的問題直接回，不呼叫 AI、不扣次數。
// 不存：牽涉個人紀錄、股票、還沒保存的占卜結果、上網查的回答，以及聊天室裡第二則以後的問題（依賴前文）。
// 沒有 user 欄位（不屬於任何人），所以不在刪帳號的清單裡；問題原文不存，只存雜湊。
const assistantAnswerCacheSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    answer: { type: String, required: true, maxlength: 8000 },
    tools: { type: [String], default: [] },
    hits: { type: Number, default: 0 },
    expireAt: { type: Date, required: true },
  },
  { timestamps: true },
)

assistantAnswerCacheSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 })

module.exports = mongoose.model('AssistantAnswerCache', assistantAnswerCacheSchema)
