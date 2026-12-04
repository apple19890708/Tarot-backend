// 托特塔羅占卜紀錄（v30 3-9，D12）。不擴充 Reading 或 LenormandReading：
// Reading.cards 是指向 Card 的 ObjectId、要正逆位；雷諾曼的牌號範圍、代表牌都不同。
// 和雷諾曼一樣只存「重算需要的輸入」，分析讀取時重算（v13 的決定）：規則更新後舊紀錄也看到最新判斷。
// 托特多了兩樣輸入：
// - skyAt：抽牌時間。重算今日星空一定要用它，不能用讀取的時間（3-9）。
// - birthDecan／birthDecanAlt：本命旬與交界日的相鄰旬（D6：只存旬編號，不存出生日期）。
// 唯一存下來的文字是 AI 解讀（階段 8）：它要花錢、無法重現。
const mongoose = require('mongoose')

const { spreads } = require('../data/thoth/spreads')
const { QUESTION_DOMAINS, STOCK_ONLY_DOMAINS } = require('../data/ruleConfig')

// 每位使用者保留的紀錄上限，和塔羅、雷諾曼相同；超過就從最舊的刪（services/readingHistory.js 的 trimHistory）
const MAX_THOTH_READINGS_PER_USER = 100
const MODES = ['draw', 'manual']
const DOMAINS = Object.keys(QUESTION_DOMAINS).filter((key) => !STOCK_ONLY_DOMAINS.includes(key))
const DECAN = { type: Number, min: 0, max: 35, validate: { validator: (v) => v === null || Number.isInteger(v), message: '旬編號不正確。' }, default: null }

const thothReadingSchema = new mongoose.Schema(
  {
    // 索引由下方的 { user: 1, createdAt: -1 } 複合索引涵蓋
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    question: { type: String, default: '', maxlength: 500 },
    // 使用者選的問題類型；沒選是 null（讀取時再看問題關鍵詞，和抽牌時一樣）
    domain: { type: String, enum: [...DOMAINS, null], default: null },
    spreadKey: { type: String, enum: spreads.map((spread) => spread.key), required: true },
    spreadName: { type: String, default: '' },
    mode: { type: String, enum: MODES, default: 'manual' },
    // 牌號 0～77，依位置順序；端點已驗證過，這裡是寫進資料庫前的第二道防線
    cards: {
      type: [{ type: Number, min: 0, max: 77 }],
      required: true,
      validate: { validator: (ids) => ids.length >= 1 && ids.length <= 12 && new Set(ids).size === ids.length, message: '牌號不正確。' },
    },
    skyAt: { type: Date, required: true },
    birthDecan: DECAN,
    birthDecanAlt: DECAN,
    // AI 解讀（階段 8）；沒用過 AI 是 null
    narration: {
      type: new mongoose.Schema(
        {
          text: { type: String, required: true },
          model: { type: String, default: '' },
          createdAt: { type: Date, default: Date.now },
          checks: { type: [String], default: [] },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true },
)

// 列表固定以使用者 ＋ 時間倒序查詢
thothReadingSchema.index({ user: 1, createdAt: -1 })

// 列表的摘要：牌名從靜態牌庫查（不存快照，牌名不會變），只列前 5 張。
// 純函式：列表用 .select(LIST_FIELDS).lean() 查，不讀 AI 解讀全文
const PREVIEW_CARDS = 5
const LIST_FIELDS = 'question domain spreadKey spreadName cards skyAt createdAt narration.createdAt'
function thothSummary(doc, cardById) {
  return {
    id: String(doc._id),
    question: doc.question || '',
    domain: doc.domain || null,
    spreadKey: doc.spreadKey,
    spreadName: doc.spreadName || '',
    cardCount: doc.cards.length,
    cards: doc.cards.slice(0, PREVIEW_CARDS).map((id) => ({ id, nameZh: cardById.get(id)?.nameZh || '' })),
    hasNarration: Boolean(doc.narration) && doc.narration.text !== '',
    skyAt: doc.skyAt,
    createdAt: doc.createdAt,
  }
}

const ThothReading = mongoose.model('ThothReading', thothReadingSchema)

module.exports = ThothReading
module.exports.MAX_THOTH_READINGS_PER_USER = MAX_THOTH_READINGS_PER_USER
module.exports.PREVIEW_CARDS = PREVIEW_CARDS
module.exports.thothSummary = thothSummary
module.exports.LIST_FIELDS = LIST_FIELDS
module.exports.MODES = MODES
