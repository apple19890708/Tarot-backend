// 今日星空（v30 3-4）：給一個時間點，算出七顆星在黃道上的位置、逆行與停滯、月相，
// 以及太陽所在的旬牌、宮廷牌範圍、象限。只產生結構化結果，不產生文字（文字在階段 4 的 formatter）。
//
// - 所有天文計算都在這一檔，其他程式不直接 require('astronomy-engine')：以後要換套件只改這裡（3-4）。
// - 黃經一律是「回歸黃道、當日真春分點」（ECT）：太陽 SunPosition、月亮 EclipticGeoMoon、
//   行星 GeoVector（含光行時與光行差）轉到當日真黃道。不用 J2000 黃道：2026 年差約 0.36°，會讓交界附近判斷錯。
// - 時間計算一律用 UTC；回應附 taipeiDate（台北日期）給前端顯示用，前端自己格式化時間。
// - 以 10 分鐘為一段計算並快取（ruleConfig SKY.bucketMinutes），同一段的請求只算一次；
//   存檔的紀錄用抽牌時間重算時，落在同一段就得到完全一樣的結果。
const Astronomy = require('astronomy-engine')

const { SKY, MOON_PHASES } = require('../../data/thoth/ruleConfig')
const { PLANET_KEYS, normalizeLongitude, signAt, decanAt, inRange } = require('../../data/thoth/astrology')
const { cards } = require('../../data/thoth/cards')

const BODY_NAME = { sun: 'Sun', moon: 'Moon', mercury: 'Mercury', venus: 'Venus', mars: 'Mars', jupiter: 'Jupiter', saturn: 'Saturn' }
const HOUR = 60 * 60 * 1000
const BUCKET = SKY.bucketMinutes * 60 * 1000

const round = (n, digits = 3) => Math.round(n * 10 ** digits) / 10 ** digits
// 兩個黃經相減，換到 -180～180（跨過 0° 時不會變成 359°）
const wrapDelta = (d) => ((((d + 180) % 360) + 360) % 360) - 180

// 宮廷牌（騎士、女王、王子）與王牌、公主：啟動時整理一次
const COURTS = cards.filter((c) => c.astrology.kind === 'span')
const QUADRANT_CARDS = cards.filter((c) => c.astrology.kind === 'quadrant')

function longitudeOf(key, date) {
  if (key === 'sun') return Astronomy.SunPosition(date).elon
  if (key === 'moon') return Astronomy.EclipticGeoMoon(date).lon
  const vector = Astronomy.GeoVector(BODY_NAME[key], date, true)
  return Astronomy.SphereFromVector(Astronomy.RotateVector(Astronomy.Rotation_EQJ_ECT(date), vector)).lon
}

// 每天移動幾度（正＝順行、負＝逆行）：比較前後各 12 小時的黃經
function dailyMotion(key, date) {
  const half = SKY.motionHalfWindowHours * HOUR
  const before = longitudeOf(key, new Date(date.getTime() - half))
  const after = longitudeOf(key, new Date(date.getTime() + half))
  return (wrapDelta(after - before) * 24) / (2 * SKY.motionHalfWindowHours)
}

function moonPhaseOf(angle) {
  const a = normalizeLongitude(angle)
  const index = Math.floor(((a + 22.5) % 360) / 45)
  const phase = MOON_PHASES[index]
  return { key: phase.key, zh: phase.zh, angle: round(a, 2) }
}

