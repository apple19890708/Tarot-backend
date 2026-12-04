// 塔（XVI，火星，路徑 27）：一座塔被一道閃電劈開，上方一隻放出光的眼，碎石往下掉——舊結構突然瓦解
module.exports = {
  draw({ P, line, rays, SUIT_COLORS }) {
    return (
      rays(120, 52, 24, 44, 16, P.goldDeep, { width: 0.8, opacity: 0.7 }) +
      `<path d="M96 52Q120 30 144 52Q120 74 96 52Z" fill="${P.violet}" stroke="${P.goldLight}" stroke-width="1.2"/>` +
      `<circle cx="120" cy="52" r="8" fill="${P.goldLight}"/>` +
      `<path d="M80 300L92 116H148L160 300Z" fill="${P.night}" stroke="${P.gold}" stroke-width="1.6"/>` +
      `<path d="M88 116V100H100V112H114V100H126V112H140V100H152V116" ${line(P.gold, 1.4)}/>` +
      `<path d="M136 80L118 150L132 152L106 240L114 170L100 168Z" fill="${SUIT_COLORS.wands.light}" stroke="${P.goldLight}" stroke-width=".8"/>` +
      `<rect x="168" y="150" width="10" height="10" fill="${P.goldDeep}" transform="rotate(20 173 155)"/>` +
      `<rect x="186" y="200" width="8" height="8" fill="${P.goldDeep}" transform="rotate(-15 190 204)"/>` +
      `<rect x="54" y="186" width="9" height="9" fill="${P.goldDeep}" transform="rotate(30 58 190)"/>` +
      `<path d="M20 300H220" ${line(P.goldDeep, 1)}/>`
    )
  },
}
