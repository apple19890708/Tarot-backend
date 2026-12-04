// 規則 T4：星座相位與階段（v30 3-7）。兩張以上有星座的牌才算。
// - 相位用星座整數計算（同星座、六合、四分、三分、對分），不用實際度數。
// - 開創、固定、變動的張數 → 事情在起頭、維持或卡住、轉換與收尾。
const { signByKey, aspectBetween, MODALITIES } = require('../../../data/thoth/astrology')
const { signOfCard } = require('../../../data/thoth/cards')
const { RULES } = require('../../../data/thoth/ruleConfig')

function analyzeAspects({ items }) {
  const signed = items.map((item) => ({ index: item.index, sign: signOfCard(item.card) })).filter((x) => x.sign)
  if (signed.length < 2) return null

  const pairs = []
  for (let i = 0; i < signed.length; i += 1) {
    for (let j = i + 1; j < signed.length; j += 1) {
      const aspect = aspectBetween(signed[i].sign, signed[j].sign)
      if (aspect) pairs.push({ a: signed[i].index, b: signed[j].index, aspect: aspect.key, tone: aspect.tone })
    }
  }
  const tones = { merge: 0, support: 0, tension: 0 }
  for (const pair of pairs) tones[pair.tone] += 1
  // 支持或緊張「比較多」：要佔兩者合計的 toneShare 以上（十二星座裡支持的組合本來就多）
  const { toneShare, toneMin } = RULES.aspects
  const sum = tones.support + tones.tension
  const lean = ['support', 'tension'].find((key) => tones[key] >= toneMin && tones[key] >= sum * toneShare) || null

  const modalities = Object.fromEntries(Object.keys(MODALITIES).map((key) => [key, 0]))
  for (const x of signed) modalities[signByKey[x.sign].modality] += 1
  const { stageMin, stageRatio } = RULES.aspects
  const top = Object.keys(modalities).filter((key) => modalities[key] >= stageMin && modalities[key] > signed.length * stageRatio)
  const stage = top.length === 1 ? top[0] : null

  return { signedCount: signed.length, pairs, tones, lean, modalities, stage }
}

module.exports = { analyzeAspects }
