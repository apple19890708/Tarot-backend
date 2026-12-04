// 宇宙（XXI，土星，路徑 32）：橢圓的花環圍著一條舞動的螺線，四角是四元素——一個循環完整走完
module.exports = {
  draw({ P, line, spiral, glyph, f, SUIT_COLORS }) {
    let wreath = ''
    for (let i = 0; i < 28; i += 1) {
      const a = (Math.PI * 2 * i) / 28
      const x = 120 + Math.cos(a) * 76
      const y = 165 + Math.sin(a) * 112
      wreath += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="3" ry="7" fill="${i % 2 ? P.gold : P.violetLight}" opacity=".85" transform="rotate(${f((a * 180) / Math.PI)} ${f(x)} ${f(y)})"/>`
    }
    return (
      `<ellipse cx="120" cy="165" rx="76" ry="112" ${line(P.goldDeep, 1)}/>` +
      wreath +
      `<path d="${spiral(120, 165, 2, 46, 2.5, { rot: -90 })}" ${line(P.goldLight, 1.6)}/>` +
      `<path d="M120 100Q150 130 120 165Q90 200 120 230" ${line(P.violetLight, 1.1, 0.8)}/>` +
      `<circle cx="120" cy="165" r="5" fill="${P.goldLight}"/>` +
      glyph('air', 24, 30, 22, { color: P.goldLight, width: 1.5 }) +
      glyph('fire', 216, 30, 22, { color: SUIT_COLORS.wands.light, width: 1.5 }) +
      glyph('water', 24, 300, 22, { color: SUIT_COLORS.cups.light, width: 1.5 }) +
      glyph('earth', 216, 300, 22, { color: SUIT_COLORS.disks.light, width: 1.5 })
    )
  },
}
