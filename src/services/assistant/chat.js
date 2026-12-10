// v32 小助手的一則回答（計畫書 2-3、2-4、2-10）：在 streamChat 上加工具呼叫的來回。
// 模型預設 DeepSeek V4.1 Flash 1017、備援 Haiku 5.5，服務商只用不保存資料的、依價格排序（config.js）。
//   AI 要求工具 → 後端執行 → 帶著結果再問，直到 AI 給出文字回答（每則最多 4 次工具）。
//   上網查（D5）：只有使用者按了「上網查」那一則帶 openrouter:web_search（1 次搜尋、3 筆結果），不帶網站工具。
// 計費、退還、中斷的規則在呼叫端用 aiStream.streamAiResponse 處理；這裡只負責和 OpenRouter 來回。
// 測試注入假的 stream，絕不真的呼叫 OpenRouter。
const { ASSISTANT_MODEL, ASSISTANT_FALLBACK_MODEL, ASSISTANT_PROVIDER, LIMITS } = require('./config')
const { TOOL_DEFINITIONS, STRICT_TOOL_DEFINITIONS, STATUS_LABELS, TOOL_NAMES } = require('./tools')
const { SEARCH_MARKER } = require('./prompt')

// 上網搜尋的伺服器工具（OpenRouter 2026-12 文件；engine 固定用 Exa，每次 US$0.007、費用可預期）。
// 注意：文件的範例都在 /responses，chat/completions 是否支援要在階段 8 實測時確認（計畫書 2-4）
const WEB_SEARCH_TOOL = { type: 'openrouter:web_search', parameters: { engine: 'exa', max_results: LIMITS.searchResults, max_uses: 1 } }

// strict 工具被拒絕過的模型（記在記憶體，之後直接用一般版，不再多送一次被拒的請求）。
// 1 小時後失效再試一次（N5：偶發的 4xx 不要讓之後一直用一般版，直到程序重啟）
const STRICT_RETRY_MS = 60 * 60 * 1000
const strictRejected = new Map()
function strictRejectedNow(model, now = Date.now()) {
  const until = strictRejected.get(model)
  if (until === undefined) return false
  if (until > now) return true
  strictRejected.delete(model)
  return false
}
// 開始產生前就被拒（HTTP 400／404／422，例如 404「No endpoints found that can handle the requested parameters」），
// 而且錯誤訊息講的是 strict／schema／工具／參數：當成「不支援 strict」。429、5xx 等其他錯不重送
const isStrictRejection = (error) =>
  /OpenRouter (400|404|422)/.test(error?.message || '') && /strict|schema|additionalProperties|tool|function|parameter/i.test(error.message)

// OpenRouter 回報的用量逐輪相加（工具來回每一輪都計費）
function mergeUsage(total, usage) {
  if (!usage || typeof usage !== 'object') return total
  const add = (a, b) => (Number.isFinite(b) ? (Number.isFinite(a) ? a : 0) + b : a)
  return {
    prompt_tokens: add(total?.prompt_tokens, usage.prompt_tokens),
    completion_tokens: add(total?.completion_tokens, usage.completion_tokens),
    cost: add(total?.cost, usage.cost),
    prompt_tokens_details: { cached_tokens: add(total?.prompt_tokens_details?.cached_tokens, usage.prompt_tokens_details?.cached_tokens) },
    completion_tokens_details: { reasoning_tokens: add(total?.completion_tokens_details?.reasoning_tokens, usage.completion_tokens_details?.reasoning_tokens) },
  }
}

