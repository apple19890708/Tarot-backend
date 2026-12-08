// 學習手冊的書籤、畫重點與筆記（2026-12-05 使用者要求，會員功能：登入後才能用）。
// 一筆是一個書籤或一段畫重點；筆記是附帶的內容，不另開一種。
// 筆記有格式（粗體、清單…，2026-12-05 使用者要求「筆記要有編輯工具」）：noteContent 存 Tiptap JSON（和占卜日記同一套白名單），
// note 是從它整理出的純文字（清單摘要、搜尋用）。只有純文字、沒有 noteContent 的舊資料，前端把 note 當成一段段的內文顯示
// 位置用「引用的文字＋前後各一小段」記（W3C 的 TextQuoteSelector 作法），不記段落編號或頁碼：
// 手冊內容會改、書本模式的頁碼隨螢幕寬度變，用文字找回原處最穩；找不到時前端照樣列在清單裡，標「原文已修改」。
// 內容只有本人看得到
const mongoose = require('mongoose')

// 目前只有托特學習手冊；欄位留著，之後別本手冊（例如雷諾曼）可以共用
const GUIDES = ['thoth']
const KINDS = ['bookmark', 'highlight']
const COLORS = ['yellow', 'green', 'blue', 'pink']
// note：筆記的純文字最多幾個字；noteBytes：有格式的筆記（JSON）最大幾個位元組
const LIMITS = { quote: 1000, context: 64, label: 100, note: 2000, noteBytes: 16 * 1024 }
// 每本手冊的章節（和前端 lib/thoth/guideContent 的 GUIDE_CHAPTERS 一致）
// practice（解牌的技巧）與 ai-readings（AI 解讀案例集）都是 2026-12-08 加的，排在完整示範之後、速查表之前
const CHAPTERS = { thoth: ['start', 'elements', 'cards', 'tree', 'zodiac', 'example', 'practice', 'ai-readings', 'reference'] }
// 每人每本手冊的上限（2026-12-08 審查：列表一次全部回傳，原本 2000 筆 × 每筆最多約 36KB，最壞一次回 70MB 以上）。
// - 筆數：認真讀完全本也用不到 500 筆，只是擋灌資料
// - 位元組：所有筆回傳時的 JSON 大小（bytes 欄位）加起來最多 1.5MB，列表的回應最壞也在 2MB 內。
//   用實際的 JSON 大小算，不用字數：控制字元在 JSON 裡一個字要 6 個位元組，用字數算會低估
const MAX_NOTES_PER_GUIDE = 500
const MAX_BYTES_PER_GUIDE = 1.5 * 1024 * 1024

const guideNoteSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    guide: { type: String, enum: GUIDES, required: true },
    // 章節 slug（前端 lib/thoth/guideContent 的 GUIDE_CHAPTERS）；路由會再檢查章節屬於這本手冊
    chapter: { type: String, enum: [...new Set(Object.values(CHAPTERS).flat())], required: true },
    kind: { type: String, enum: KINDS, required: true },
    // 畫重點：選起來的文字；書籤：那一頁開頭那一段的前幾十個字
    quote: { type: String, required: true, maxlength: LIMITS.quote },
    prefix: { type: String, default: '', maxlength: LIMITS.context },
    suffix: { type: String, default: '', maxlength: LIMITS.context },
    // 書籤：那一頁所在的小節標題（清單上顯示）
    label: { type: String, default: '', maxlength: LIMITS.label },
    // 畫重點的顏色；書籤是 null
    color: { type: String, enum: [...COLORS, null], default: null },
    note: { type: String, default: '', maxlength: LIMITS.note },
    // 有格式的筆記（Tiptap JSON）；沒有筆記是 null
    noteContent: { type: mongoose.Schema.Types.Mixed, default: null },
    // 這一筆在列表裡的 JSON 大小（位元組），加總起來檢查 MAX_BYTES_PER_GUIDE；不回傳給前端。
    // 2026-12-08 之前建立的沒有這個欄位，加總時改用 BSON 大小估（routes/guideNotes.js 的 usageOf）
    bytes: { type: Number, min: 0 },
  },
  // optimisticConcurrency：同一筆同時被改時，後寫的那個丟 VersionError（路由回 409）。
  // 否則 save 只寫有改的欄位，bytes 可能和別人剛寫的筆記對不上（2026-12-08 api-reviewer）
  { timestamps: true, optimisticConcurrency: true },
)

guideNoteSchema.index({ user: 1, guide: 1, createdAt: 1 })

module.exports = mongoose.model('GuideNote', guideNoteSchema)
module.exports.GUIDES = GUIDES
module.exports.KINDS = KINDS
module.exports.COLORS = COLORS
module.exports.LIMITS = LIMITS
module.exports.CHAPTERS = CHAPTERS
module.exports.MAX_NOTES_PER_GUIDE = MAX_NOTES_PER_GUIDE
module.exports.MAX_BYTES_PER_GUIDE = MAX_BYTES_PER_GUIDE
