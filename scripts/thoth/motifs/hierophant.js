// 教皇（V，金牛座，路徑 16）：三層尖拱的殿堂，中央一扇圓窗與三橫的權杖——傳承、教導、把經驗傳下去
module.exports = {
  draw({ P, line, polygon }) {
    const arch = (w, top, color, width) =>
      `<path d="M${120 - w} 300V${top + w}Q${120 - w} ${top} 120 ${top - 10}Q${120 + w} ${top} ${120 + w} ${top + w}V300" ${line(color, width)}/>`
    return (
      arch(96, 60, P.goldDeep, 0.8) +
      arch(78, 72, P.gold, 1.4) +
      arch(58, 88, P.violetLight, 0.9) +
      `<circle cx="120" cy="142" r="30" fill="${P.violet}" opacity=".55" stroke="${P.goldLight}" stroke-width="1.2"/>` +
      `<path d="${polygon(120, 142, 22, 5)}" ${line(P.goldLight, 0.9)}/>` +
      `<circle cx="120" cy="142" r="5" fill="${P.goldLight}"/>` +
      `<path d="M120 182V294M106 204H134M100 220H140M94 236H146" ${line(P.gold, 2)}/>` +
      `<path d="M40 300H200" ${line(P.gold, 1.2)}/>`
    )
  },
}
