// v32 小助手回答寫完後、存檔前的整理（2026-12-10，20 題比較後新增；不呼叫 AI）。
// 提示詞已經有要求，但模型不一定照做；能用程式確定修好的就用程式修：
// 1. 新聞列表最多 8 則：DeepSeek 列過 9 則（提示詞寫最多 8 則，網站也只附得上 8 個連結）。
//    超過的從第 9 則起拿掉；拿掉後底下沒有任何一則的粗體小標也拿掉。只在回答是新聞列表時才做
//    （對到財經新聞頁的新聞至少 5 則；「10 個步驟裡順帶提到一則新聞」不截，見路由的 NEWS_LIST_MIN）。
// 2. 照抄給 AI 看的說明字樣：Haiku 寫過「（英文標題中文意思：…）」「（…，標題被截斷）」。
//    提示詞已經改成用範例示範、不再出現這些字眼；這裡再把漏出來的拿掉（只動括號裡的這幾個固定說法）。
//    「只有翻譯、沒寫為什麼重要」程式補不出內容，靠提示詞（prompt.js 骨架第 3 點）。

const NEWS_ITEMS_MAX = 8

// 一則：頂層的「- 」「* 」「1. 」開頭（「1.89 億」「3.5%」開頭的不算）；縮排的行是上一則的延續
const ITEM = /^(?:[-*]\s|\d+[.、)](?!\d)\s?)/
const CONTINUATION = /^\s+\S/
// 拿掉的那幾則底下沒縮排的說明也一起拿掉，直到空行、小標或「資料時間」
const DATA_TIME = /^資料時間[：:]/
// 整行只有粗體的小標（「**AI／半導體**」「**利率：**」）
const HEADING = /^\*\*[^*]+\*\*[:：]?$/

/** 頂層的列點則數 */
function countItems(text) {
  return String(text || '')
    .split('\n')
    .filter((line) => ITEM.test(line)).length
}

/**
 * 列點超過 max 則時，從第 max+1 則起拿掉（連同縮排的延續行）；拿掉後空掉的粗體小標也拿掉。
 * 沒超過就原樣回傳
 */
function capListItems(text, max = NEWS_ITEMS_MAX) {
  const source = String(text || '')
  if (countItems(source) <= max) return source
  const lines = source.split('\n')
  const kept = []
  let count = 0
  let dropping = false
  for (const line of lines) {
    if (ITEM.test(line)) {
      count += 1
      dropping = count > max
      if (!dropping) kept.push(line)
      continue
    }
    if (dropping && (CONTINUATION.test(line) || (line.trim() && !HEADING.test(line.trim()) && !DATA_TIME.test(line.trim())))) continue
    dropping = false
    kept.push(line)
  }
  // 粗體小標底下（到下一個小標或非列點的文字之前）沒有任何一則了：小標也拿掉
  return kept
    .filter((line, index) => {
      if (!HEADING.test(line.trim())) return true
      for (let next = index + 1; next < kept.length; next += 1) {
        const value = kept[next].trim()
        if (!value) continue
        return ITEM.test(kept[next])
      }
      return false
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
}

// 照抄的說明字樣（只動括號裡的）
const LEAKED_LABELS = [
  // 「（英文標題中文意思：避險基金…）」→「（避險基金…）」
  [/（\s*(?:英文標題)?(?:的)?中文意思[：:]\s*/g, '（'],
  // 「（避險基金在 AI 波動中虧損，英文標題中文意思：避險基金因…）」→「（避險基金在 AI 波動中虧損，避險基金因…）」
  [/([，,；;])\s*(?:英文標題)?(?:的)?中文意思[：:]\s*(?=[^（）]*）)/g, '$1'],
  // 「（黃仁勳離職時放棄最多 1.89 億美元，標題被截斷）」→「（黃仁勳離職時放棄最多 1.89 億美元）」
  [/[，,、；;]\s*標題(?:被|已)?(?:截斷|截掉|省略)了?\s*(?=）)/g, ''],
  [/（\s*標題(?:被|已)?(?:截斷|截掉|省略)了?\s*）/g, ''],
]

/** 拿掉照抄的說明字樣 */
function stripLeakedLabels(text) {
  return LEAKED_LABELS.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), String(text || ''))
}

module.exports = { NEWS_ITEMS_MAX, countItems, capListItems, stripLeakedLabels }
