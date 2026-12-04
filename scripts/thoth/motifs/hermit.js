// 隱士（IX，處女座，路徑 20）：一盞六角燈裡是一顆星，光往四周散開；下方一顆蛋形的種子——向內找到的光
module.exports = {
  draw({ P, line, polygon, rays }) {
    return (
      rays(120, 120, 56, 104, 32, P.goldDeep, { width: 0.8, opacity: 0.55 }) +
      `<path d="M120 30V70" ${line(P.gold, 1.4)}/>` +
      `<path d="${polygon(120, 120, 50, 6, { rot: -90 })}" fill="${P.night}" stroke="${P.gold}" stroke-width="1.8"/>` +
      `<path d="${polygon(120, 120, 42, 6, { rot: -90 })}" ${line(P.goldDeep, 0.8)}/>` +
      // 燈裡的八芒星（不用兩個三角疊成的六芒星，避免像宗教標誌）
      `<path d="${polygon(120, 120, 28, 8, { step: 3 })}" fill="${P.goldLight}" opacity=".9"/>` +
      `<circle cx="120" cy="120" r="7" fill="${P.ink}"/>` +
      `<path d="M120 170V244" ${line(P.gold, 1.2)}/>` +
      `<ellipse cx="120" cy="270" rx="22" ry="28" fill="${P.violet}" opacity=".65" stroke="${P.goldLight}" stroke-width="1.2"/>` +
      `<path d="M98 270Q120 254 142 270" ${line(P.goldLight, 0.9)}/>` +
      `<path d="M50 300Q120 288 190 300" ${line(P.goldDeep, 0.8)}/>`
    )
  },
}
