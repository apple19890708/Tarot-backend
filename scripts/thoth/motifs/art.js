// 藝術（XIV，射手座，路徑 25）：向上的火三角與向下的水三角錯開交疊（只疊一小段，不排成六芒星）在一口鍋上，一支箭從中射向上方——把對立調和成新東西
module.exports = {
  draw({ P, line, SUIT_COLORS }) {
    const fire = SUIT_COLORS.wands
    const water = SUIT_COLORS.cups
    return (
      `<path d="M120 24V64M110 36L120 24L130 36" ${line(P.goldLight, 1.8)}/>` +
      `<path d="M120 70L182 176H58Z" fill="${fire.main}" opacity=".45" stroke="${fire.light}" stroke-width="1.6"/>` +
      `<path d="M120 242L182 136H58Z" fill="${water.main}" opacity=".42" stroke="${water.light}" stroke-width="1.6"/>` +
      `<circle cx="120" cy="156" r="14" fill="${P.goldLight}"/>` +
      `<path d="M120 242V250" ${line(P.goldLight, 1)}/>` +
      `<path d="M58 250H182Q178 298 120 302Q62 298 58 250Z" fill="${P.violet}" opacity=".75" stroke="${P.gold}" stroke-width="1.4"/>` +
      `<path d="M80 270Q100 262 120 270T160 270" ${line(P.goldLight, 1)}/>`
    )
  },
}
