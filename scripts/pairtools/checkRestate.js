// 抓兩種「後半句沒有新東西」的寫法（大×小，2026-12-02 work/wands 收尾時補的工具）：
//
//   重講：後半第一子句同時和開頭兩個子句各共用 ≥ 2 字片段，等於把兩張牌的狀態再說一次
//         （「推不動又被壓著，最需要的是先減量」）。這一句應該是一個不提牌面的通則。
//   跨列重複：同一個後半子句（以句號切開）出現在兩列以上，通常是同一欄寫到後面又想到同一招。
//   格言整句重講（2026-12-04 補）：格言整句（後半第一個句號之前）同時和開頭兩個子句共用 ≥ 2 字片段。
//         「X 的時候，Y 最能……」把兩個子句接起來，第一子句比對抓不到（v11 §19.1）。
//         money、love 不適用 §19，這個數字對它們只是參考。字面量法會漏掉換了字、意思仍兩邊都講的句子。
//
//   node scripts/pairtools/checkRestate.js <domain> <suit> [來源牌]
//
// 「重講」是字面比對，會有少數誤報（通則裡剛好用到牌義的字，例如「忙碌最會偽裝成進度」）；
// 列出來的句子逐句看，真的在重述才改。跨列重複一律要改。
const path = require('path');

const STOP = /^(你的|你在|你們|一個|這件|自己|的人|的時|時候|沒有|不是|一直|已經|還是|可以|什麼|你對|你很|你把|大家|了，)$/;
// 整句比對時多排除幾個太常見、不帶牌義的片段
const STOP_MAXIM = /^(之後|的事|起來|一起|出來|下來|別人|對方|身邊)$/;
const share = (a, b, stop = STOP) => {
  for (let i = 0; i + 2 <= a.length; i++) {
    const s = a.slice(i, i + 2);
    if (/[，。、；：]/.test(s) || STOP.test(s) || (stop !== STOP && stop.test(s))) continue;
    if (b.includes(s)) return s;
  }
  return '';
};
// 回傳 [和第一子句共用, 和第二子句共用]，沒有同時碰到兩邊時回傳 null
const maximHits = (s) => {
  const i = s.indexOf('。');
  const [h1, h2 = ''] = s.slice(0, i).split('，');
  const m = s.slice(i + 1).split('。')[0];
  const a = share(m, h1, STOP_MAXIM);
  const b = share(m, h2, STOP_MAXIM);
  return a && b ? [a, b] : null;
};
module.exports = { maximHits };
if (require.main === module) main();

function main() {
const [domain, suit, only] = process.argv.slice(2);
if (!domain || !suit) {
  console.error('用法：node scripts/pairtools/checkRestate.js <domain> <suit> [來源牌]');
  process.exit(1);
}
const { COMBOS } = require(path.join('..', 'pairs', domain, suit + '.js'));
const MAJORS = ['愚人', '魔術師', '女祭司', '女皇', '皇帝', '教皇', '戀人', '戰車', '力量', '隱士',
  '命運之輪', '正義', '吊人', '死神', '節制', '惡魔', '塔', '星星', '月亮', '太陽', '審判', '世界'];
// suit＝major 時檢查大×大（major.js 全部都是大牌對大牌）
const mixed = suit === 'major' ? COMBOS : COMBOS.filter((r) => MAJORS.includes(r[0]) !== MAJORS.includes(r[1]));

const count = {};
for (const [from, to, texts] of mixed) {
  texts.forEach((s, k) => {
    const i = s.indexOf('。');
    const [h1, h2 = ''] = s.slice(0, i).split('，');
    const first = s.slice(i + 1).split(/[。，]/)[0];
    const a = share(first, h1);
    const b = share(first, h2);
    if (!a || !b) return;
    count[from] = (count[from] || 0) + 1;
    if (only === from) console.log(`${to} ${k}　【${a}／${b}】 ${first}`);
  });
}
const total = Object.values(count).reduce((x, y) => x + y, 0);
if (!only) console.log(Object.entries(count).map(([k, v]) => `${k} ${v}`).join('、') || '（無）');
console.log(`重講兩張牌 ${only ? count[only] || 0 : total} 句`);

const seen = new Map();
for (const [from, to, texts] of mixed) {
  texts.forEach((s, k) => s.split('。').slice(1).filter(Boolean).forEach((c) => {
    if (!seen.has(c)) seen.set(c, []);
    seen.get(c).push(`${from}→${to}:${k}`);
  }));
}
const dups = [...seen].filter(([, v]) => v.length > 1 && (!only || v.some((x) => x.startsWith(only + '→'))));
dups.forEach(([c, v]) => console.log(`  ${c}　${v.join(' ')}`));
console.log(`跨列重複 ${dups.length} 句`);

let whole = 0;
for (const [from, to, texts] of mixed) {
  if (only && from !== only) continue;
  texts.forEach((s, k) => {
    const h = maximHits(s);
    if (!h) return;
    whole++;
    if (only) console.log(`  格言 ${to} ${k}　【${h[0]}／${h[1]}】 ${s.slice(s.indexOf('。') + 1).split('。')[0]}`);
  });
}
console.log(`格言整句重講 ${whole} 句`);
}