// 一個旬（0～35）關聯的牌：旬的數字牌、旬落在哪張宮廷牌的範圍、哪個象限的王牌與公主。
// 今日星空的太陽、本命旬（T8）共用。宮廷牌範圍的邊界都在 0°／10°／20°，一個旬一定整個落在一張宮廷牌裡。
function decanContext(index) {
  if (!Number.isInteger(index) || index < 0 || index > 35) throw new Error(`旬編號要是 0～35 的整數：${index}`)
  const mid = index * 10 + 5
  const decan = decanAt(mid)
  const sign = signAt(mid)
  const court = COURTS.find((c) => inRange(mid, c.astrology.from, c.astrology.to))
  const quadrant = QUADRANT_CARDS.filter((c) => inRange(mid, c.astrology.from, c.astrology.to))
  return {
    decan: index,
    sign: sign.key,
    planet: decan.planet,
    decanCard: decan.cardSlug,
    court: court.slug,
    quadrantSuit: quadrant[0].suit,
    quadrantCards: quadrant.map((c) => c.slug),
  }
}

function taipeiDateOf(date) {
  return new Date(date.getTime() + 8 * HOUR).toISOString().slice(0, 10)
}

function computeSky(date) {
  const bodies = PLANET_KEYS.map((key) => {
    const longitude = normalizeLongitude(longitudeOf(key, date))
    const sign = signAt(longitude)
    const decan = decanAt(longitude)
    const isPlanet = key !== 'sun' && key !== 'moon'
    const speed = isPlanet ? dailyMotion(key, date) : null
    return {
      key,
      longitude: round(longitude),
      sign: sign.key,
      degree: round(longitude - sign.from, 2),
      decan: decan.index,
      decanCard: decan.cardSlug,
      speed: speed === null ? null : round(speed, 4),
      // 太陽、月亮不會逆行
      retrograde: isPlanet && speed < 0,
      stationary: isPlanet && Math.abs(speed) < SKY.stationaryDegPerDay[key],
    }
  })
  const sun = bodies.find((b) => b.key === 'sun')
  return {
    at: date.toISOString(),
    taipeiDate: taipeiDateOf(date),
    bodies,
    sun: decanContext(sun.decan),
    moonPhase: moonPhaseOf(Astronomy.MoonPhase(date)),
    retrograde: bodies.filter((b) => b.retrograde).map((b) => b.key),
    stationary: bodies.filter((b) => b.stationary).map((b) => b.key),
  }
}

// 10 分鐘一段的快取（Map 依加入順序，滿了丟最舊的）
const cache = new Map()

function bucketStart(date) {
  return new Date(Math.floor(date.getTime() / BUCKET) * BUCKET)
}

function isSupportedDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return false
  const year = date.getUTCFullYear()
  return year >= SKY.minYear && year <= SKY.maxYear
}

// 對外：某個時間點的星空（以所在的 10 分鐘段計算）
function skyAt(date = new Date()) {
  if (!isSupportedDate(date)) throw new RangeError(`時間要在 ${SKY.minYear}～${SKY.maxYear} 年之間`)
  const start = bucketStart(date)
  const key = start.getTime()
  const hit = cache.get(key)
  if (hit) return hit
  const result = Object.freeze(computeSky(start))
  cache.set(key, result)
  if (cache.size > SKY.cacheEntries) cache.delete(cache.keys().next().value)
  return result
}

// 測試與驗證用：任意時間點的太陽黃經（不經過 10 分鐘分段）
function sunLongitudeAt(date) {
  return normalizeLongitude(longitudeOf('sun', date))
}

// 某天（台北日期 YYYY-MM-DD）中午的太陽所在旬，交界日附帶相鄰的那一旬（3-4）。
// 後端不收出生日期（D6），這支只給測試用來核對前端 zodiac.ts 的換算結果。
function birthDecanOnDate(isoDate) {
  const longitude = sunLongitudeAt(new Date(`${isoDate}T04:00:00Z`))
  const offset = longitude % 10
  const decan = Math.floor(longitude / 10)
  const alt = offset < SKY.cuspDegrees ? (decan + 35) % 36 : offset > 10 - SKY.cuspDegrees ? (decan + 1) % 36 : null
  return { decan, alt, longitude }
}

module.exports = { skyAt, computeSky, decanContext, moonPhaseOf, sunLongitudeAt, birthDecanOnDate, isSupportedDate, longitudeOf, _cache: cache }
