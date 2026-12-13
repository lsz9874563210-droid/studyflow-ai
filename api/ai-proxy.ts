/**
 * Vercel 服务端 AI 安全代理（公共免费体验通道）。
 *
 * 安全红线：
 *  - 仅在服务端读取 process.env.DEEPSEEK_API_KEY / QWEN_API_KEY / DEMO_PASSCODE；
 *  - 任何情况下都不向前端返回密钥明文或片段；
 *  - 前端只能通过本接口间接使用公共额度，无法拿到 Key 直连服务商。
 *
 * 防刷策略（单实例内存计数，冷启动后重置）：
 *  - 普通访客按 访问者 IP + 北京时间当日 计数：DeepSeek 文本 8 次/日、Qwen-VL 识图 3 次/日；
 *  - 单实例全局每日熔断：文本 150 次、识图 50 次；
 *  - 携带与环境变量 DEMO_PASSCODE 一致的通行码时放行且不计入普通访客与全局额度。
 */

interface ProviderConfig {
  endpoint: string
  envName: 'DEEPSEEK_API_KEY' | 'QWEN_API_KEY'
  label: string
  models: string[]
  defaultModel: string
  /** 单次请求 max_tokens 上限 */
  maxTokens: number
  /** 请求体大小上限（字节） */
  maxBodyBytes: number
  /** 普通访客每日限额 */
  visitorLimit: number
  /** 单实例全局每日熔断上限 */
  globalLimit: number
}

const PROVIDERS: Record<'deepseek' | 'qwen', ProviderConfig> = {
  deepseek: {
    endpoint: 'https://api.deepseek.com/v1/chat/completions',
    envName: 'DEEPSEEK_API_KEY',
    label: 'DeepSeek',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    defaultModel: 'deepseek-chat',
    // V1.2.2：排课 / 考考我 / 课堂总结长文本需更大输出，统一抬到 4096 防止 2048 处截断
    maxTokens: 4096,
    maxBodyBytes: 512 * 1024,
    visitorLimit: 8,
    globalLimit: 150,
  },
  qwen: {
    endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    envName: 'QWEN_API_KEY',
    label: 'Qwen-VL',
    models: ['qwen-vl-plus', 'qwen-vl-max'],
    defaultModel: 'qwen-vl-plus',
    maxTokens: 2048,
    maxBodyBytes: 2 * 1024 * 1024,
    visitorLimit: 3,
    globalLimit: 50,
  },
}

type ProviderKey = keyof typeof PROVIDERS

/** 普通访客每日额度（与前端展示一致） */
const VISITOR_LIMITS = { deepseek: PROVIDERS.deepseek.visitorLimit, qwen: PROVIDERS.qwen.visitorLimit }

/* ---------------- 轻量请求 / 响应类型（避免引入 @vercel/node 依赖） ---------------- */

interface ProxyHeaderMap {
  [key: string]: string | string[] | undefined
}

interface ProxyRequest {
  method?: string
  headers: ProxyHeaderMap
  query?: Record<string, string | string[] | undefined>
  body?: unknown
}

interface ProxyResponse {
  status: (code: number) => ProxyResponse
  setHeader: (name: string, value: string | number) => void
  json: (payload: unknown) => void
  send: (payload: string) => void
  end: () => void
}

/* ---------------- 计数器 ---------------- */

/** `${day}|${ip}|${provider}` → 当日已用次数 */
const visitorCounts = new Map<string, number>()
/** `${day}|${provider}` → 单实例当日已用总次数 */
const globalCounts = new Map<string, number>()
let lastDay = ''
let lastPurgeAt = 0

