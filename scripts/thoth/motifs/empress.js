// 皇后（III，金星，路徑 14）：一朵層層展開的玫瑰在拱門下，兩側新芽——孕育、豐盛、讓事物長大
module.exports = {
  draw({ P, line, f }) {
    let petals = ''
    for (const [r, n, rot, color] of [[58, 10, 0, P.violet], [42, 8, 22, P.goldDeep], [26, 6, 0, P.gold]]) {
      for (let i = 0; i < n; i += 1) {
        const a = rot + (360 / n) * i
        petals += `<ellipse cx="120" cy="${f(150 - r * 0.55)}" rx="${f(r * 0.36)}" ry="${f(r * 0.55)}" fill="${color}" opacity=".85" stroke="${P.goldLight}" stroke-width=".6" transform="rotate(${f(a)} 120 150)"/>`
      }
    }
    const sprout = (x, dir) =>
      `<path d="M${x} 300Q${x} 260 ${x + dir * 10} 236" ${line(P.goldLight, 1.4)}/>` +
      `<path d="M${x + dir * 2} 268Q${x + dir * 22} 256 ${x + dir * 24} 244Q${x + dir * 8} 250 ${x + dir * 2} 268Z" fill="${P.violetLight}"/>`
    return (
      `<path d="M30 300V120A90 90 0 0 1 210 120V300" ${line(P.gold, 1.4)}/>` +
      `<path d="M40 300V122A80 80 0 0 1 200 122V300" ${line(P.goldDeep, 0.7, 0.7)}/>` +
      petals +
      `<circle cx="120" cy="150" r="9" fill="${P.goldLight}"/>` +
      sprout(70, -1) +
      sprout(170, 1) +
      `<path d="M60 300H180" ${line(P.gold, 1)}/>`
    )
  },
}
