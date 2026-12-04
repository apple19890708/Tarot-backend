// 女祭司（II，月亮，路徑 13）：兩根柱子之間的一層光幕，上方新月、下方水波——不說出口、靠直覺知道的事
module.exports = {
  draw({ P, line }) {
    let veil = ''
    for (let x = 64; x <= 176; x += 8) veil += `M${x} 96V268`
    let waves = ''
    for (let i = 0; i < 3; i += 1) {
      const y = 286 + i * 10
      waves += `M36 ${y}Q56 ${y - 6} 76 ${y}T116 ${y}T156 ${y}T196 ${y}`
    }
    return (
      `<rect x="30" y="80" width="22" height="196" rx="2" fill="${P.violet}" opacity=".55" stroke="${P.violetLight}" stroke-width=".9"/>` +
      `<rect x="188" y="80" width="22" height="196" rx="2" fill="${P.night}" stroke="${P.goldLight}" stroke-width=".9"/>` +
      `<path d="${veil}" ${line(P.violetLight, 0.6, 0.35)}/>` +
      `<path d="M52 96Q120 70 188 96" ${line(P.goldLight, 1.4)}/>` +
      // 新月（兩角朝右）
      `<path d="M112 28A24 24 0 1 0 112 72A18 18 0 1 1 112 28Z" fill="${P.goldLight}"/>` +
      `<circle cx="120" cy="180" r="34" ${line(P.goldLight, 1.2)}/><circle cx="120" cy="180" r="4" fill="${P.goldLight}"/>` +
      `<path d="M120 146V214M86 180H154" ${line(P.goldDeep, 0.7, 0.8)}/>` +
      `<path d="${waves}" ${line(P.violetLight, 1.1, 0.8)}/>`
    )
  },
}
