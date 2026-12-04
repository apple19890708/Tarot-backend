// 皇帝（IV，牡羊座，路徑 28）：方正的基座上立著三角加十字（火的意志落成秩序），兩側捲起的公羊角
module.exports = {
  draw({ P, line, spiral }) {
    return (
      `<rect x="62" y="210" width="116" height="82" ${line(P.gold, 1.6)}/>` +
      `<path d="M62 210L84 192H200L178 210M200 192V274L178 292" ${line(P.goldDeep, 1.1)}/>` +
      `<path d="M120 52L168 136H72Z" fill="${P.violet}" opacity=".7" stroke="${P.goldLight}" stroke-width="1.6"/>` +
      `<path d="M120 136V206M96 172H144" ${line(P.goldLight, 3)}/>` +
      `<path d="${spiral(52, 96, 4, 30, 1.35, { rot: 0, dir: -1 })}" ${line(P.gold, 2.2)}/>` +
      `<path d="${spiral(188, 96, 4, 30, 1.35, { rot: 180, dir: 1 })}" ${line(P.gold, 2.2)}/>` +
      `<path d="M82 96Q96 80 108 96M158 96Q144 80 132 96" ${line(P.goldDeep, 1)}/>` +
      `<path d="M120 236L132 251L120 266L108 251Z" fill="${P.goldLight}"/>`
    )
  },
}
