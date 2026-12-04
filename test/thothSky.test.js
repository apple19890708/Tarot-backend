// 托特今日星空（v30 階段 3，計畫書 3-4）：用天文台公布的時刻核對 src/lib/astro/sky.js。
//
// 標準答案的來源（2026-12-04 查）：
// - 二十四節氣、月相：香港天文台「二十四節氣的日期及時間資料」「月相的日期及時間資料」2026 年
//   （https://www.hko.gov.hk/tc/gts/astronomy/Solar_Term.htm、Moon_Phase.htm；根據英國皇家航海曆書局與美國海軍天文台的資料，
//   香港時間＝UTC+8，和台北時間相同）。中央氣象署的天文日曆頁面當天查不到（404）。
// - 外行星停滯（開始／結束逆行）：in-the-sky.org 的 2026 年逆行表（以 NASA DE440 星曆計算，台灣時間）。
// 誤差要求（3-4）：星座判斷在交界前後 1 小時內可以不同，其他時間要一致。
const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')

const { skyAt, computeSky, decanContext, moonPhaseOf, sunLongitudeAt, birthDecanOnDate, _cache } = require('../src/lib/astro/sky')
const { SKY } = require('../src/data/thoth/ruleConfig')
const { DECANS, SIGNS } = require('../src/data/thoth/astrology')
const { cardBySlug } = require('../src/data/thoth/cards')
const { signToken } = require('../src/lib/jwt')
const { createAuthMiddleware } = require('../src/middleware/auth')
const { createThothRouter } = require('../src/routes/thoth')
const User = require('../src/models/User')

const HOUR = 3600e3
const DAY = 24 * HOUR
// 「M 月 D 日 HH:MM」台北時間 → Date
const tpe = (m, d, hm) => new Date(`2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}T${hm}:00+08:00`)
const angleGap = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180)

// 香港天文台 2026 年二十四節氣（月、日、時間），依序是黃經 285°、300°、…、270°
const SOLAR_TERMS = [
  [1, 5, '16:23'], [1, 20, '09:45'], [2, 4, '04:02'], [2, 18, '23:52'], [3, 5, '21:59'], [3, 20, '22:46'],
  [4, 5, '02:40'], [4, 20, '09:39'], [5, 5, '19:49'], [5, 21, '08:37'], [6, 5, '23:48'], [6, 21, '16:25'],
  [7, 7, '09:57'], [7, 23, '03:13'], [8, 7, '19:43'], [8, 23, '10:19'], [9, 7, '22:41'], [9, 23, '08:05'],
  [10, 8, '14:29'], [10, 23, '17:38'], [11, 7, '17:52'], [11, 22, '15:23'], [12, 7, '10:53'], [12, 22, '04:50'],
]

// 香港天文台 2026 年月相：[月, 日, 時間, 月相角]（新月 0、上弦 90、滿月 180、下弦 270）
const MOON = [
  [1, 3, '18:03', 180], [1, 10, '23:48', 270], [1, 19, '03:52', 0], [1, 26, '12:47', 90],
  [2, 2, '06:09', 180], [2, 9, '20:43', 270], [2, 17, '20:01', 0], [2, 24, '20:28', 90],
  [3, 3, '19:38', 180], [3, 11, '17:39', 270], [3, 19, '09:23', 0], [3, 26, '03:18', 90],
  [4, 2, '10:12', 180], [4, 10, '12:52', 270], [4, 17, '19:52', 0], [4, 24, '10:32', 90],
  [5, 2, '01:23', 180], [5, 10, '05:10', 270], [5, 17, '04:01', 0], [5, 23, '19:11', 90], [5, 31, '16:45', 180],
  [6, 8, '18:01', 270], [6, 15, '10:54', 0], [6, 22, '05:55', 90], [6, 30, '07:57', 180],
  [7, 8, '03:29', 270], [7, 14, '17:44', 0], [7, 21, '19:06', 90], [7, 29, '22:36', 180],
  [8, 6, '10:21', 270], [8, 13, '01:37', 0], [8, 20, '10:46', 90], [8, 28, '12:19', 180],
  [9, 4, '15:51', 270], [9, 11, '11:27', 0], [9, 19, '04:44', 90], [9, 27, '00:49', 180],
  [10, 3, '21:25', 270], [10, 10, '23:50', 0], [10, 19, '00:13', 90], [10, 26, '12:12', 180],
  [11, 2, '04:28', 270], [11, 9, '15:02', 0], [11, 17, '19:48', 90], [11, 24, '22:54', 180],
  [12, 1, '14:09', 270], [12, 9, '08:52', 0], [12, 17, '13:43', 90], [12, 24, '09:28', 180], [12, 31, '03:00', 270],
]
const PHASE_KEY = { 0: 'new', 90: 'first-quarter', 180: 'full', 270: 'last-quarter' }

