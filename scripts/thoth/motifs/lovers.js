// 戀人（VI，雙子座，路徑 17）：兩個交疊的圓（一金一紫），一支箭從上方穿過交集——兩股不同的力量選擇結合
module.exports = {
  draw({ P, line }) {
    return (
      `<circle cx="92" cy="176" r="62" fill="${P.gold}" opacity=".16" stroke="${P.gold}" stroke-width="1.6"/>` +
      `<circle cx="148" cy="176" r="62" fill="${P.violet}" opacity=".3" stroke="${P.violetLight}" stroke-width="1.6"/>` +
      `<path d="M120 124A62 62 0 0 1 120 228A62 62 0 0 1 120 124Z" fill="${P.goldLight}" opacity=".35"/>` +
      `<path d="M120 36V266" ${line(P.goldLight, 1.8)}/>` +
      `<path d="M120 278L112 262H128Z" fill="${P.goldLight}"/>` +
      `<path d="M120 36L110 24M120 36L130 24M120 46L110 34M120 46L130 34" ${line(P.gold, 1.4)}/>` +
      `<path d="M104 70Q78 52 56 62Q76 68 86 80Q96 74 104 80M136 70Q162 52 184 62Q164 68 154 80Q144 74 136 80" fill="${P.violet}" stroke="${P.goldLight}" stroke-width=".8"/>` +
      `<circle cx="92" cy="176" r="5" fill="${P.gold}"/><circle cx="148" cy="176" r="5" fill="${P.violetLight}"/>` +
      `<path d="M40 296H200" ${line(P.goldDeep, 0.8)}/>`
    )
  },
}
