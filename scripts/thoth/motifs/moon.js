// 月亮（XVIII，雙魚座，路徑 29）：兩座暗塔之間一條彎曲的小路往上，上方一彎殘月，水裡托著太陽的聖甲蟲——穿過不安與幻象
module.exports = {
  draw({ P, line }) {
    return (
      `<path d="M134 24A30 30 0 1 0 134 84A40 40 0 0 1 134 24Z" fill="${P.goldLight}"/>` +
      `<path d="M24 230V120L40 104L56 120V230Z" fill="${P.deep}" stroke="${P.violetLight}" stroke-width="1.2"/>` +
      `<path d="M184 230V120L200 104L216 120V230Z" fill="${P.deep}" stroke="${P.violetLight}" stroke-width="1.2"/>` +
      `<path d="M120 112Q90 140 124 166Q156 190 116 214Q84 236 120 262" ${line(P.gold, 1.6)}/>` +
      `<path d="M14 246Q67 236 120 246T226 246M20 266Q70 258 120 266T220 266" ${line(P.violetLight, 1, 0.7)}/>` +
      `<circle cx="120" cy="274" r="7" fill="${P.gold}"/>` +
      `<ellipse cx="120" cy="294" rx="18" ry="12" fill="${P.violet}" stroke="${P.goldLight}" stroke-width="1"/>` +
      `<path d="M120 282V306M104 290Q92 284 88 294M136 290Q148 284 152 294" ${line(P.goldLight, 1)}/>`
    )
  },
}