test('節氣：香港天文台 2026 年 24 個節氣時刻，太陽黃經都在 15° 的倍數上（誤差 0.02° 內）', () => {
  SOLAR_TERMS.forEach(([m, d, hm], i) => {
    const expected = (285 + i * 15) % 360
    const lon = sunLongitudeAt(tpe(m, d, hm))
    assert.ok(angleGap(lon, expected) < 0.02, `${m}/${d} ${hm}：${lon.toFixed(4)}，應為 ${expected}`)
  })
})

test('節氣：12 個中氣是太陽換星座的時刻，前 1 小時還在上一個星座、後 1 小時已在新星座', () => {
  SOLAR_TERMS.filter((_, i) => i % 2 === 1).forEach(([m, d, hm]) => {
    const at = tpe(m, d, hm)
    const before = skyAt(new Date(at.getTime() - HOUR)).bodies[0]
    const after = skyAt(new Date(at.getTime() + HOUR)).bodies[0]
    const enter = SIGNS[(SIGNS.findIndex((s) => s.key === before.sign) + 1) % 12]
    assert.equal(after.sign, enter.key, `${m}/${d}：${before.sign} → ${after.sign}`)
    assert.equal(after.degree < 1 && before.degree > 29, true, `${m}/${d}`)
  })
  // 春分：雙魚座最後一旬 → 牡羊座第一旬（權杖二）
  assert.equal(skyAt(tpe(3, 20, '23:50')).sun.decanCard, 'wands-02')
  assert.equal(skyAt(tpe(3, 20, '21:40')).sun.decanCard, 'cups-10')
})

test('月相：香港天文台 2026 年 50 個朔、上弦、望、下弦時刻，月相角誤差 0.1° 內、名稱正確', () => {
  for (const [m, d, hm, angle] of MOON) {
    const sky = computeSky(tpe(m, d, hm))
    assert.ok(angleGap(sky.moonPhase.angle, angle) < 0.1, `${m}/${d} ${hm}：${sky.moonPhase.angle}，應為 ${angle}`)
    assert.equal(sky.moonPhase.key, PHASE_KEY[angle], `${m}/${d}`)
  }
  // 中間的四個階段與 0°／360° 的接縫
  assert.equal(moonPhaseOf(359.9).key, 'new')
  assert.equal(moonPhaseOf(22.4).key, 'new')
  assert.equal(moonPhaseOf(22.6).key, 'waxing-crescent')
  assert.equal(moonPhaseOf(140).key, 'waxing-gibbous')
  assert.equal(moonPhaseOf(240).key, 'waning-gibbous')
  assert.equal(moonPhaseOf(330).key, 'waning-crescent')
})

