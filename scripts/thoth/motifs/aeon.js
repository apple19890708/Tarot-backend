// 新紀元（XX，火，路徑 31）：天空的大弧籠罩，地平線上一輪新升的光，中間一個火三角——覺醒、新的階段被喚起
module.exports = {
  draw({ P, line, rays, SUIT_COLORS }) {
    return (
      `<path d="M20 300V140Q20 30 120 30Q220 30 220 140V300" fill="${P.violet}" opacity=".25" stroke="${P.violetLight}" stroke-width="1.2"/>` +
      `<path d="M34 300V144Q34 44 120 44Q206 44 206 144V300" ${line(P.goldDeep, 0.6, 0.7)}/>` +
      rays(120, 250, 46, 112, 22, P.goldDeep, { width: 0.8, opacity: 0.6, rot: 180 }) +
      `<path d="M20 250H220" ${line(P.gold, 1.4)}/>` +
      `<path d="M78 250A42 42 0 0 1 162 250Z" fill="${P.goldLight}"/>` +
      `<path d="M120 92L156 156H84Z" fill="${SUIT_COLORS.wands.main}" opacity=".85" stroke="${P.goldLight}" stroke-width="1.6"/>` +
      `<circle cx="120" cy="132" r="7" fill="${P.goldLight}"/>` +
      `<path d="M120 164V196" ${line(P.goldLight, 1.4)}/>` +
      `<path d="M40 276Q80 268 120 276T200 276" ${line(P.goldDeep, 0.9)}/>`
    )
  },
}
