// 愚者（0，風，路徑 11）：一個敞開的圓（零）裡，從中心向外捲出的風之螺線——還沒成形、什麼都可能的開始
module.exports = {
  draw({ P, line, spiral, rays, glyph }) {
    return (
      `<circle cx="120" cy="150" r="98" ${line(P.gold, 1.2)}/>` +
      `<circle cx="120" cy="150" r="90" ${line(P.goldDeep, 0.6, 0.7)}/>` +
      `<path d="${spiral(120, 150, 3, 84, 3.2, { rot: -90 })}" ${line(P.goldLight, 1.6)}/>` +
      `<path d="${spiral(120, 150, 6, 70, 2.6, { rot: 90 })}" ${line(P.violetLight, 0.9, 0.7)}/>` +
      `<circle cx="120" cy="150" r="6" fill="${P.goldLight}"/>` +
      rays(120, 150, 104, 114, 36, P.goldDeep, { width: 0.7, opacity: 0.6 }) +
      // 一步踏出圓外的菱形
      `<path d="M206 262L214 272L206 282L198 272Z" fill="${P.goldLight}"/>` +
      `<path d="M120 268Q160 290 198 272" ${line(P.goldDeep, 0.8, 0.8)}/>` +
      glyph('air', 120, 300, 22, { color: P.violetLight, width: 1.5 })
    )
  },
}
