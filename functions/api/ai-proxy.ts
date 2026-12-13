/**
 * Cloudflare Pages Function：公共免费体验 AI 服务端安全代理。
 *
 * 路由与前端调用方式完全不变：同源 POST /api/ai-proxy 与 GET /api/ai-proxy?action=status。
 * 行为与 Vercel 版 api/ai-proxy.ts 保持一致，二者可任选其一部署。
 *
 * 安全红线：
 *  - 仅从 context.env 读取 DEEPSEEK_API_KEY / QWEN_API_KEY / DEMO_PASSCODE（在 Cloudflare Pages 控制台配置）；
 *  - 任何响应都不包含密钥明文或片段；
 *  - 前端只能间接使用公共额度，无法拿到 Key 直连服务商。
 *
 * 防刷策略（按 isolate 内存计数，isolate 回收后重置，属软性防滥用）：
 *  - 普通访客按 CF-Connecting-IP + 北京时间当日计数：DeepSeek 文本 8 次/日、Qwen-VL 识图 3 次/日；
 *  - 单 isolate 全局每日熔断：文本 150 次、识图 50 次；
 *  - 携带与 DEMO_PASSCODE 一致的通行码时放行，且不计入访客与全局额度。
 */

interface Env {
  DEEPSEEK_API_KEY?: string
  QWEN_API_KEY?: string
  DEMO_PASSCODE?: string
}

interface PagesContext {
  request: Request
  env: Env
}

type PagesHandler = (context: PagesContext) => Promise<Response>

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
  /** 单 isolate 全局每日熔断上限 */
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

/* ---------------- 计数器 ---------------- */

/** `${day}|${ip}|${provider}` → 当日已用次数 */
const visitorCounts = new Map<string, number>()
/** `${day}|${provider}` → 单 isolate 当日已用总次数 */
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

/* ---------------- 响应与校验工具 ---------------- */

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  // 允许前端读取额度响应头，用于实时刷新“今日剩余次数”徽章
  'Access-Control-Expose-Headers': 'X-AI-Remaining,X-AI-Limit,X-AI-Bypass,X-AI-Channel',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
}

function jsonResponse(payload: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  })
}

function errorResponse(status: number, message: string): Response {
  return jsonResponse({ ok: false, error: { message } }, status)
}

