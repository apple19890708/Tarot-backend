const mongoose = require('mongoose')

// AI 的用量紀錄（每日次數用）。AI 開始產生（開始計費）時記一筆，
// 中途停止、沒存成分析紀錄的也算，避免「開始後馬上停止」繞過每日上限。
// v29 項目 6：完整產生後寫回 token 數與費用（不記問題內容），觀察提示快取值不值得留；
// 保留天數從 2 天改成 14 天，才看得到一週以上的資料（每日次數只算今天，多留不影響計數）
const KEEP_DAYS = 14
// v32 AI 小助手的月預算（D10）要加總整個月的費用，這幾種留 40 天（跨月也算得到上個月底）
// assistantFailed：出錯退還次數的回答，已經花掉的費用記在這裡（不算每日次數，只算月預算）
const ASSISTANT_KINDS = ['assistant', 'assistantSearch', 'assistantSummary', 'assistantFailed']
const KEEP_DAYS_BY_KIND = Object.freeze(Object.fromEntries(ASSISTANT_KINDS.map((kind) => [kind, 40])))
const keepDaysFor = (kind) => KEEP_DAYS_BY_KIND[kind] || KEEP_DAYS

const marketAiUsageSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // stock：個股 AI 深度分析；news：財經新聞 AI 影響分析；tarot：塔羅 AI 解讀；followUp：抽牌追問（v24 1-4）。各自計算每日上限
    // assistant：小助手的一則回答；assistantSearch：小助手的一次上網搜尋；assistantSummary：小助手壓摘要（不算次數，只算月預算）
    kind: { type: String, enum: ['stock', 'news', 'tarot', 'followUp', 'lenormand', 'thoth', ...ASSISTANT_KINDS], required: true },
    expireAt: { type: Date, required: true },
    // 費用觀測（v29 項目 6）：OpenRouter 回報的 token 數與費用（美元）；中途停止或舊紀錄沒有
    model: { type: String, default: null },
    promptTokens: { type: Number, default: null },
    completionTokens: { type: Number, default: null },
    cachedTokens: { type: Number, default: null },
    reasoningTokens: { type: Number, default: null },
    cost: { type: Number, default: null },
  },
  { timestamps: true },
)

marketAiUsageSchema.index({ user: 1, kind: 1, createdAt: -1 })
marketAiUsageSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 })
// 小助手全站月預算（v32 D10）：依種類與時間加總，不分使用者
marketAiUsageSchema.index({ kind: 1, createdAt: -1 })

module.exports = mongoose.model('MarketAiUsage', marketAiUsageSchema)
module.exports.KEEP_DAYS = KEEP_DAYS
module.exports.ASSISTANT_KINDS = ASSISTANT_KINDS
module.exports.keepDaysFor = keepDaysFor
