// 惡魔（XV，摩羯座，路徑 26）：一對向外捲的山羊角，中間一隻睜開的眼，下方立著頂著有翼圓的權杖——慾望、野心與被綁住
module.exports = {
  draw({ P, line, spiral }) {
    return (
      `<path d="${spiral(70, 72, 3, 44, 1.5, { rot: 0, dir: -1 })}" ${line(P.goldLight, 3)}/>` +
      `<path d="${spiral(170, 72, 3, 44, 1.5, { rot: 180, dir: 1 })}" ${line(P.goldLight, 3)}/>` +
      `<path d="M82 136Q120 102 158 136Q120 170 82 136Z" fill="${P.violet}" stroke="${P.goldLight}" stroke-width="1.4"/>` +
      `<circle cx="120" cy="136" r="12" fill="${P.goldLight}"/><circle cx="120" cy="136" r="5" fill="${P.deep}"/>` +
      `<path d="M120 170V300" ${line(P.gold, 2.4)}/>` +
      `<circle cx="120" cy="196" r="10" fill="${P.gold}"/>` +
      `<path d="M110 196Q86 182 70 194Q86 196 94 206Q102 200 110 204M130 196Q154 182 170 194Q154 196 146 206Q138 200 130 204" fill="${P.violet}" stroke="${P.goldLight}" stroke-width=".8"/>` +
      `<path d="M74 244H166M80 270H160" ${line(P.goldDeep, 0.8, 0.6)}/>` +
      `<path d="M60 300Q90 262 120 300Q150 262 180 300" ${line(P.goldDeep, 1.2)}/>`
    )
  },
}
