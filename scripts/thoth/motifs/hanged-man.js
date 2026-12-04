// 吊人（XII，水，路徑 23）：從橫梁垂下的一條線，末端是倒三角（水），下方一圈圈波紋——放手、換個角度、讓它沉下去
module.exports = {
  draw({ P, line }) {
    let grid = ''
    for (let x = 40; x <= 200; x += 20) grid += `M${x} 40V250`
    for (let y = 40; y <= 250; y += 20) grid += `M40 ${y}H200`
    let ripples = ''
    for (let i = 1; i <= 3; i += 1) ripples += `<ellipse cx="120" cy="282" rx="${i * 28}" ry="${i * 6}" ${line(P.violetLight, 0.9, 1 - i * 0.22)}/>`
    return (
      `<path d="${grid}" ${line(P.goldDeep, 0.5, 0.25)}/>` +
      `<path d="M40 40H200" ${line(P.gold, 3)}/>` +
      `<path d="M120 40V112" ${line(P.goldLight, 1.4)}/>` +
      `<path d="M78 112H162L120 196Z" fill="${P.violet}" opacity=".7" stroke="${P.goldLight}" stroke-width="1.6"/>` +
      `<path d="M120 124V170M104 140H136" ${line(P.goldLight, 1.4)}/>` +
      `<path d="M120 196V212" ${line(P.goldLight, 1.2)}/>` +
      `<circle cx="120" cy="226" r="14" fill="${P.goldLight}"/>` +
      ripples
    )
  },
}
