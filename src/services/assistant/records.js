// v32 小助手查「本人的紀錄」（畫面脈絡的 record、getMyRecord 工具）。
// 條件一律帶 user：別人的、不存在的 id 都當成沒有。分析由後端依牌號重算（和各紀錄的 GET /readings/:id 同一套），
// 回傳 reading 物件（context.describeReading 吃的形狀）＋ createdAt、narrationText（當時的 AI 解讀，節錄用）。
// id 為 null 時回最近一筆。
const spreads = require('../../data/spreads')
const { toReadingInput } = require('../readingHistory')
const thoth = require('../thoth/reading')
const lenormand = require('../lenormand/reading')
const { skyAt, isSupportedDate } = require('../../lib/astro/sky')
const { isRecordId } = require('./context')

function createRecordResolvers({ Reading, LenormandReading, ThothReading, loadCardsInOrder, buildReadingWithDictionary }) {
  // 依 id 或最近一筆
  async function findOwn(Model, userId, id) {
    if (!Model) return null
    if (id !== null && !isRecordId(id)) return null
    if (id) return Model.findOne({ _id: id, user: userId })
    return Model.findOne({ user: userId }).sort({ createdAt: -1 })
  }

  const extras = (record) => ({ createdAt: record.createdAt, narrationText: record.narration?.text || '' })

  return {
    async tarot(userId, id) {
      const record = await findOwn(Reading, userId, id)
      if (!record || !loadCardsInOrder || !buildReadingWithDictionary) return null
      const { drawn, spread } = toReadingInput(record, spreads)
      const { cards, error } = await loadCardsInOrder(drawn)
      if (error) return null
      const reading = await buildReadingWithDictionary({
        question: record.question,
        spread,
        cards,
        drawOrientation: (index) => drawn[index].orientation,
        domain: record.domain || null,
      })
      // 偉特塔羅的 cards 是 { card, orientation, position }；正逆位寫進 entry，describeReading 才讀得到
      return { ...reading, cards: (reading.cards || []).map((entry, index) => ({ ...entry, orientation: entry.orientation || drawn[index]?.orientation })), ...extras(record) }
    },

    async lenormand(userId, id) {
      const record = await findOwn(LenormandReading, userId, id)
      if (!record) return null
      const common = lenormand.validateCommon({ spreadKey: record.spreadKey, question: record.question, domain: record.domain, significator: record.significator })
      const checked = common.error ? null : lenormand.validateCardIds([...record.cards], common.spread)
      if (common.error || checked.error) return null
      return { ...lenormand.buildLenormandReading({ mode: record.mode || 'manual', ...common, cardIds: checked.cardIds }), ...extras(record) }
    },

    async thoth(userId, id) {
      const record = await findOwn(ThothReading, userId, id)
      if (!record) return null
      const common = thoth.validateCommon({
        spreadKey: record.spreadKey,
        question: record.question,
        domain: record.domain,
        birthDecan: record.birthDecan,
        birthDecanAlt: record.birthDecanAlt,
      })
      const checked = common.error ? null : thoth.validateCardIds([...record.cards], common.spread)
      const skyDate = new Date(record.skyAt)
      if (common.error || checked.error || !record.skyAt || Number.isNaN(skyDate.getTime()) || !isSupportedDate(skyDate)) return null
      return { ...thoth.buildThothReading({ mode: record.mode || 'manual', ...common, cardIds: checked.cardIds, sky: skyAt(skyDate) }), ...extras(record) }
    },
  }
}

module.exports = { createRecordResolvers }
