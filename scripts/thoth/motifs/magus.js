// 魔法師（I，水星，路徑 12）：中央的雙蛇杖（兩條交纏的曲線與頂端雙翼），四角是四種工具——把念頭化成行動的技巧
module.exports = {
  draw({ P, line, suitObject, SUIT_COLORS, f }) {
    let a = 'M120 64'
    let b = 'M120 64'
    for (let y = 70; y <= 280; y += 6) {
      const dx = Math.sin(((y - 64) / 216) * Math.PI * 3) * 22
      a += `L${f(120 + dx)} ${y}`
      b += `L${f(120 - dx)} ${y}`
    }
    return (
      `<circle cx="120" cy="165" r="104" ${line(P.goldDeep, 0.7, 0.6)}/>` +
      `<path d="M120 40V300" ${line(P.gold, 3)}/>` +
      `<path d="${a}" ${line(P.goldLight, 1.6)}/><path d="${b}" ${line(P.violetLight, 1.6)}/>` +
      `<circle cx="120" cy="40" r="7" fill="${P.goldLight}"/>` +
      `<path d="M114 52Q84 30 62 44Q82 46 92 58Q104 52 114 58M126 52Q156 30 178 44Q158 46 148 58Q136 52 126 58" fill="${P.violet}" stroke="${P.goldLight}" stroke-width=".9"/>` +
      suitObject('wands', 44, 92, 40, SUIT_COLORS.wands) +
      suitObject('cups', 196, 92, 40, SUIT_COLORS.cups) +
      suitObject('swords', 44, 248, 40, SUIT_COLORS.swords) +
      suitObject('disks', 196, 248, 40, SUIT_COLORS.disks)
    )
  },
}
