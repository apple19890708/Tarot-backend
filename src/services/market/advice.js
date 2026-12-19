// 操作建議：把技術面、歷史回測、策略狀態、機器學習整理成一份固定規則算出來的建議。
// 不靠 AI 臨場判斷——同一份資料每次得到同一個結論，畫面和 AI 分析都以這份為準。
// 文字在這裡產生，前端只負責排版與上色。
const { round } = require('./indicators')
const { valuationBasis } = require('./twseData')

// 規則版本：判斷方法改了就加一，命中率統計才能分開新舊規則的紀錄（tracking.js）
// 2：技術面三項合計上限 2 分、回測改用信賴區間、輸給買進持有的策略不列入、出場點跳過 1 倍 ATR 內的支撐、大盤方向調整信心
// 3：籌碼要佔成交量 1% 以上或連 3 天才計分；機器學習的「可以參考」改用信賴區間
// 4：依歷史重算的結果重訂計分（doc/v22-market-rules-research-plan.md）。55 檔、每 5 個交易日用當時的資料重算一次（7,765 次）：
//    版本 3 的偏多之後 10 天上漲 56.1%、偏空之後 56.4%，沒有分辨力。逐項看，只有長趨勢（年線、離一年高點）有：
//    新計分的偏多 57.5%、偏空 48.8%，前後兩段都成立（台股明顯、美股大型股沒有差別）。
//    所以：年線與離一年高點各 1 分、均線排列 0.5 分、回測訊號各 0.5 分；月線、季線、最佳策略、機器學習、大盤只列出不計分。
//    出場點改用 2 倍 ATR（收盤跌破），不再拿支撐當出場點；目標價至少離現價 1 倍 ATR
// 5：方向計分不變，只改價位（2026-12-19，doc/v22-market-rules-research-plan.md 的「規則版本 5」）：
//    出場點剛好落在近 20／60 日低點上方一點點時，移到低點下方（0050：2 倍 ATR 是 82.9、近 60 日低點 82.05）；
//    偏空的反彈減碼點改用離現價 0.5 倍 ATR 以上的第一個壓力（原本 1 倍，常跳過年線、直接跳到更遠的缺口）；
//    偏空時「還沒進場」的條件改成站回年線（長期趨勢的分界），持有者的步驟和建議部位對齊
const RULE_VERSION = 5
// 離一年高點：不到這麼多 % 算接近高點（偏多）；低這麼多 % 以上算弱勢（偏空）
const NEAR_HIGH_PCT = 8
const FAR_FROM_HIGH_PCT = 20
// 回測訊號的權重：歷史重算裡「有優勢」的訊號之後並沒有比較準，加進來不好不壞，只給半分
const BACKTEST_WEIGHT = 0.5
// 只列出、不計分的說明（畫面的依據清單會顯示）
const NOT_SCORED = '歷史驗證：照它判斷方向沒有比較準，只列出來參考，不計分'
// 出場點（規則版本 4）：現價 − 這麼多倍 ATR，「收盤」跌破才算。不再拿支撐當出場點：
// 實測（doc/v22-market-rules-research-plan.md）用最近的支撐當出場點，20 天內 75% 會碰到、其中近一半之後是漲的；2 倍 ATR 收盤跌破是 36%、被洗 19%。
// 和策略回測的停損同一個倍數
const STOP_ATR_MULTIPLE = 2
// 出場點最遠離現價這麼多 %（波動極大時 2 倍 ATR 會遠到沒有意義）；碰到上限時另外提醒部位放小
const MAX_STOP_PCT = 10
// 沒有 ATR 時，停損用固定比例
const FALLBACK_STOP_PCT = 7
// 目標價／減碼點至少要離現價這麼多倍 ATR（更近的一天就會碰到，當目標沒有意義）
const MIN_TARGET_ATR = 1
// 上方沒有夠遠的壓力時，目標用現價 ＋ 這麼多倍 ATR 估
const FALLBACK_TARGET_ATR = 3
// 文字裡「等拉回到哪裡」「反彈到哪裡」用的支撐壓力，至少離現價這麼多倍 ATR；偏空的反彈減碼點也用這個距離
const MIN_REFERENCE_ATR = 0.5
// 出場點不要貼在近期低點上方（規則版本 5）：2 倍 ATR 的出場點和近 20／60 日低點的距離在
// 「低點比出場點低 0.75 倍 ATR」到「高 0.25 倍 ATR」之間，就把出場點移到低點下方 0.1 倍 ATR。
// 低點是很多人看的價位，出場點放在它上面一點點，跌去測試低點的途中就會先被洗出場。
// 實測（55 檔、5 年日 K、每 5 天買進抱 20 天，只看這類情況 2,429 次）：出場率 36.9% → 31.4%，
// 被洗出場（出場後第 20 天其實高於買進價）佔全部交易 5.8% → 4.0%，平均報酬 1.73% → 1.80%，最差 5% 從 −10.6% 到 −10.9%
const STOP_LOW_BELOW_ATR = 0.75
const STOP_LOW_ABOVE_ATR = 0.25
const STOP_LOW_BUFFER_ATR = 0.1
// 部位大小的算法：每筆最多願意賠總資金的這麼多 %（常見的 1% 原則）
const RISK_PER_TRADE_PCT = 1