test('逆行：木星、土星 2026 年的停滯時刻（DE440）前後一天，逆行與否和公布的一致；停滯當下標「停滯」', () => {
  const planet = (sky, key) => sky.bodies.find((b) => b.key === key)
  const stations = [
    // [行星, 停滯時刻（台灣時間）, 停滯之後是否逆行]
    ['jupiter', tpe(3, 11, '11:36'), false],
    ['saturn', tpe(7, 27, '03:29'), true],
    ['saturn', tpe(12, 11, '08:00'), false],
    ['jupiter', tpe(12, 13, '08:47'), true],
  ]
  for (const [key, at, retroAfter] of stations) {
    const label = `${key} ${at.toISOString()}`
    assert.equal(planet(computeSky(new Date(at.getTime() - DAY)), key).retrograde, !retroAfter, `${label} 前一天`)
    assert.equal(planet(computeSky(new Date(at.getTime() + DAY)), key).retrograde, retroAfter, `${label} 後一天`)
    assert.equal(planet(computeSky(at), key).stationary, true, `${label} 停滯`)
    // 停滯前後一個月就不算停滯
    assert.equal(planet(computeSky(new Date(at.getTime() + 30 * DAY)), key).stationary, false, `${label} 一個月後`)
  }
})

test('逆行：2026 全年每 6 小時抽樣，水星逆行 3 次、每次 19～26 天；太陽、月亮不會逆行；停滯天數合理', () => {
  const periods = { mercury: [], venus: [], mars: [] }
  const stationaryHours = { mercury: 0, jupiter: 0, saturn: 0 }
  const open = {}
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += 6 * HOUR) {
    const sky = computeSky(new Date(t))
    for (const b of sky.bodies) {
      if (b.key === 'sun' || b.key === 'moon') {
        assert.equal(b.retrograde || b.stationary, false)
        assert.equal(b.speed, null)
        continue
      }
      if (b.key in stationaryHours && b.stationary) stationaryHours[b.key] += 6
      if (!(b.key in periods)) continue
      if (b.retrograde && open[b.key] === undefined) open[b.key] = t
      if (!b.retrograde && open[b.key] !== undefined) {
        periods[b.key].push((t - open[b.key]) / DAY)
        delete open[b.key]
      }
    }
  }
  assert.equal(periods.mercury.length, 3)
  assert.ok(periods.mercury.every((days) => days >= 19 && days <= 26), periods.mercury.join(','))
  // 金星 2026 年 10～11 月逆行一次（約 6 週）；火星 2026 年沒有逆行
  assert.equal(periods.venus.length, 1)
  assert.ok(periods.venus[0] > 38 && periods.venus[0] < 45, String(periods.venus[0]))
  assert.equal(periods.mars.length, 0)
  // 停滯門檻（ruleConfig SKY.stationaryDegPerDay）：水星每年 6 次停滯合計約 7 天，木星、土星兩次合計約 8 天
  assert.ok(stationaryHours.mercury >= 3 * 24 && stationaryHours.mercury <= 12 * 24, `水星停滯 ${stationaryHours.mercury} 小時`)
  for (const key of ['jupiter', 'saturn']) assert.ok(stationaryHours[key] >= 4 * 24 && stationaryHours[key] <= 14 * 24, `${key} 停滯 ${stationaryHours[key]} 小時`)
})

