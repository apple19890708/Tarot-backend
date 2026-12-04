// 太陽（XIX，太陽，路徑 30）：一輪光芒萬丈的太陽，外圈是黃道十二星座——清楚、喜悅、一切攤在陽光下
module.exports = {
  draw({ P, line, rays, glyph, SUIT_COLORS }) {
    const signs = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces']
    const ring = signs
      .map((key, i) => {
        const a = ((i * 30 - 75) * Math.PI) / 180
        return glyph(key, 120 + Math.cos(a) * 98, 165 + Math.sin(a) * 98, 15, { color: i % 2 ? P.violetLight : P.goldLight, width: 1.1 })
      })
      .join('')
    let flames = ''
    for (let i = 0; i < 12; i += 1) flames += `<path d="M120 105L127 82L120 64L113 82Z" fill="${P.gold}" transform="rotate(${i * 30} 120 165)"/>`
    return (
      `<circle cx="120" cy="165" r="112" ${line(P.goldDeep, 0.7, 0.7)}/>` +
      `<circle cx="120" cy="165" r="84" ${line(P.goldDeep, 0.7, 0.7)}/>` +
      rays(120, 165, 62, 78, 48, P.goldDeep, { width: 0.7, opacity: 0.7 }) +
      flames +
      `<circle cx="120" cy="165" r="56" fill="${SUIT_COLORS.wands.light}" stroke="${P.goldLight}" stroke-width="1.6"/>` +
      `<circle cx="120" cy="165" r="40" fill="${P.goldLight}" opacity=".75"/>` +
      ring
    )
  },
}