// 搜尋引用：只收 http(s)、去重、最多 5 筆，不讓 AI 自己編網址（2-4）
function toCitations(annotations) {
  const seen = new Set()
  const items = []
  for (const note of annotations || []) {
    const cite = note?.url_citation || note
    if (note?.type && note.type !== 'url_citation') continue
    const url = typeof cite?.url === 'string' ? cite.url.trim() : ''
    if (!/^https?:\/\//i.test(url) || url.length > 500 || seen.has(url)) continue
    seen.add(url)
    const title = typeof cite.title === 'string' && cite.title.trim() ? cite.title.trim().slice(0, 200) : url
    items.push({ title, url })
    if (items.length >= 5) break
  }
  return items
}

// 「〔上網查〕」標記：串流途中先扣住可能是標記開頭的尾巴，確定不是才送出；標記本身拿掉。
// 回答一開頭就是標記（2026-12-10 自動上網查）：之後的字一律不送出，leading 為 true，路由接著上網查
function createMarkerFilter(emit, marker = SEARCH_MARKER) {
  let held = ''
  let found = false
  // 開頭還沒確定是不是標記；確定是標記時 leading = true
  let start = true
  let leading = false
  function push(text) {
    if (leading) return
    held += text
    if (start) {
      const head = held.trimStart()
      if (head.startsWith(marker)) {
        leading = true
        found = true
        held = ''
        return
      }
      // 還可能是標記的開頭（或只有空白）：先扣住
      if (marker.startsWith(head)) return
      start = false
    }
    if (held.includes(marker)) {
      found = true
      held = held.split(marker).join('')
    }
    let keep = 0
    for (let size = Math.min(marker.length - 1, held.length); size > 0; size--) {
      if (marker.startsWith(held.slice(-size))) {
        keep = size
        break
      }
    }
    const out = held.slice(0, held.length - keep)
    held = held.slice(held.length - keep)
    if (out) emit(out)
  }
  function flush() {
    if (held && !leading) emit(held)
    held = ''
    return found
  }
  return {
    push,
    flush,
    get leading() {
      return leading
    },
  }
}

/**
 * 跑一則回答。
 * messages：系統訊息＋歷史＋這次的問題（OpenRouter 格式）
 * executeTool(name, args) → 文字；onStatus(label)；onDelta(text)
 * 回傳 { model, usage（各輪加總）, citations, toolsUsed, suggestSearch, needsSearch, truncated }
 */
async function runAssistantTurn({
  stream,
  messages,
  executeTool,
  onDelta,
  onStatus = () => {},
  // 每一輪結束時回報累計用量（S3：中途停止時，已跑完的工具來回費用也要記進月預算）
  onUsage = () => {},
  signal,
  search = false,
  model = ASSISTANT_MODEL,
  fallback = ASSISTANT_FALLBACK_MODEL,
  provider = ASSISTANT_PROVIDER,
  strict = true,
}) {
  const conversation = [...messages]
  let wrote = false
  const filter = createMarkerFilter((text) => {
    if (text.trim()) wrote = true
    onDelta(text)
  })
  const toolsUsed = new Set()
  const annotations = []
  let usage = null
  let resultModel = model
  let calls = 0
  let useStrict = strict && !strictRejectedNow(model)
  let truncated = false
  if (search) onStatus('上網搜尋中')

  // 最多 4 次工具，再加最後一輪回答；保險起見輪數也設上限
  for (let round = 0; round <= LIMITS.toolCalls + 1; round++) {
    const exhausted = calls >= LIMITS.toolCalls || round === LIMITS.toolCalls + 1
    let roundText = ''
    const request = () =>
      stream({
        messages: conversation,
        model,
        fallback,
        provider,
        effort: LIMITS.effort,
        maxTokens: LIMITS.maxTokens,
        includeUsage: true,
        allowTruncated: true,
        tools: search ? [WEB_SEARCH_TOOL] : useStrict ? STRICT_TOOL_DEFINITIONS : TOOL_DEFINITIONS,
        // 工具次數用完：還是要帶 tools（OpenRouter 要求每輪都帶），但不准再呼叫
        toolChoice: !search && exhausted ? 'none' : undefined,
        maxToolCalls: search ? 1 : undefined,
        signal,
        onStart: () => {},
        onDelta: (text) => {
          roundText += text
          filter.push(text)
        },
      })
    let result
    try {
      result = await request()
    } catch (error) {
      // 不支援 strict：改用一般版重送這一輪（被拒的請求還沒開始產生，不計費）
      if (!useStrict || search || roundText || !isStrictRejection(error)) {
        // 前幾輪已經花掉的費用帶出去，讓呼叫端記進月預算（出錯會退還次數，但錢已經花了）
        error.usage = mergeUsage(usage, error.usage)
        throw error
      }
      console.warn(`小助手：${model} 不接受 strict 工具，改用一般版`)
      strictRejected.set(model, Date.now() + STRICT_RETRY_MS)
      useStrict = false
      result = await request()
    }
    usage = mergeUsage(usage, result?.usage)
    resultModel = result?.model || resultModel
    onUsage(usage, resultModel)
    annotations.push(...(result?.annotations || []))
    // 超過 max_tokens 被截斷：已經寫出來的就是回答（工具呼叫可能只拼了一半，不執行）
    if (result?.finishReason === 'length') {
      truncated = true
      break
    }
    const toolCalls = search ? [] : result?.toolCalls || []
    if (!toolCalls.length || exhausted) break

    conversation.push({
      role: 'assistant',
      content: roundText || null,
      tool_calls: toolCalls.map((call) => ({ id: call.id, type: 'function', function: { name: call.name, arguments: call.arguments || '{}' } })),
    })
    for (const call of toolCalls) {
      let content
      if (calls >= LIMITS.toolCalls) {
        content = '這一則的查詢次數已用完，請用已經查到的資料回答。'
      } else {
        calls += 1
        // 只記網站真的有的工具名稱（存進訊息的 tools，也決定能不能進共用快取）
        if (TOOL_NAMES.includes(call.name)) toolsUsed.add(call.name)
        onStatus(STATUS_LABELS[call.name] || '查資料中')
        content = await executeTool(call.name, call.arguments)
      }
      conversation.push({ role: 'tool', tool_call_id: call.id, content })
    }
  }
  const found = filter.flush()
  // 一開頭就寫標記＝要上網查才答得了（路由決定要不要自動查）；寫在最後的照舊當成建議
  const needsSearch = !search && filter.leading
  const suggestSearch = found && !search && !filter.leading
  // 工具用完還一直要工具、或沒有要求上網卻一個字都沒寫：當成出錯（退還次數），不要存一則空白回答。
  // 一開頭就寫標記（needsSearch）不算：路由接著上網查，或補一句說明
  if (!wrote && !needsSearch) {
    const error = new Error('AI 沒有產生回答內容')
    error.usage = usage
    throw error
  }
  return { model: resultModel, usage, citations: toCitations(annotations), toolsUsed: [...toolsUsed], suggestSearch, needsSearch, truncated }
}

/** 摘要（D4）：不串流給使用者，收完整段文字。回傳 { text, model, usage } */
async function summarize({ stream, messages, signal, model = ASSISTANT_MODEL, fallback = ASSISTANT_FALLBACK_MODEL, provider = ASSISTANT_PROVIDER }) {
  let text = ''
  const result = await stream({
    messages,
    model,
    fallback,
    provider,
    effort: LIMITS.summaryEffort,
    maxTokens: LIMITS.summaryMaxTokens,
    includeUsage: true,
    // 推理也算在 800 裡：超過上限時已經寫出的就當摘要（不然每則都重試、每次都失敗）
    allowTruncated: true,
    signal,
    onStart: () => {},
    onDelta: (delta) => {
      text += delta
    },
  })
  return { text: text.trim().slice(0, LIMITS.summaryChars), model: result?.model || model, usage: result?.usage || null }
}

module.exports = { runAssistantTurn, summarize, createMarkerFilter, toCitations, mergeUsage, isStrictRejection, WEB_SEARCH_TOOL, STRICT_RETRY_MS, strictRejectedNow, _strictRejected: strictRejected }
