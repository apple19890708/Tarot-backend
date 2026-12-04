// 托特塔羅的門檻與字典（v30 3-7）。調整門檻改這裡，並同步計畫書 doc/v30-thoth-tarot-plan.md 的決議紀錄。
// 階段 3 先放今日星空（3-4）用到的；階段 4 的規則 T1～T8 門檻之後加在這裡。

const { deepFreeze } = require('../../lib/deepFreeze')

const SKY = {
  // 今日星空以 10 分鐘為單位計算與快取（3-8 /sky）：同一段時間的請求只算一次，存回去的紀錄重算也得到同樣結果
  bucketMinutes: 10,
  // 快取最多留幾段（每段約 1KB）。/sky?at= 可以查任意時間，要有上限
  cacheEntries: 256,
  // 逆行：比較前後各 12 小時的黃經（3-4）
  motionHalfWindowHours: 12,
  // 停滯：一天移動不到這個度數（取 2026 年每顆星日行中位數的約 5%）。
  // 2026 全年模擬：水星每次停滯約 1.2 天、金星約 2.8 天、木星與土星約 4 天，和一般「停滯幾天」的說法一致。
  stationaryDegPerDay: {
    mercury: 0.07,
    venus: 0.06,
    mars: 0.03,
    jupiter: 0.007,
    saturn: 0.0037,
  },
  // 可以查的年份範圍（astronomy-engine 在這段時間的精度沒問題，也擋掉不合理的輸入）
  minYear: 1900,
  maxYear: 2100,
  // 本命旬：離旬的邊界不到這個度數算「交界日」（3-4，和前端 zodiac.ts 的 DECAN_EDGE 一致）
  cuspDegrees: 0.5,
}

// 月相：月亮和太陽的黃經差（0～360），以 45° 為一段、四個主要月相各佔前後 22.5°
const MOON_PHASES = [
  { key: 'new', zh: '新月', center: 0 },
  { key: 'waxing-crescent', zh: '眉月', center: 45 },
  { key: 'first-quarter', zh: '上弦月', center: 90 },
  { key: 'waxing-gibbous', zh: '盈凸月', center: 135 },
  { key: 'full', zh: '滿月', center: 180 },
  { key: 'waning-gibbous', zh: '虧凸月', center: 225 },
  { key: 'last-quarter', zh: '下弦月', center: 270 },
  { key: 'waning-crescent', zh: '殘月', center: 315 },
]

module.exports = deepFreeze({ SKY, MOON_PHASES })