/** 北京时间（UTC+8）当日日期，格式 YYYY-MM-DD */
function beijingDay(date = new Date()): string {
  return new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

/** 跨天或长时间未请求时清理过期计数，避免内存无限增长 */
function purgeIfNeeded(day: string): void {
  const now = Date.now()
  if (day === lastDay && now - lastPurgeAt < 10 * 60 * 1000) return
  lastDay = day
  lastPurgeAt = now
  for (const key of visitorCounts.keys()) {
    if (!key.startsWith(`${day}|`)) visitorCounts.delete(key)
  }
  for (const key of globalCounts.keys()) {
    if (!key.startsWith(`${day}|`)) globalCounts.delete(key)
  }
}

function readCount(map: Map<string, number>, key: string): number {
  return map.get(key) ?? 0
}

function bump(map: Map<string, number>, key: string): void {
  map.set(key, readCount(map, key) + 1)
}

/** 回滚一次计数（下限保底 0），用于上游失败 / 超时 / 空回复时“失败不白扣” */
function unbump(map: Map<string, number>, key: string): void {
  map.set(key, Math.max(0, readCount(map, key) - 1))
}

/** 上游返回体是否包含有效 choices[0].message.content */
function hasValidCompletion(bodyText: string): boolean {
  try {
    const data = JSON.parse(bodyText) as {
      choices?: Array<{ message?: { content?: unknown } }>
    }
    const content = data?.choices?.[0]?.message?.content
    return typeof content === 'string' && content.trim().length > 0
  } catch {
    return false
  }
}

/* ---------------- 工具函数 ---------------- */

function setCors(res: ProxyResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader(
    'Access-Control-Expose-Headers',
    'X-AI-Remaining,X-AI-Limit,X-AI-Bypass,X-AI-Channel',
  )
  res.setHeader('Access-Control-Max-Age', '86400')
  res.setHeader('Cache-Control', 'no-store')
}

function replyJson(res: ProxyResponse, status: number, payload: unknown): void {
  res.status(status)
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.json(payload)
}

function replyError(res: ProxyResponse, status: number, message: string): void {
  replyJson(res, status, { ok: false, error: { message } })
}

function firstHeaderValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? ''
  return value ?? ''
}

/** 取访问者 IP：优先 Vercel 提供的 x-forwarded-for 首个地址 */
function readClientIp(req: ProxyRequest): string {
  const forwarded = firstHeaderValue(req.headers['x-forwarded-for'])
  const candidate = forwarded.split(',')[0]?.trim() || firstHeaderValue(req.headers['x-real-ip']).trim()
  return candidate || 'unknown'
}

function readQuery(req: ProxyRequest, key: string): string {
  const value = req.query?.[key]
  if (Array.isArray(value)) return value[0] ?? ''
  return typeof value === 'string' ? value : ''
}

function parseJsonBody(req: ProxyRequest): Record<string, unknown> | null {
  const raw = req.body
  if (raw == null) return null
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
    } catch {
      return null
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, unknown>) : null
}

function bodyBytes(req: ProxyRequest, parsed: Record<string, unknown> | null): number {
  const raw = typeof req.body === 'string' ? req.body : JSON.stringify(parsed ?? {})
  return new TextEncoder().encode(raw).length
}

function isProvider(value: string): value is ProviderKey {
  return value === 'deepseek' || value === 'qwen'
}

/** 消息体校验：只放行 system / user / assistant 三种角色，并限制条数与文本长度 */
function sanitizeMessages(input: unknown, allowImage: boolean): Array<Record<string, unknown>> | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > 24) return null
  const roles = new Set(['system', 'user', 'assistant'])
  const out: Array<Record<string, unknown>> = []
  for (const item of input) {
    if (!item || typeof item !== 'object') return null
    const message = item as Record<string, unknown>
    const role = typeof message.role === 'string' ? message.role : ''
    if (!roles.has(role)) return null
    const content = message.content
    if (typeof content === 'string') {
      if (content.length === 0 || content.length > 40000) return null
      out.push({ role, content })
      continue
    }
    if (!allowImage || !Array.isArray(content) || content.length === 0 || content.length > 4) {
      return null
    }
    const parts: Array<Record<string, unknown>> = []
    for (const part of content) {
      if (!part || typeof part !== 'object') return null
      const value = part as Record<string, unknown>
      if (value.type === 'text' && typeof value.text === 'string' && value.text.length <= 40000) {
        parts.push({ type: 'text', text: value.text })
      } else if (value.type === 'image_url' && value.image_url && typeof value.image_url === 'object') {
        const imageUrl = value.image_url as Record<string, unknown>
        const url = typeof imageUrl.url === 'string' ? imageUrl.url : ''
        if (!/^data:image\/(png|jpe?g|webp);base64,/i.test(url)) return null
        parts.push({ type: 'image_url', image_url: { url } })
      } else {
        return null
      }
    }
    out.push({ role, content: parts })
  }
  return out
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

/* ---------------- 额度计算 ---------------- */

interface QuotaState {
  remaining: number
  limit: number
}

/** 计算某访客在某通道的剩余额度（取访客额度与全局熔断额度的较小值） */
function computeQuota(day: string, provider: ProviderKey, ip: string): QuotaState {
  const config = PROVIDERS[provider]
  const visitorUsed = readCount(visitorCounts, `${day}|${ip}|${provider}`)
  const globalUsed = readCount(globalCounts, `${day}|${provider}`)
  const visitorRemaining = Math.max(0, config.visitorLimit - visitorUsed)
  const globalRemaining = Math.max(0, config.globalLimit - globalUsed)
  return {
    remaining: Math.min(visitorRemaining, globalRemaining),
    limit: config.visitorLimit,
  }
}

