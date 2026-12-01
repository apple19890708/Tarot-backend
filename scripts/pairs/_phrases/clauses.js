// 同一組牌四句之內的子句重複判斷（v11 §16）：產生器選句與稽核共用。
// 子句以「，；。：」切開；兩個字以下的片段（例如「是」）不算。

function clausesOf(text) {
  return text.split(/[，；。：]/).map((part) => part.trim()).filter((part) => [...part].length > 2)
}

// 回傳同一組四句裡出現兩次以上的子句
function rowClauseRepeats(texts) {
  const count = new Map()
  for (const text of texts) {
    for (const clause of new Set(clausesOf(text))) count.set(clause, (count.get(clause) || 0) + 1)
  }
  return [...count].filter(([, n]) => n > 1).map(([clause]) => clause)
}

module.exports = { clausesOf, rowClauseRepeats }