function fmt(value) {
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

// ---- 證據：每一項都有方向（+1 偏多、-1 偏空、0 中性）與權重 ----

// 長期趨勢（規則版本 4）：年線位置、離一年高點。歷史重算裡唯一有分辨力的兩項。資料不到一年時沒有
function longTrendEvidence(price, indicators) {
  const evidence = []
  const year = indicators?.ma240 ?? null
  if (year !== null) {
    evidence.push({
      group: '長期趨勢',
      label: price >= year ? '股價在年線之上' : '股價在年線之下',
      detail: `年線（近 240 個交易日的平均價）${fmt(year)}`,
      direction: price >= year ? 1 : -1,
      weight: 1,
    })
  }
  const high = indicators?.high250 ?? null
  if (high !== null && high > 0) {
    const gap = round((1 - price / high) * 100, 1)
    const direction = gap <= NEAR_HIGH_PCT ? 1 : gap >= FAR_FROM_HIGH_PCT ? -1 : 0
    evidence.push({
      group: '長期趨勢',
      label: direction > 0 ? '接近一年高點' : direction < 0 ? '離一年高點很遠' : '離一年高點有一段距離',
      detail:
        `一年高點 ${fmt(high)}，現價低 ${Math.max(gap, 0)}%` +
        (direction > 0 ? `（${NEAR_HIGH_PCT}% 以內算強勢）` : direction < 0 ? `（${FAR_FROM_HIGH_PCT}% 以上算弱勢）` : `，介於 ${NEAR_HIGH_PCT}%～${FAR_FROM_HIGH_PCT}% 之間，不列入`),
      direction,
      weight: direction === 0 ? 0 : 1,
    })
  }
  return evidence
}

// 均線排列 0.5 分；站上／跌破月線、季線和排列講的是同一件事，歷史重算裡加進來反而比較不準，只列出不計分
function trendEvidence(signals) {
  const evidence = []
  const find = (key) => signals.find((signal) => signal.key === key)
  const trend = find('trend')
  if (trend) {
    const direction = trend.value === '多頭排列' ? 1 : trend.value === '空頭排列' ? -1 : 0
    // 「均線糾結」本身已含均線兩字
    const label = trend.value.startsWith('均線') ? trend.value : `均線${trend.value}`
    evidence.push({ group: '技術面', label, detail: direction === 0 ? '沒有方向，不列入' : null, direction, weight: direction === 0 ? 0 : 0.5 })
  }
  for (const key of ['ma20', 'ma60']) {
    const signal = find(key)
    if (signal) {
      evidence.push({
        group: '技術面',
        label: `${signal.value}${signal.label}`,
        detail: '和均線排列講的是同一件事，只列出來參考，不計分',
        direction: signal.value === '站上' ? 1 : -1,
        weight: 0,
      })
    }
  }
  return evidence
}

// 訊號本身不直接決定方向，看它在這檔股票過去之後真的偏漲還是偏跌（10 日）。
// 結論由 backtest.js 的 judgeSignal 算好（信賴區間），這裡只轉成依據與說明文字
function backtestEvidence(backtest) {
  if (!backtest) return []
  const base = (days) => backtest.baseline.find((b) => b.days === days)?.winRate
  return backtest.signals
    .filter((signal) => signal.key !== 'trend' && signal.key !== 'ma20' && signal.key !== 'ma60')
    .map((signal) => {
      const label = `${signal.label} ${signal.value}`
      const stat = signal.horizons.find((h) => h.days === 10)
      const verdict = signal.verdict
      if (!verdict || verdict.reason === 'few') {
        return { group: '歷史回測', label, detail: `過去只出現 ${signal.occurrences} 次，樣本太少不計入`, direction: 0, weight: 0 }
      }
      if (verdict.reason === 'inconsistent') {
        const { early, late } = signal.periods
        return {
          group: '歷史回測',
          label,
          detail: `前期 10 日上漲 ${early.winRate}%（當時平常 ${early.baseline}%）、後期 ${late.winRate}%（當時平常 ${late.baseline}%），前後方向相反，不計入`,
          direction: 0,
          weight: 0,
        }
      }
      const head = `過去 ${signal.occurrences} 次，10 日上漲 ${stat.winRate}%（平常 ${base(10)}%），合理範圍 ${verdict.interval.low}～${verdict.interval.high}%`
      const tail = {
        edge: verdict.direction > 0 ? '整個範圍都高於平常，之後偏漲' : '整個範圍都低於平常，之後偏跌',
        noEdge: '範圍包含平常的比例，看不出優勢',
        horizonConflict: '10 日看起來有差，但 5 日或 20 日方向相反，不算有優勢',
      }[verdict.reason]
      return { group: '歷史回測', label, detail: `${head}；${tail}`, direction: verdict.direction, weight: verdict.direction === 0 ? 0 : BACKTEST_WEIGHT }
    })
}

// 過去表現最好的技術策略（不含買進持有）現在是持有還是空手。
// 規則版本 4 起只列出不計分：歷史重算裡，最佳策略「持有中」之後 10 天上漲 54.2%、「空手」之後 56.4%，方向反而相反
function strategyEvidence(strategies) {
  if (!strategies) return []
  const buyHold = strategies.strategies.find((s) => s.key === 'buyHold')
  const best = strategies.strategies
    .filter((s) => s.key !== 'buyHold' && s.totalReturn !== null)
    .sort((a, b) => b.totalReturn - a.totalReturn)[0]
  if (!best) return []
  const pct = (value) => `${value > 0 ? '+' : ''}${value}%`
  const versus = !buyHold
    ? ''
    : best.totalReturn > buyHold.totalReturn
      ? `，贏過買進持有（${pct(buyHold.totalReturn)}）`
      : `，輸給買進持有（${pct(buyHold.totalReturn)}）`
  return [
    {
      group: '策略',
      label: `${best.label}策略${best.holdingNow ? '持有中' : '目前空手'}`,
      detail: `近 ${strategies.years} 年表現最好的技術策略（${pct(best.totalReturn)}）${versus}。${NOT_SCORED}`,
      direction: best.holdingNow ? 1 : -1,
      weight: 0,
    },
  ]
}

// 籌碼：外資、投信的買賣超方向；融資與股價背離。上櫃只有最新一日，權重減半
function chipsEvidence(chips) {
  const summary = chips?.summary
  if (!summary) return []
  const weight = chips.latestOnly ? 0.5 : 1
  const evidence = []
  for (const key of ['foreign', 'trust']) {
    const part = summary[key]
    if (part && part.total !== 0) {
      // 淨買賣超太小（佔同期成交量不到 CHIP_MIN_VOLUME_PCT）又沒有連續 CHIP_MIN_STREAK 天同方向，是雜訊不計分。
      // 沒有成交量資料（volumePct 為 null）時照舊計分
      const small = part.volumePct !== null && part.volumePct !== undefined && Math.abs(part.volumePct) < CHIP_MIN_VOLUME_PCT
      const noise = small && Math.abs(part.streak ?? 0) < CHIP_MIN_STREAK
      evidence.push({
        group: '籌碼',
        label: part.text,
        detail: noise
          ? `只佔同期成交量 ${Math.abs(part.volumePct)}%，也沒有連續 ${CHIP_MIN_STREAK} 天同方向，量太小不計入`
          : part.volumePct !== null && part.volumePct !== undefined
            ? `佔同期成交量 ${Math.abs(part.volumePct)}%`
            : null,
        direction: noise ? 0 : Math.sign(part.total),
        weight: noise ? 0 : weight,
      })
    }
  }
  if (summary.margin) {
    evidence.push({
      group: '籌碼',
      label: summary.margin.text,
      direction: summary.margin.direction,
      weight: summary.margin.direction === 0 ? 0 : weight,
      detail: summary.margin.direction === 0 ? '融資變化不大或和股價同向，不列入' : null,
    })
  }
  return evidence
}

// 機器學習：規則版本 4 起只列出不計分。55 檔滾動驗證（4 萬多筆樣本外預測）準確率 51%，低於一律猜漲的 53%；
// 單一檔「樣本外有贏過基準」多半只是運氣（歷史重算裡標示可靠的 38 次，之後 10 天上漲 42%）
function predictionEvidence(prediction) {
  if (!prediction || prediction.probabilityUp === null) return []
  const p = prediction.probabilityUp
  return [
    {
      group: '機器學習',
      label: `模型預測上漲機率 ${p}%`,
      detail: `樣本外準確率 ${prediction.testAccuracy}%（基準 ${prediction.baselineAccuracy}%）。${NOT_SCORED}`,
      direction: p >= 55 ? 1 : p <= 45 ? -1 : 0,
      weight: 0,
    },
  ]
}

// ---- 價位 ----

// 近 20／60 日低點（現價以下才算）；兩個一樣時合成一個
function recentLows(price, indicators) {
  const low20 = indicators?.low20 ?? null
  const low60 = indicators?.low60 ?? null
  const lows = []
  if (low60 !== null && low60 < price) lows.push({ price: low60, label: low20 === low60 ? '近 20／60 日低點' : '近 60 日低點' })
  if (low20 !== null && low20 < price && low20 !== low60) lows.push({ price: low20, label: '近 20 日低點' })
  return lows
}

// stance：偏空時上方價位是反彈減碼點，用比較近的壓力
function pickLevels(price, analysis, indicators, stance = 'neutral') {
  const supports = analysis?.supports ?? []
  const resistances = analysis?.resistances ?? []
  const atr = indicators?.atr14 ?? null
  const distancePct = (level) => ((price - level) / price) * 100

  // 出場點：2 倍 ATR，最遠 −10%
  let stopLoss
  let noisyStop = false
  // 出場點貼著低點、但移到低點下方會超過 −10%：沒辦法移，風險提醒要說
  let stopNearLow = null
  const atrStop = atr !== null ? round(price - atr * STOP_ATR_MULTIPLE) : null
  if (atrStop !== null && atrStop > 0) {
    const floor = round(price * (1 - MAX_STOP_PCT / 100))
    if (atrStop >= floor) {
      stopLoss = { price: atrStop, label: `一天平均波動的 ${STOP_ATR_MULTIPLE} 倍（約 −${round(distancePct(atrStop), 1)}%），收盤跌破才算` }
    } else {
      // 波動極大（例如重挫後一天動 6%）：2 倍會超過 −10%，設在上限，風險提醒部位要放小
      stopLoss = { price: floor, label: `最遠設到 −${MAX_STOP_PCT}%（波動很大，${STOP_ATR_MULTIPLE} 倍的一天平均波動會更遠），收盤跌破才算` }
      noisyStop = true
    }
    // 出場點剛好在近期低點上面一點點：移到低點下方（規則版本 5）。
    // 低點由高到低一個一個看：移到 20 日低點下方之後，可能又貼在更低的 60 日低點上面，要再往下移一次
    // （台灣大：20 日低點 120.5、60 日低點 118，原本只移到 120.14，離 118 不到一天的波動，2026-12-19 擴大到 92 檔抽查時抓到）
    const base = stopLoss.price
    const lows = recentLows(price, indicators).sort((a, b) => b.price - a.price)
    let current = base
    for (const low of lows) {
      const near = low.price >= current - atr * STOP_LOW_BELOW_ATR && low.price <= current + atr * STOP_LOW_ABOVE_ATR
      if (!near) continue
      const moved = round(low.price - atr * STOP_LOW_BUFFER_ATR)
      if (moved < floor) {
        stopNearLow = low
        break
      }
      if (moved < current) {
        current = moved
        stopLoss = {
          price: moved,
          label: `放在${low.label} ${fmt(low.price)} 下方一點（約 −${round(distancePct(moved), 1)}%），低點真的跌破才出場，不會在測試低點時先被洗掉；收盤跌破才算`,
          anchor: { price: low.price, label: low.label },
        }
        noisyStop = false
      }
    }
  } else {
    stopLoss = { price: round(price * (1 - FALLBACK_STOP_PCT / 100)), label: `歷史資料不足，用 −${FALLBACK_STOP_PCT}% 當停損` }
  }

  // 目標：上方離現價至少 1 倍 ATR 的前兩個壓力；沒有（創新高、或壓力都貼著現價）時用 3 倍 ATR 估。
  // 偏空的反彈減碼點只要 0.5 倍 ATR：反彈到第一個像樣的壓力就減，不必等到更遠（0050：年線 93.12 不跳過、直接跳到 96.4 的缺口）
  const minAtr = stance === 'bearish' ? MIN_REFERENCE_ATR : MIN_TARGET_ATR
  const farEnough = (level) => atr === null || level.price - price >= atr * minAtr
  let targets = resistances.filter(farEnough).slice(0, 2).map((level) => ({ price: level.price, label: level.label }))
  if (targets.length === 0) {
    if (atr !== null) {
      targets = [{ price: round(price + atr * FALLBACK_TARGET_ATR), label: `上方沒有明顯的壓力，以一天平均波動的 ${FALLBACK_TARGET_ATR} 倍估算` }]
    } else if (indicators?.high20 && indicators?.low20) {
      targets = [{ price: round(price + (indicators.high20 - indicators.low20) / 2), label: '上方沒有壓力，以近 20 日波動的一半估算' }]
    }
  }

  const reward = targets[0] ? targets[0].price - price : null
  const risk = price - stopLoss.price
  const riskReward = reward !== null && risk > 0 ? round(reward / risk, 2) : null

  // 文字用的參考價位。支撐：離現價至少 0.5 倍 ATR、而且在出場點之上（「拉回到這裡加碼」不能比出場點還低），
  // 優先用不是「容易跌破」的；沒有就不提。壓力：和目標價同一個（離現價至少 1 倍 ATR），沒有才用最近的
  const usable = (level) => level.price > stopLoss.price && (atr === null || price - level.price >= atr * MIN_REFERENCE_ATR)
  const referenceSupport = supports.find((level) => usable(level) && level.strength !== 'weak') ?? supports.find(usable) ?? null
  const referenceResistance = resistances.find(farEnough) ?? resistances[0] ?? null

  const pctOf = (level) => round(((level - price) / price) * 100, 1)
  return {
    stopLoss: { ...stopLoss, pct: pctOf(stopLoss.price) },
    targets: targets.map((target) => ({ ...target, pct: pctOf(target.price) })),
    riskReward,
    nearestSupport: referenceSupport,
    nearestResistance: referenceResistance,
    // 出場點被上限卡住（波動極大），風險提醒要說
    noisyStop,
    stopNearLow,
    atrPct: atr !== null ? round((atr / price) * 100, 1) : null,
  }
}

// ---- 主程式 ----

// 大盤在季線（MA60）之上還是之下。context：{ label, series }（computeSeries 的結果），個股才有
function marketRegime(context) {
  const series = context?.series
  if (!series) return null
  const last = series.closes.length - 1
  const close = series.closes[last]
  const ma60 = series.ma60?.[last]
  if (close === null || close === undefined || ma60 === null || ma60 === undefined) return null
  return { label: context.label, direction: close >= ma60 ? 1 : -1 }
}

// 籌碼：淨買賣超佔同期成交量至少這麼多 %，或連續這麼多天同方向，才算數（規則版本 3）
const CHIP_MIN_VOLUME_PCT = 1
const CHIP_MIN_STREAK = 3

// item：marketService 的單一標的快照（需要 quote、analysis、indicators、research）；context：大盤（可省略）
function buildAdvice(item, { context = null } = {}) {
  if (!item?.analysis || !item.indicators) {
    return null
  }
  const price = item.quote.price
  const evidence = [
    ...longTrendEvidence(price, item.indicators),
    ...trendEvidence(item.analysis.signals),
    ...backtestEvidence(item.research?.backtest),
    ...strategyEvidence(item.research?.strategies),
    ...chipsEvidence(item.chips),
    ...predictionEvidence(item.research?.prediction),
  ]

  // 大盤方向只列出不計分。規則版本 2、3 會在大盤和結論相反時把信心降一級；歷史重算裡大盤在季線之上或之下，
  // 個股之後 10 天上漲的比例是 55.0% 對 57.2%，沒有差別，版本 4 拿掉降級
  const regime = marketRegime(context)
  if (regime) {
    evidence.push({
      group: '大盤',
      label: `${regime.label}${regime.direction > 0 ? '站上' : '跌破'}季線`,
      detail: NOT_SCORED,
      direction: regime.direction,
      weight: 0,
    })
  }

  const counted = evidence.filter((e) => e.weight > 0)
  const score = counted.reduce((sum, e) => sum + e.direction * e.weight, 0)
  const totalWeight = counted.reduce((sum, e) => sum + e.weight, 0)
  // 一致度：有方向的證據裡，同一邊的比例
  const agreement = totalWeight > 0 ? Math.abs(score) / totalWeight : 0

  const stance = score >= 2 ? 'bullish' : score <= -2 ? 'bearish' : 'neutral'
  // 信心高：依據夠一致，而且不只有趨勢類（長期趨勢、均線）同方向，籌碼或回測訊號也有一項站同一邊。
  // 只有趨勢類時最多到中：趨勢幾項本來就常常同方向，一致不代表比較有把握
  const direction = stance === 'bullish' ? 1 : -1
  const otherSupport = counted.some((e) => e.direction === direction && e.group !== '長期趨勢' && e.group !== '技術面')
  const confidence =
    stance === 'neutral' ? 'low' : agreement >= 0.6 ? (otherSupport ? 'high' : 'medium') : agreement >= 0.35 ? 'medium' : 'low'

  const levels = pickLevels(price, item.analysis, item.indicators, stance)
  const { stopLoss, targets, nearestSupport, nearestResistance } = levels
  // 風險報酬比是「現在買進」的算法，偏空時不建議買進，算出來只會誤導
  const riskReward = stance === 'bearish' ? null : levels.riskReward
  const t1 = targets[0]
  const supportText = nearestSupport ? `${fmt(nearestSupport.price)}（${nearestSupport.label}）` : null
  const resistanceText = nearestResistance ? `${fmt(nearestResistance.price)}（${nearestResistance.label}）` : null

  let forNew
  let forHolders
  if (stance === 'bullish') {
    if (riskReward !== null && riskReward < 1 && t1) {
      // 方向偏多但上方空間比下方風險小（陽明 2026-12-19：偏多信心高、風險報酬比 0.61）：不叫人現在買，等拉回或突破
      const up = round(((t1.price - price) / price) * 100, 1)
      const down = round(((price - stopLoss.price) / price) * 100, 1)
      forNew = supportText
        ? `方向偏多，但離第一目標 ${fmt(t1.price)} 只有 ${up}%，比離出場點的 ${down}% 還近，現在追進不划算。等拉回 ${supportText}附近再分批買；收盤跌破 ${fmt(stopLoss.price)} 停損。`
        : `方向偏多，但離第一目標 ${fmt(t1.price)} 只有 ${up}%，比離出場點的 ${down}% 還近，現在追進不划算。等帶量突破 ${fmt(t1.price)} 再小量進場；收盤跌破 ${fmt(stopLoss.price)} 停損。`
    } else {
      forNew = supportText
        ? `可以分批布局，第一筆不追高，等拉回 ${supportText}附近再加；收盤跌破 ${fmt(stopLoss.price)} 停損。`
        : `可以小量試單，收盤跌破 ${fmt(stopLoss.price)} 停損。`
    }
    forHolders = t1
      ? `續抱，到 ${fmt(t1.price)}（${t1.label}）附近先賣一部分鎖住獲利；收盤跌破 ${fmt(stopLoss.price)} 出場。`
      : `續抱，收盤跌破 ${fmt(stopLoss.price)} 出場。`
  } else if (stance === 'bearish') {
    // 還沒進場的條件看年線（長期趨勢的分界，也是依據的第一項）；已在年線之上（例如離高點太遠、均線空頭）才用上方壓力
    const yearLine = item.indicators.ma240 ?? null
    if (yearLine !== null && price < yearLine) {
      forNew = `先不要進場。等收盤重新站回年線 ${fmt(yearLine)} 之上再評估，在那之前的上漲先當成反彈。`
    } else {
      forNew = resistanceText
        ? `先不要進場。等重新站回 ${resistanceText}之上、長期趨勢轉強再評估。`
        : '先不要進場，等長期趨勢轉強再評估。'
    }
    // 和建議部位同一套步驟：先減到建議的部位，反彈再賣，跌破出場點剩下的也出
    forHolders = resistanceText
      ? `先照建議部位減碼；反彈到 ${resistanceText}附近是比較好的賣點；收盤跌破 ${fmt(stopLoss.price)} 剩下的也出場，不要攤平。`
      : `先照建議部位減碼；收盤跌破 ${fmt(stopLoss.price)} 剩下的也出場，不要攤平。`
  } else {
    forNew =
      supportText && resistanceText
        ? `方向不明，先觀望。要操作就做區間：靠近 ${supportText}小量買、接近 ${resistanceText}賣；帶量突破 ${fmt(nearestResistance.price)} 才追。`
        : '方向不明，先觀望，等訊號一致再進場。'
    forHolders = `部位不要再加。收盤跌破 ${fmt(stopLoss.price)} 減碼或出場${resistanceText ? `，站上 ${resistanceText}再考慮加碼` : ''}。`
  }

  const POSITION_SIZES = {
    bullish: { high: '正常部位，分 2～3 次進場', medium: '半個部位', low: '小部位試單' },
    bearish: { high: '空手為主；持有者降到三成以下', medium: '持有者降到一半', low: '持有者先減碼一部分' },
    neutral: { high: '小部位或空手', medium: '小部位或空手', low: '小部位或空手' },
  }
  const positionSize = POSITION_SIZES[stance][confidence]

  const risks = []
  const rsi = item.analysis.signals.find((s) => s.key === 'rsi')
  if (rsi?.value === '過熱') risks.push('RSI 過熱，短線容易拉回，不要追高。')
  if (rsi?.value === '超賣') risks.push('RSI 超賣，短線可能反彈，空方不要追殺。')
  if (riskReward !== null && riskReward < 1) {
    risks.push(`到第一目標的空間小於停損的距離（風險報酬比 ${riskReward}），現在進場不划算。`)
  }
  if (item.indicators.ma240 === null || item.indicators.ma240 === undefined) {
    risks.push('歷史資料不到一年，沒有年線與一年高點可以看，判斷的依據比較少。')
  }
  if (evidence.some((e) => e.group === '歷史回測' && e.weight === 0 && e.detail?.includes('樣本太少'))) {
    risks.push('部分訊號過去出現次數太少，沒有列入判斷。')
  }
  if (item.valuation?.summary?.expensive) {
    const basis = valuationBasis(item.valuation)
    risks.push(`估值偏貴：本益比 ${item.valuation.pe} 倍，高於 ${basis.pePercentile}% 的${basis.scope}公司，追高的風險大。`)
  }
  if (item.valuation && item.valuation.pe === null) risks.push('沒有本益比（近四季虧損或資料缺），基本面要另外確認。')
  if (evidence.some((e) => e.group === '歷史回測' && e.detail?.includes('前後方向相反'))) {
    risks.push('部分訊號前後期表現方向相反，可能只是剛好適合過去，沒有列入判斷。')
  }
  if (levels.stopNearLow) {
    const low = levels.stopNearLow
    risks.push(`出場點 ${fmt(stopLoss.price)} 只比${low.label} ${fmt(low.price)} 高不到一天的波動，跌去測試低點時容易先碰到；移到低點下方又會超過 −${MAX_STOP_PCT}%，部位要放小。`)
  }
  if (levels.noisyStop) {
    risks.push(`波動很大（一天約 ${levels.atrPct}%），出場點設在最遠的 −${MAX_STOP_PCT}%，還在兩天的震盪範圍內，容易被洗出場；部位要放小。`)
  }
  if (item.session === 'intraday') risks.push('目前是盤中資料，收盤前訊號可能改變。')

  // 部位大小：出場點離現價越遠，同樣願意賠的錢能買的就越少（偏空不建議買進，不算）
  const stopPct = round(((price - stopLoss.price) / price) * 100, 1)
  const sizing =
    stance === 'bearish' || !(stopPct > 0)
      ? null
      : (() => {
          const maxPositionPct = Math.min(100, Math.round((RISK_PER_TRADE_PCT / stopPct) * 100))
          return {
            riskPct: RISK_PER_TRADE_PCT,
            stopPct,
            maxPositionPct,
            text: `出場點離現價約 ${stopPct}%。如果每次最多願意賠總資金的 ${RISK_PER_TRADE_PCT}%，這檔最多放總資金的 ${maxPositionPct}%（${RISK_PER_TRADE_PCT}% ÷ ${stopPct}%）；照建議部位再打折。`,
          }
        })()

  const STANCE_LABELS = { bullish: '偏多', bearish: '偏空', neutral: '觀望' }
  const CONFIDENCE_LABELS = { high: '高', medium: '中', low: '低' }
  const bull = counted.filter((e) => e.direction > 0).length
  const bear = counted.filter((e) => e.direction < 0).length

  return {
    ruleVersion: RULE_VERSION,
    stance,
    stanceLabel: STANCE_LABELS[stance],
    confidence,
    confidenceLabel: CONFIDENCE_LABELS[confidence],
    score: round(score, 1),
    summary: `${counted.length} 項列入判斷的依據中，${bull} 項偏多、${bear} 項偏空，綜合判斷${STANCE_LABELS[stance]}（信心${CONFIDENCE_LABELS[confidence]}）。`,
    horizon: '5～20 個交易日',
    evidence: evidence.map(({ group, label, detail, direction, weight }) => ({
      group,
      label,
      detail: detail || null,
      direction,
      counted: weight > 0,
    })),
    // 偏空時，上方價位是「反彈減碼點」、停損是「持有者出場點」，不是做多的目標與停損
    levels: {
      stopLoss,
      stopLossLabel: stance === 'bearish' ? '持有者出場點' : '停損',
      targets,
      targetsLabel: stance === 'bearish' ? '反彈減碼點' : '目標價',
      riskReward,
      // 出場點離現價的 %（正數）
      stopPct,
    },
    sizing,
    forNew,
    forHolders,
    positionSize,
    risks,
  }
}

// 短中期和長期結論相反時的說明（marketService 在算完長期建議後呼叫）；方向相同或其中一份是觀望時不說
function horizonNote(advice, longTerm) {
  if (!advice || !longTerm) return null
  const yearText = `年線 ${fmt(longTerm.keyLevel.price)}`
  if (advice.stance === 'bearish' && longTerm.stance === 'bullish') {
    return `短中期偏空、長期仍適合持有，兩份看的時間不同：做短線的照短中期的出場點；存股、長期持有的人以${yearText}為準，沒有跌破不必因為短線轉弱全部賣掉。`
  }
  if (advice.stance === 'bullish' && longTerm.stance === 'bearish') {
    return `短中期偏多、長期不適合持有：這波比較像反彈，做短線的照短中期的出場點執行，不要因為短線轉強就當成長期持股；長期要等站穩${yearText}之上。`
  }
  return null
}

// 接下來 EVENT_DAYS 天內要注意的事（個股分析彈窗才有，buildTargetSnapshot 呼叫）。
// events：corporateEvents.eventsFor 的結果（台股個股）；today：台北日期 YYYY-MM-DD；revenueDeadline：nextRevenueDeadline 的結果
const EVENT_DAYS = 30
function upcomingEvents({ events = null, today, revenueDeadline = null }) {
  const list = []
  const daysUntil = (date) => Math.round((Date.parse(date) - Date.parse(today)) / 86400000)
  const ex = events?.exDividend
  if (ex?.date) {
    const days = daysUntil(ex.date)
    if (days >= 0 && days <= EVENT_DAYS) {
      const cash = ex.cashDividend ? `，每股現金 ${fmt(ex.cashDividend)} 元` : ''
      list.push({
        date: ex.date,
        kind: 'exDividend',
        text: `${ex.date} 除${ex.type}${cash}（${days === 0 ? '今天' : `${days} 天後`}）。除權息當天股價會扣掉股利，看起來像下跌但不是賠錢；出場點與減碼點是用除權息前的價格算的，當天要跟著往下調。`,
      })
    }
  }
  // 有月營收資料的才是會公布營收的公司（ETF 沒有）
  if (revenueDeadline?.deadline && events?.revenue) {
    const days = daysUntil(revenueDeadline.deadline)
    if (days >= 0 && days <= EVENT_DAYS) {
      const [, m] = revenueDeadline.forMonth.split('-')
      list.push({
        date: revenueDeadline.deadline,
        kind: 'revenue',
        text: `${revenueDeadline.deadline} 前公布 ${Number(m)} 月營收，公布前後股價可能波動比較大。`,
      })
    }
  }
  return list.sort((a, b) => a.date.localeCompare(b.date))
}

module.exports = { buildAdvice, horizonNote, upcomingEvents, RULE_VERSION, STOP_ATR_MULTIPLE }