/**
 * 通行码校验：忽略大小写与首尾空白，避免学生在手机端小写输入或误带空格导致校验失败。
 * 始终与服务端环境变量 DEMO_PASSCODE 比对，任何情况下都不回传明文。
 */
function isPasscodeValid(passcode: string): boolean {
  const expected = (process.env.DEMO_PASSCODE ?? '').trim()
  if (!expected || !passcode) return false
  return passcode.trim().toLowerCase() === expected.toLowerCase()
}

/* ---------------- 状态查询 ---------------- */

function handleStatus(req: ProxyRequest, res: ProxyResponse): void {
  const day = beijingDay()
  purgeIfNeeded(day)
  const ip = readClientIp(req)
  const passcode = readQuery(req, 'passcode')
  const bypass = isPasscodeValid(passcode)
  // 非敏感自诊断字段：只告知是否配置与位数，绝不返回任何明文字符
  const expectedPasscode = (process.env.DEMO_PASSCODE ?? '').trim()
  const channels = {
    deepseek: Boolean((process.env.DEEPSEEK_API_KEY ?? '').trim()),
    qwen: Boolean((process.env.QWEN_API_KEY ?? '').trim()),
  }
  const quota = {
    deepseek: bypass
      ? { remaining: VISITOR_LIMITS.deepseek, limit: VISITOR_LIMITS.deepseek }
      : computeQuota(day, 'deepseek', ip),
    qwen: bypass
      ? { remaining: VISITOR_LIMITS.qwen, limit: VISITOR_LIMITS.qwen }
      : computeQuota(day, 'qwen', ip),
  }
  replyJson(res, 200, {
    ok: true,
    day,
    channels,
    quota,
    passcodeUnlocked: bypass,
    passcodeConfigured: Boolean(expectedPasscode),
    passcodeExpectedLength: expectedPasscode.length,
    note: '公共体验通道的 API Key 只保存在服务端环境变量中，不会返回给前端。',
  })
}

/* ---------------- 主处理 ---------------- */

