// 星星（XVII，水瓶座，路徑 15）：一顆七芒星在上方，兩道水從星光下傾瀉而下匯成水面——穿過黑暗之後的希望與療癒
module.exports = {
  draw({ P, line, polygon, SUIT_COLORS }) {
    const water = SUIT_COLORS.cups
    return (
      `<path d="${polygon(120, 92, 62, 7, { step: 3 })}" fill="${P.goldLight}" opacity=".9" stroke="${P.gold}" stroke-width="1"/>` +
      `<circle cx="120" cy="92" r="70" ${line(P.goldDeep, 0.7, 0.6)}/>` +
      `<circle cx="120" cy="92" r="10" fill="${P.night}"/>` +
      `<path d="M92 160Q70 210 76 270M148 160Q170 210 164 270" ${line(water.light, 2)}/>` +
      `<path d="M100 160Q86 214 96 270M140 160Q154 214 144 270" ${line(water.main, 1.2)}/>` +
      `<path d="M30 276Q75 266 120 276T210 276M40 292Q80 284 120 292T200 292" ${line(water.light, 1.1, 0.8)}/>` +
      `<circle cx="36" cy="40" r="2.2" fill="${P.violetLight}"/><circle cx="204" cy="56" r="1.8" fill="${P.violetLight}"/>` +
      `<circle cx="196" cy="210" r="1.4" fill="${P.violetLight}"/><circle cx="40" cy="200" r="1.4" fill="${P.violetLight}"/>`
    )
  },
}
