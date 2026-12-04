// 戰車（VII，巨蟹座，路徑 18）：四根柱撐起的頂篷，中央盛著光的聖杯與轉動的輪，底下四元素——帶著保護殼往前推進
module.exports = {
  draw({ P, line, f, glyph }) {
    let spokes = ''
    for (let i = 0; i < 12; i += 1) {
      const a = (Math.PI / 6) * i
      spokes += `M120 182L${f(120 + Math.cos(a) * 46)} ${f(182 + Math.sin(a) * 46)}`
    }
    const elements = ['fire', 'water', 'air', 'earth']
      .map((k, i) => glyph(k, 42 + i * 52, 284, 20, { color: i % 2 ? P.violetLight : P.goldLight, width: 1.4 }))
      .join('')
    return (
      `<path d="M26 74Q120 22 214 74Z" fill="${P.violet}" opacity=".45" stroke="${P.goldLight}" stroke-width="1.4"/>` +
      `<path d="M36 70V246M76 56V246M164 56V246M204 70V246" ${line(P.goldDeep, 1.4)}/>` +
      `<circle cx="120" cy="182" r="50" ${line(P.gold, 1.6)}/>` +
      `<path d="${spokes}" ${line(P.goldDeep, 0.8)}/>` +
      `<circle cx="120" cy="114" r="18" fill="${P.goldLight}" opacity=".9"/>` +
      `<path d="M102 128H138Q138 156 120 158Q102 156 102 128Z" fill="${P.gold}"/>` +
      `<path d="M120 158V182" ${line(P.gold, 1.6)}/>` +
      `<path d="M20 254H220" ${line(P.gold, 1.2)}/>` +
      elements
    )
  },
}
