// v32 小助手的次數與費用（計畫書 2-1、D2、D10）：
//   - 每日次數：每人每天 30 則、上網查 5 次（台灣時間 0 點重算）；admin 不限次數
//   - 月預算：全站 US$5、每人 US$1（環境變數可調），用 MarketAiUsage 的 cost 加總當月（台灣時間）的小助手用量；
//     到了就暫停到下個月 1 日 0:00。admin 只受全站預算限制（全站預算是保險，誰都擋）
//   - 同一個人所有聊天室共用一把鎖，一次只產生一則（先上鎖再檢查次數，見 aiStream.js）
// 固定答案、共用快取命中的不記用量、不扣次數（D11）。
// 費用是每一輪 AI 跑完後依 OpenRouter 回報寫回的。使用者中途停止時，沒跑完的那一輪 OpenRouter 不回報，
// 改用 config.priceOf 的單價估一個保守的值記進去（2026-12-10 審查：追問與本人紀錄用 Haiku、effort medium，一輪最多約 US$0.003）。
const mongoose = require('mongoose')
const { createAiUsage, createUserLock } = require('../aiStream')
const { startOfTaipeiDay, taipeiDate } = require('../clock')
const { LIMITS, readBudgets } = require('./config')
const { ASSISTANT_KINDS } = require('../../models/MarketAiUsage')

// 月預算加總的種類：回答、上網查、摘要、出錯退還的回答已花的費用
const BUDGET_KINDS = ASSISTANT_KINDS
// 全站的月費用加總快取 1 分鐘：每則都跑一次全站加總太浪費；超過一點點沒關係（保險，不是帳單）
const SITE_COST_CACHE_MS = 60_000

// 使用者看得到的訊息（2026-12-09 使用者決定：次數用完時輸入框照常可用，問名詞仍回固定答案；
// 恢復時間統一寫「台灣時間明天 0:00」「下個月 1 日 0:00」，和前端一致）
const NOUN_HINT = '在那之前直接問名詞（例如「元素尊貴」）仍然會回網站寫好的說明。'
const MESSAGES = {
  daily: (limit) => `今天的 ${limit} 則已經用完，台灣時間明天 0:00 恢復。${NOUN_HINT}`,
  search: (limit) => `今天的上網查（每天 ${limit} 次）已經用完，台灣時間明天 0:00 恢復；一般的問題還是可以問。`,
  site: `這個月網站的 AI 小助手費用已到上限，下個月 1 日 0:00 恢復。${NOUN_HINT}`,
  user: `你這個月的 AI 小助手用量已到上限，下個月 1 日 0:00 恢復。${NOUN_HINT}`,
}

// 台灣時間這個月 1 日 0 點、下個月 1 日 0 點
function taipeiMonthRange(nowMs) {
  const { year, month } = taipeiDate(new Date(nowMs))
  const pad = (n) => String(n).padStart(2, '0')
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 }
  return {
    start: new Date(`${year}-${pad(month)}-01T00:00:00+08:00`),
    end: new Date(`${next.year}-${pad(next.month)}-01T00:00:00+08:00`),
  }
}

function createAssistantQuota({ Usage, now = () => Date.now(), budgets = readBudgets() } = {}) {
  const usage = createAiUsage({ Usage, now })
  const lock = createUserLock()
  let siteCost = { at: 0, monthStart: 0, value: 0 }

  async function sumCost(match) {
    if (!Usage?.aggregate) return 0
    const rows = await Usage.aggregate([{ $match: match }, { $group: { _id: null, cost: { $sum: { $ifNull: ['$cost', 0] } } } }])
    return rows?.[0]?.cost || 0
  }

  async function monthCost(userId) {
    const { start } = taipeiMonthRange(now())
    const kinds = { $in: BUDGET_KINDS }
    const site =
      siteCost.monthStart === start.getTime() && now() - siteCost.at < SITE_COST_CACHE_MS
        ? siteCost.value
        : await sumCost({ kind: kinds, createdAt: { $gte: start } }).then((value) => {
            siteCost = { at: now(), monthStart: start.getTime(), value }
            return value
          })
    // aggregate 不會自動把字串轉成 ObjectId，要自己轉（不然永遠是 0）
    const user = userId ? await sumCost({ user: new mongoose.Types.ObjectId(String(userId)), kind: kinds, createdAt: { $gte: start } }) : 0
    return { site, user }
  }

  // 月預算是否已到：回 null 或 { scope, message, until }
  async function pausedFor(auth) {
    if (!Usage) return null
    const { end } = taipeiMonthRange(now())
    const cost = await monthCost(auth.userId)
    if (cost.site >= budgets.site) return { scope: 'site', message: MESSAGES.site, until: end.toISOString() }
    if (auth.role !== 'admin' && cost.user >= budgets.user) return { scope: 'user', message: MESSAGES.user, until: end.toISOString() }
    return null
  }

  // GET /usage 與 done 事件附的用量
  async function usageFor(auth) {
    const admin = auth.role === 'admin'
    const tomorrow = new Date(startOfTaipeiDay(now()).getTime() + 86_400_000)
    const since = startOfTaipeiDay(now())
    const count = (kind) => (Usage ? Usage.countDocuments({ user: auth.userId, kind, createdAt: { $gte: since } }) : 0)
    const [used, searched, paused] = await Promise.all([admin ? 0 : count('assistant'), count('assistantSearch'), pausedFor(auth)])
    return {
      limit: admin ? null : LIMITS.dailyMessages,
      remaining: admin ? null : Math.max(0, LIMITS.dailyMessages - used),
      searchLimit: LIMITS.dailySearches,
      searchRemaining: admin ? LIMITS.dailySearches : Math.max(0, LIMITS.dailySearches - searched),
      resetAt: tomorrow.toISOString(),
      paused,
    }
  }

  /**
   * 送出前的檢查（要在上鎖之後呼叫）。回傳 { allowed: true, usage } 或 { allowed: false, status, code, message, usage }
   */
  async function check(auth, { search = false } = {}) {
    const current = await usageFor(auth)
    if (current.paused) return { allowed: false, status: 503, code: 'BUDGET_PAUSED', message: current.paused.message, usage: current }
    if (current.remaining !== null && current.remaining <= 0) return { allowed: false, status: 429, code: 'DAILY_LIMIT', message: MESSAGES.daily(LIMITS.dailyMessages), usage: current }
    if (search && auth.role !== 'admin' && current.searchRemaining <= 0) {
      return { allowed: false, status: 429, code: 'SEARCH_LIMIT', message: MESSAGES.search(LIMITS.dailySearches), usage: current }
    }
    return { allowed: true, usage: current }
  }

  return {
    check,
    usageFor,
    pausedFor,
    monthCost,
    record: usage.record,
    refund: usage.refund,
    report: usage.report,
    // 同一人所有聊天室共用一把鎖；新請求取代舊的（同其他 AI，見 aiStream.js 的 takeOver）
    takeOver: (userId, controller) => lock.takeOver(`assistant:${userId}`, controller),
    release: (userId) => lock.release(`assistant:${userId}`),
  }
}

module.exports = { createAssistantQuota, taipeiMonthRange, BUDGET_KINDS, MESSAGES }