test('今日旬牌：2026-12-04 太陽在射手座 12°（第二旬，月亮在射手）→ 權杖九，也在權杖騎士的範圍、聖杯象限（計畫書 3-4 的例子）', () => {
  const sky = skyAt(tpe(12, 4, '12:00'))
  const sun = sky.bodies[0]
  assert.equal(sun.key, 'sun')
  assert.equal(sun.sign, 'sagittarius')
  assert.ok(sun.degree > 11.5 && sun.degree < 12.5)
  assert.deepEqual(sky.sun, {
    decan: 25,
    sign: 'sagittarius',
    planet: 'moon',
    decanCard: 'wands-09',
    court: 'wands-knight',
    quadrantSuit: 'cups',
    quadrantCards: ['cups-ace', 'cups-princess'],
  })
  assert.equal(sky.taipeiDate, '2026-12-04')
  // 七顆星都有位置，數字牌和 cards.js 的旬一致
  assert.deepEqual(sky.bodies.map((b) => b.key), ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'])
  for (const b of sky.bodies) {
    assert.equal(b.decanCard, DECANS[b.decan].cardSlug)
    assert.equal(cardBySlug.get(b.decanCard).astrology.decan, b.decan)
    assert.ok(b.longitude >= 0 && b.longitude < 360)
  }
  // 土星 12 月 11 日才結束逆行
  assert.deepEqual(sky.retrograde, ['saturn'])
})

test('旬的關聯牌：36 旬各有數字牌、一張宮廷牌（騎士／女王／王子）、象限的王牌與公主；不合法的旬編號丟錯', () => {
  const courts = new Set()
  for (let i = 0; i < 36; i += 1) {
    const ctx = decanContext(i)
    assert.equal(ctx.decanCard, DECANS[i].cardSlug)
    const court = cardBySlug.get(ctx.court)
    assert.ok(['knight', 'queen', 'prince'].includes(court.rank), `${i}`)
    courts.add(ctx.court)
    assert.deepEqual(ctx.quadrantCards.map((s) => cardBySlug.get(s).rank).sort(), ['ace', 'princess'])
    assert.equal(cardBySlug.get(ctx.quadrantCards[0]).suit, ctx.quadrantSuit)
  }
  assert.equal(courts.size, 12, '12 張宮廷牌各管 3 旬')
  // 權杖女王 350°～20° 跨過 0°：雙魚座最後一旬（35）和牡羊座前兩旬（0、1）
  assert.equal(decanContext(35).court, 'wands-queen')
  assert.equal(decanContext(0).court, 'wands-queen')
  assert.equal(decanContext(2).court, 'disks-prince')
  for (const bad of [-1, 36, 1.5, '3', null]) assert.throws(() => decanContext(bad), /0～35/)
})

test('本命旬（核對前端 zodiac.ts）：台北中午的太陽；交界日附帶相鄰旬，35 與 0 會繞回', () => {
  assert.deepEqual(
    (({ decan, alt }) => ({ decan, alt }))(birthDecanOnDate('2026-03-20')),
    { decan: 35, alt: 0 },
  )
  const normal = birthDecanOnDate('2026-12-04')
  assert.equal(normal.decan, 25)
  assert.equal(normal.alt, null)
  // 交界日佔所有日子的比例（0.5° 約半天，一年約 36 次 × 1 天）
  let cusp = 0
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += DAY) {
    const r = birthDecanOnDate(new Date(t).toISOString().slice(0, 10))
    if (r.alt !== null) {
      cusp += 1
      assert.equal(Math.min((r.alt - r.decan + 36) % 36, (r.decan - r.alt + 36) % 36), 1)
    }
  }
  assert.ok(cusp >= 25 && cusp <= 45, `2026 年交界日 ${cusp} 天`)
})

test('快取：同一個 10 分鐘段回傳同一個結果；快取有上限；年份超出範圍丟 RangeError', () => {
  const a = skyAt(new Date('2030-05-05T05:01:00Z'))
  const b = skyAt(new Date('2030-05-05T05:09:59Z'))
  assert.equal(a, b)
  assert.equal(a.at, '2030-05-05T05:00:00.000Z')
  assert.notEqual(skyAt(new Date('2030-05-05T05:10:00Z')), a)
  assert.ok(Object.isFrozen(a))
  for (let i = 0; i < SKY.cacheEntries + 20; i += 1) skyAt(new Date(Date.UTC(2031, 0, 1) + i * 10 * 60e3))
  assert.ok(_cache.size <= SKY.cacheEntries)
  assert.throws(() => skyAt(new Date('1850-01-01T00:00:00Z')), RangeError)
  assert.throws(() => skyAt(new Date('nope')), RangeError)
})

// ---- 路由 GET /api/thoth/sky ----

const SECRET = 'test-secret-do-not-use-in-production'

