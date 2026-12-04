// 命運（X，木星，路徑 21）：十根輻條的大輪在星空中轉動，外圈三個箭頭標出轉向——週期與轉機
module.exports = {
  draw({ P, line, f, polygon }) {
    let spokes = ''
    for (let i = 0; i < 10; i += 1) {
      const a = (Math.PI / 5) * i - Math.PI / 2
      spokes += `M${f(120 + Math.cos(a) * 18)} ${f(165 + Math.sin(a) * 18)}L${f(120 + Math.cos(a) * 82)} ${f(165 + Math.sin(a) * 82)}`
    }
    // 三個三角形沿著外圈指向同一個轉動方向（順時針）
    let marks = ''
    for (let i = 0; i < 3; i += 1) {
      const deg = 120 * i - 90
      const a = (deg * Math.PI) / 180
      marks += `<path d="${polygon(120 + Math.cos(a) * 100, 165 + Math.sin(a) * 100, 9, 3, { rot: deg + 90 })}" fill="${P.goldLight}"/>`
    }
    let stars = ''
    for (const [x, y, r] of [[22, 34, 2], [214, 40, 1.6], [30, 300, 1.6], [208, 296, 2.2], [226, 160, 1.2], [14, 170, 1.2]]) {
      stars += `<circle cx="${x}" cy="${y}" r="${r}" fill="${P.violetLight}"/>`
    }
    return (
      stars +
      `<circle cx="120" cy="165" r="100" ${line(P.goldDeep, 0.8, 0.8)}/>` +
      `<circle cx="120" cy="165" r="88" fill="${P.violet}" opacity=".25" stroke="${P.gold}" stroke-width="2"/>` +
      `<circle cx="120" cy="165" r="80" ${line(P.goldDeep, 0.7)}/>` +
      `<path d="${spokes}" ${line(P.goldLight, 1.3)}/>` +
      `<circle cx="120" cy="165" r="18" fill="${P.night}" stroke="${P.goldLight}" stroke-width="1.4"/><circle cx="120" cy="165" r="5" fill="${P.goldLight}"/>` +
      marks
    )
  },
}