/** 取访问者 IP：Cloudflare 固定提供 CF-Connecting-IP */
function readClientIp(request: Request): string {
  const ip = request.headers.get('CF-Connecting-IP') ?? ''
  if (ip.trim()) return ip.trim()
  const forwarded = request.headers.get('X-Forwarded-For') ?? ''
  return forwarded.split(',')[0]?.trim() || 'unknown'
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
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
function isPasscodeValid(env: Env, passcode: string): boolean {
  const expected = (env.DEMO_PASSCODE ?? '').trim()
  if (!expected || !passcode) return false
  return passcode.trim().toLowerCase() === expected.toLowerCase()
}

/* ---------------- GET ?action=status ---------------- */

export const onRequestGet: PagesHandler = async ({ request, env }) => {
  const url = new URL(request.url)
  if (url.searchParams.get('action') !== 'status') {
    return errorResponse(400, '不支持的查询操作，仅支持 ?action=status。')
  }
  const day = beijingDay()
  purgeIfNeeded(day)
  const ip = readClientIp(request)
  const bypass = isPasscodeValid(env, url.searchParams.get('passcode') ?? '')
  // 非敏感自诊断字段：只告知是否配置与位数，绝不返回任何明文字符
  const expectedPasscode = (env.DEMO_PASSCODE ?? '').trim()
  const channels = {
    deepseek: Boolean((env.DEEPSEEK_API_KEY ?? '').trim()),
    qwen: Boolean((env.QWEN_API_KEY ?? '').trim()),
  }
  const quota = {
    deepseek: bypass
      ? { remaining: PROVIDERS.deepseek.visitorLimit, limit: PROVIDERS.deepseek.visitorLimit }
      : computeQuota(day, 'deepseek', ip),
    qwen: bypass
      ? { remaining: PROVIDERS.qwen.visitorLimit, limit: PROVIDERS.qwen.visitorLimit }
      : computeQuota(day, 'qwen', ip),
  }
  return jsonResponse({
    ok: true,
    platform: 'cloudflare-pages',
    day,
    channels,
    quota,
    passcodeUnlocked: bypass,
    passcodeConfigured: Boolean(expectedPasscode),
    passcodeExpectedLength: expectedPasscode.length,
    note: '公共体验通道的 API Key 只保存在 Pages 环境变量中，不会返回给前端。',
  })
}

/* ---------------- POST 转发 ---------------- */

export const onRequestPost: PagesHandler = async ({ request, env }) => {
  const day = beijingDay()
  purgeIfNeeded(day)

  const rawText = await request.text()
  const bodyBytes = new TextEncoder().encode(rawText).length
  let body: Record<string, unknown> | null = null
  try {
    const parsed: unknown = JSON.parse(rawText)
    body = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
  } catch {
    body = null
  }
  if (!body) return errorResponse(400, '请求体必须是合法的 JSON 对象。')

  const providerRaw = typeof body.provider === 'string' ? body.provider : ''
  if (!isProvider(providerRaw)) {
    return errorResponse(400, 'provider 参数不合法，只能是 deepseek 或 qwen。')
  }
  const provider = providerRaw
  const config = PROVIDERS[provider]
  const apiKey = (env[config.envName] ?? '').trim()
  if (!apiKey) {
    return errorResponse(
      503,
      `服务端尚未配置公共 ${config.label} 体验密钥（${config.envName}），请在 Cloudflare Pages 环境变量中填写后重新部署；也可在设置页填入个人 API Key 继续使用。`,
    )
  }

  if (bodyBytes > config.maxBodyBytes) {
    return errorResponse(
      413,
      `${config.label} 请求体过大（${Math.round(bodyBytes / 1024)} KB，上限 ${Math.round(
        config.maxBodyBytes / 1024,
      )} KB）：请压缩图片后重试。`,
    )
  }

  const messages = sanitizeMessages(body.messages, provider === 'qwen')
  if (!messages) {
    return errorResponse(400, 'messages 参数不合法：请提供 1～24 条合法对话消息。')
  }

  const modelRaw = typeof body.model === 'string' ? body.model.trim() : ''
  const model = modelRaw || config.defaultModel
  if (!config.models.includes(model)) {
    return errorResponse(400, `模型不在允许列表内，可选：${config.models.join(' / ')}。`)
  }

  const passcode = typeof body.passcode === 'string' ? body.passcode : ''
  const bypass = isPasscodeValid(env, passcode)
  const ip = readClientIp(request)
  const visitorKey = `${day}|${ip}|${provider}`
  const globalKey = `${day}|${provider}`

  if (!bypass) {
    const quota = computeQuota(day, provider, ip)
    if (quota.remaining <= 0) {
      return jsonResponse(
        {
          ok: false,
          remaining: 0,
          limit: config.visitorLimit,
          error: {
            message:
              provider === 'qwen'
                ? `今日免费识图体验额度已用完（每日 ${config.visitorLimit} 次），可在设置页填入个人 Qwen-VL API Key 无限畅用。`
                : `今日免费体验额度已用完（每日 ${config.visitorLimit} 次），可在设置页填入个人 API Key 无限畅用。`,
          },
        },
        429,
        {
          'X-AI-Remaining': '0',
          'X-AI-Limit': String(config.visitorLimit),
          'X-AI-Bypass': 'false',
          'X-AI-Channel': provider,
        },
      )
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
      const quota = bypass ? config.visitorLimit : computeQuota(day, provider, ip).remaining
      const message = !upstream.ok
        ? upstream.status === 429
          ? '公共体验通道当前被上游限流，本次失败未消耗免费体验额度，请稍后重试或填写个人 API Key。'
          : `公共体验通道调用失败（上游 HTTP ${upstream.status}），本次失败未消耗免费体验额度，请稍后重试或在设置页填写个人 API Key。`
        : '公共体验通道返回内容为空，本次失败未消耗免费体验额度，请稍后重试。'
      return jsonResponse({ ok: false, error: { message } }, upstream.ok ? 502 : upstream.status, {
        'X-AI-Remaining': String(quota),
        'X-AI-Limit': String(config.visitorLimit),
        'X-AI-Bypass': bypass ? 'true' : 'false',
        'X-AI-Channel': provider,
      })
    }

    const quota: QuotaState = bypass
      ? { remaining: config.visitorLimit, limit: config.visitorLimit }
      : computeQuota(day, provider, ip)
    const quotaHeaders: Record<string, string> = {
      'X-AI-Remaining': String(quota.remaining),
      'X-AI-Limit': String(config.visitorLimit),
      'X-AI-Bypass': bypass ? 'true' : 'false',
      'X-AI-Channel': provider,
    }
    return new Response(text || '{}', {
      status: upstream.status,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        ...quotaHeaders,
      },
    })
  } catch (err) {
    // 超时 / 网络异常：同样回滚，绝不白扣额度
    if (!bypass) {
      unbump(visitorCounts, visitorKey)
      unbump(globalCounts, globalKey)
    }
    const aborted = err instanceof Error && err.name === 'AbortError'
    const quota = bypass ? config.visitorLimit : computeQuota(day, provider, ip).remaining
    return jsonResponse(
      {
        ok: false,
        error: {
          message: aborted
            ? '公共体验通道请求超时，本次失败未消耗免费体验额度，请稍后重试或填写个人 API Key。'
            : '公共体验通道网络异常，本次失败未消耗免费体验额度，请稍后重试。',
        },
      },
      aborted ? 504 : 502,
      {
        'X-AI-Remaining': String(quota),
        'X-AI-Limit': String(config.visitorLimit),
        'X-AI-Bypass': bypass ? 'true' : 'false',
        'X-AI-Channel': provider,
      },
    )
  } finally {
    clearTimeout(timer)
  }
}

/* ---------------- 预检 ---------------- */

export const onRequestOptions: PagesHandler = async () => {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}