export default async function handler(req: ProxyRequest, res: ProxyResponse): Promise<void> {
  setCors(res)

  if ((req.method ?? 'GET').toUpperCase() === 'OPTIONS') {
    res.status(204).end()
    return
  }

  const day = beijingDay()
  purgeIfNeeded(day)

  if ((req.method ?? '').toUpperCase() === 'GET') {
    if (readQuery(req, 'action') !== 'status') {
      replyError(res, 400, '不支持的查询操作，仅支持 ?action=status。')
      return
    }
    handleStatus(req, res)
    return
  }

  if ((req.method ?? '').toUpperCase() !== 'POST') {
    replyError(res, 405, '仅支持 POST 请求。')
    return
  }

  const body = parseJsonBody(req)
  if (!body) {
    replyError(res, 400, '请求体必须是合法的 JSON 对象。')
    return
  }

  const providerRaw = typeof body.provider === 'string' ? body.provider : ''
  if (!isProvider(providerRaw)) {
    replyError(res, 400, 'provider 参数不合法，只能是 deepseek 或 qwen。')
    return
  }
  const provider = providerRaw
  const config = PROVIDERS[provider]
  const apiKey = (process.env[config.envName] ?? '').trim()
  if (!apiKey) {
    replyError(
      res,
      503,
      `服务端尚未配置公共 ${config.label} 体验密钥（${config.envName}），请在 Vercel 环境变量中填写后重新部署；也可在设置页填入个人 API Key 继续使用。`,
    )
    return
  }

  const bytes = bodyBytes(req, body)
  if (bytes > config.maxBodyBytes) {
    replyError(
      res,
      413,
      `${config.label} 请求体过大（${Math.round(bytes / 1024)} KB，上限 ${Math.round(
        config.maxBodyBytes / 1024,
      )} KB）：请压缩图片后重试。`,
    )
    return
  }

  const messages = sanitizeMessages(body.messages, provider === 'qwen')
  if (!messages) {
    replyError(res, 400, 'messages 参数不合法：请提供 1～24 条合法对话消息。')
    return
  }

  const modelRaw = typeof body.model === 'string' ? body.model.trim() : ''
  const model = modelRaw || config.defaultModel
  if (!config.models.includes(model)) {
    replyError(res, 400, `模型不在允许列表内，可选：${config.models.join(' / ')}。`)
    return
  }

  const passcode = typeof body.passcode === 'string' ? body.passcode : ''
  const bypass = isPasscodeValid(passcode)
  const ip = readClientIp(req)
  const visitorKey = `${day}|${ip}|${provider}`
  const globalKey = `${day}|${provider}`

  if (!bypass) {
    const quota = computeQuota(day, provider, ip)
    if (quota.remaining <= 0) {
      res.setHeader('X-AI-Remaining', 0)
      res.setHeader('X-AI-Limit', config.visitorLimit)
      res.setHeader('X-AI-Bypass', 'false')
      res.setHeader('X-AI-Channel', provider)
      replyJson(res, 429, {
        ok: false,
        remaining: 0,
        limit: config.visitorLimit,
        error: {
          message:
            provider === 'qwen'
              ? `今日免费识图体验额度已用完（每日 ${config.visitorLimit} 次），可在设置页填入个人 Qwen-VL API Key 无限畅用。`
              : `今日免费体验额度已用完（每日 ${config.visitorLimit} 次），可在设置页填入个人 API Key 无限畅用。`,
        },
      })
      return
    }
  }

  const payload: Record<string, unknown> = {
    model,
    messages,
    temperature: clampNumber(body.temperature, 0, 2, 0.7),
    max_tokens: Math.round(clampNumber(body.max_tokens, 16, config.maxTokens, config.maxTokens)),
    stream: false,
  }
  // DeepSeek 官方 JSON Output 仅 deepseek-chat 系列支持，reasoner 需跳过
  if (
    provider === 'deepseek' &&
    body.response_format &&
    typeof body.response_format === 'object' &&
    !/reasoner/i.test(model)
  ) {
    payload.response_format = { type: 'json_object' }
  }

  // 先计数再请求：避免并发瞬间超发；上游失败 / 超时 / 空回复会立即回滚，失败不白扣额度
  if (!bypass) {
    bump(visitorCounts, visitorKey)
    bump(globalCounts, globalKey)
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 55000)
  try {
    const upstream = await fetch(config.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    const text = await upstream.text()

    if (!upstream.ok || !hasValidCompletion(text)) {
      // 上游异常或空回复：回滚本次额度，仅成功拿到有效内容才正式扣减
      if (!bypass) {
        unbump(visitorCounts, visitorKey)
        unbump(globalCounts, globalKey)
      }
      const quota: QuotaState = bypass
        ? { remaining: config.visitorLimit, limit: config.visitorLimit }
        : computeQuota(day, provider, ip)
      res.setHeader('X-AI-Remaining', quota.remaining)
      res.setHeader('X-AI-Limit', config.visitorLimit)
      res.setHeader('X-AI-Bypass', bypass ? 'true' : 'false')
      res.setHeader('X-AI-Channel', provider)
      const fallbackMessage = !upstream.ok
        ? upstream.status === 429
          ? '公共体验通道当前被上游限流，本次失败未消耗免费体验额度，请稍后重试或填写个人 API Key。'
          : `公共体验通道调用失败（上游 HTTP ${upstream.status}），本次失败未消耗免费体验额度，请稍后重试或在设置页填写个人 API Key。`
        : '公共体验通道返回内容为空，本次失败未消耗免费体验额度，请稍后重试。'
      res.status(upstream.ok ? 502 : upstream.status)
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.send(JSON.stringify({ ok: false, error: { message: fallbackMessage } }))
      return
    }

    const quota: QuotaState = bypass
      ? { remaining: config.visitorLimit, limit: config.visitorLimit }
      : computeQuota(day, provider, ip)
    res.setHeader('X-AI-Remaining', quota.remaining)
    res.setHeader('X-AI-Limit', config.visitorLimit)
    res.setHeader('X-AI-Bypass', bypass ? 'true' : 'false')
    res.setHeader('X-AI-Channel', provider)
    res.status(upstream.status)
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.send(text || '{}')
  } catch (err) {
    // 超时 / 网络异常：同样回滚，绝不白扣额度
    if (!bypass) {
      unbump(visitorCounts, visitorKey)
      unbump(globalCounts, globalKey)
    }
    const aborted = err instanceof Error && err.name === 'AbortError'
    res.setHeader(
      'X-AI-Remaining',
      bypass ? config.visitorLimit : computeQuota(day, provider, ip).remaining,
    )
    res.setHeader('X-AI-Limit', config.visitorLimit)
    res.setHeader('X-AI-Bypass', bypass ? 'true' : 'false')
    res.setHeader('X-AI-Channel', provider)
    replyError(
      res,
      aborted ? 504 : 502,
      aborted
        ? '公共体验通道请求超时，本次失败未消耗免费体验额度，请稍后重试或填写个人 API Key。'
        : '公共体验通道网络异常，本次失败未消耗免费体验额度，请稍后重试。',
    )
  } finally {
    clearTimeout(timer)
  }
}
