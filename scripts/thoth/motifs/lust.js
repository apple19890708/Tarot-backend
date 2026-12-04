// 慾望（XI，獅子座，路徑 19）：火焰般的鬃毛圍著一輪熾熱的圓，上方高舉的聖杯——不壓抑、全心投入的生命力
module.exports = {
  draw({ P, line, SUIT_COLORS }) {
    const fire = SUIT_COLORS.wands
    let mane = ''
    for (let i = 0; i < 18; i += 1) {
      mane += `<path d="M120 112Q133 92 120 68Q107 92 120 112Z" fill="${i % 2 ? P.gold : fire.main}" opacity=".9" transform="rotate(${i * 20} 120 176)"/>`
    }
    return (
      mane +
      `<circle cx="120" cy="176" r="52" fill="${fire.dark}" stroke="${P.goldLight}" stroke-width="1.6"/>` +
      `<circle cx="120" cy="176" r="38" ${line(P.gold, 1, 0.8)}/>` +
      `<path d="M104 170Q112 160 118 170M122 170Q128 160 136 170M110 192Q120 202 130 192" ${line(P.goldLight, 1.6)}/>` +
      `<path d="M98 20H142Q142 44 120 48Q98 44 98 20Z" fill="${P.goldLight}"/>` +
      `<path d="M120 48V60M110 62H130" ${line(P.goldLight, 1.8)}/>` +
      `<path d="M60 296Q120 276 180 296" ${line(P.goldDeep, 1)}/>`
    )
  },
}