async function withServer(app, run) {
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance))
  })
  try {
    await run(`http://127.0.0.1:${server.address().port}`)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
}

test('GET /sky：要登入；at 省略是現在；at 只收含時區的 ISO 時間與 1900～2100 年，其他 400；快取標頭', async () => {
  const member = new User({ email: 'sky@example.com', passwordHash: 'x', role: 'member' })
  const { requireAuth } = createAuthMiddleware({ findUserById: async (id) => (id === String(member._id) ? member : null), secret: SECRET })
  const app = express()
  app.use('/api/thoth', createThothRouter({ requireAuth }))
  const auth = { headers: { Authorization: `Bearer ${signToken(member, { secret: SECRET })}` } }
  await withServer(app, async (base) => {
    assert.equal((await fetch(`${base}/api/thoth/sky`)).status, 401)

    const now = await fetch(`${base}/api/thoth/sky`, auth)
    assert.equal(now.status, 200)
    assert.equal(now.headers.get('cache-control'), 'private, max-age=300')
    const body = await now.json()
    assert.deepEqual(Object.keys(body).sort(), ['at', 'bodies', 'moonPhase', 'retrograde', 'stationary', 'sun', 'taipeiDate'])
    assert.ok(Math.abs(new Date(body.at).getTime() - Date.now()) < 11 * 60e3)

    const fixed = await fetch(`${base}/api/thoth/sky?at=${encodeURIComponent('2026-12-04T12:00:00+08:00')}`, auth)
    assert.equal(fixed.status, 200)
    assert.equal(fixed.headers.get('cache-control'), 'private, max-age=86400')
    assert.equal((await fixed.json()).sun.decanCard, 'wands-09')
    assert.equal((await fetch(`${base}/api/thoth/sky?at=2026-12-04T04:00Z`, auth)).status, 200)

    for (const bad of ['2026-12-04', '2026-12-04T12:00:00', 'tomorrow', '1850-01-01T00:00:00Z', '2200-01-01T00:00:00Z', '2026-13-40T99:00:00Z', `2026-12-04T12:00:00Z${'0'.repeat(50)}`]) {
      const res = await fetch(`${base}/api/thoth/sky?at=${encodeURIComponent(bad)}`, auth)
      assert.equal(res.status, 400, bad)
      assert.match((await res.json()).message, /at/)
    }
    // 重複的 at（陣列）也擋
    assert.equal((await fetch(`${base}/api/thoth/sky?at=2026-12-04T04:00Z&at=2026-12-05T04:00Z`, auth)).status, 400)

    // 不存在的日期、時間、時區（new Date 會默默推到別天）→ 格式錯誤；被時區推出 1900～2100 → 年份錯誤（api-reviewer 2026-12-04）
    const status = async (at) => {
      const res = await fetch(`${base}/api/thoth/sky?at=${encodeURIComponent(at)}`, auth)
      return { code: res.status, message: res.status === 400 ? (await res.json()).message : '' }
    }
    for (const bad of ['2026-02-30T12:00Z', '2026-04-31T00:00Z', '2026-02-29T00:00Z', '2026-00-10T00:00Z', '2026-12-04T24:00Z', '2026-12-04T12:60Z', '2026-12-04T12:00:60Z', '2026-12-04T12:00+24:00', '2026-12-04T12:00+99:99', '', '2026-12-04t12:00z']) {
      const r = await status(bad)
      assert.equal(r.code, 400, bad)
      assert.match(r.message, /含時區的 ISO 時間/, bad)
    }
    assert.equal((await status('2028-02-29T00:00Z')).code, 200, '閏年 2 月 29 日')
    for (const bad of ['1900-01-01T00:00+14:00', '2100-12-31T23:59-14:00']) assert.match((await status(bad)).message, /1900～2100/, bad)
    for (const ok of ['1900-01-01T00:00Z', '2100-12-31T23:59Z', '2026-12-04T12:00+14:00']) assert.equal((await status(ok)).code, 200, ok)
  })
})
