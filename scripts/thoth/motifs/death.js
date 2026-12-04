// 死神（XIII，天蠍座，路徑 24）：一道鐮刀弧把舊的割開，底下冒出一串帶著螺紋的泡泡往上升——結束是轉化的開始
module.exports = {
  draw({ P, line, spiral }) {
    let bubbles = ''
    for (const [x, y, r] of [[70, 286, 14], [104, 252, 11], [84, 214, 9], [116, 182, 7], [100, 152, 5]]) {
      bubbles += `<circle cx="${x}" cy="${y}" r="${r}" ${line(P.violetLight, 1.1)}/><path d="${spiral(x, y, 0.5, r * 0.75, 1.6)}" ${line(P.goldLight, 0.7)}/>`
    }
    return (
      `<path d="M176 36V300" ${line(P.goldDeep, 2.6)}/>` +
      `<path d="M176 44Q96 22 30 94Q96 52 176 64Z" fill="${P.goldLight}" stroke="${P.gold}" stroke-width="1"/>` +
      `<path d="M162 300Q168 268 190 256" ${line(P.goldDeep, 1)}/>` +
      bubbles +
      `<path d="M30 306H210" ${line(P.gold, 1)}/>`
    )
  },
}
