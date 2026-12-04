// 調整（VIII，天秤座，路徑 22）：一把直立的劍是天秤的中軸，兩邊秤盤保持平衡——行動之後的修正與對等
module.exports = {
  draw({ P, line }) {
    const pan = (x) =>
      `<path d="M${x} 112L${x - 30} 188M${x} 112L${x + 30} 188" ${line(P.goldDeep, 0.9)}/>` +
      `<path d="M${x - 36} 188Q${x} 214 ${x + 36} 188Z" fill="${P.violet}" opacity=".7" stroke="${P.goldLight}" stroke-width="1.2"/>`
    return (
      `<path d="M120 26L128 42V258H112V42Z" fill="${P.goldLight}" stroke="${P.goldDeep}" stroke-width=".8"/>` +
      `<path d="M120 42V254" ${line(P.goldDeep, 0.6)}/>` +
      `<path d="M88 262H152M120 262V290" ${line(P.gold, 3)}/><circle cx="120" cy="296" r="6" fill="${P.gold}"/>` +
      `<path d="M44 106H196" ${line(P.gold, 2)}/>` +
      `<circle cx="44" cy="106" r="4" fill="${P.gold}"/><circle cx="196" cy="106" r="4" fill="${P.gold}"/>` +
      pan(50) +
      pan(190) +
      `<path d="M120 74L136 90L120 106L104 90Z" fill="${P.violet}" stroke="${P.goldLight}" stroke-width="1.2"/>`
    )
  },
}
