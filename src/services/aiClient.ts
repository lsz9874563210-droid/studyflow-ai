/**
 * 统一 AI 模型调用层（收口所有大模型请求，禁止在组件中散落 fetch）。
 * 基于标准 OpenAI 兼容协议 /chat/completions。
 *
 * 双模型分工：
 *  - 文本推理：DeepSeek（主力，约 80%）
 *  - 多模态视觉：阿里云百炼 Qwen-VL（仅识图，约 20%）
 *  当 Qwen-VL 未配置 Key 时，自动降级为本地 Mock 演示模式。
 */

import { decryptApiKey } from '@/lib/crypto'
import { prepareVisionDataUrl } from '@/lib/imageUtils'
import {
  QUOTA_EXHAUSTED_HINT,
  applyQuotaFromResponse,
  buildProxyUrl,
  ensurePublicQuota,
  getDemoPasscode,
  getPublicQuotaSnapshot,
  resolvePublicChannel,
  type AiProvider,
} from '@/lib/publicQuota'
import { genId, isModelConfigured } from '@/data/defaults'
import { generateDemoQuiz } from '@/data/diagnosticDemo'
import { getDemoLectureSummary, getDemoMistakeAnalysis } from '@/data/module4Demo'
import { generateDemoQuiz as generateModule5DemoQuiz, getDemoHandwritingGrade } from '@/data/module5Demo'
import type { QuizTarget } from '@/data/module5Demo'
import type { DiagnosticQuizParams } from '@/lib/diagnostic'
import {
  buildFallbackTaskForDay,
  buildLocalStudyPlan,
  effectiveDailyMinutes,
  effectiveTotalDays,
  minutesForDay,
  scaleTaskMinutes,
} from '@/lib/planner'
import type { StudyPlanParams } from '@/lib/planner'
import { ERROR_TYPE_CONFIG, normalizeErrorType } from '@/lib/errorTypes'
import type {
  DiagnosticQuestion,
  EnglishDirection,
  ErrorType,
  FormulaItem,
  HandwritingGradeResult,
  HandwritingStepFeedback,
  HandwritingStepStatus,
  ModelConfig,
  QuizDifficulty,
  QuizMode,
  QuizQuestion,
  QuizTypePreset,
  StudyPlan,
  StudyTask,
  SubjectId,
  TaskType,
} from '@/types/study'

export interface ConnectivityResult {
  ok: boolean
  latencyMs: number
  message: string
  /** 返回的模型文本片段（测试成功时） */
  reply?: string
}

/** 标准化 Base URL：去掉末尾斜杠，确保不含多余路径 */
function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '')
}

function joinUrl(base: string, path: string): string {
  return `${normalizeBaseUrl(base)}${path.startsWith('/') ? path : `/${path}`}`
}

/** 根据 HTTP 状态 / 错误信息给出中文排查提示 */
function hintFromStatus(status: number, bodyText: string): string {
  const lower = bodyText.toLowerCase()
  if (status === 401 || status === 403) {
    return '认证失败：请检查 API Key 是否正确、是否有权限，或账户是否余额不足。'
  }
  if (status === 404) {
    return '接口 404：请检查 Base URL 是否缺少 /v1，或模型名称是否填写正确。'
  }
  if (status === 429) {
    return '请求过于频繁或余额不足（429）：请稍后重试或检查账户配额。'
  }
  if (status >= 500) {
    return `服务商服务端错误（${status}）：请稍后重试。`
  }
  if (lower.includes('cors') || lower.includes('networkerror') || lower.includes('failed to fetch')) {
    return '网络或跨域错误：请检查网络连通性，部分服务商可能限制浏览器直连（CORS）。'
  }
  return `请求失败（HTTP ${status}）：${bodyText.slice(0, 120)}`
}

/** Electron 预加载脚本暴露的主进程安全请求通道（存在则优先使用，规避浏览器 CORS） */
type DesktopAiBridge = NonNullable<Window['studyflowDesktop']>

function getDesktopBridge(): DesktopAiBridge | undefined {
  if (typeof window === 'undefined') return undefined
  const bridge = window.studyflowDesktop
  return bridge && typeof bridge.requestAI === 'function' ? bridge : undefined
}

export interface RawModelResponse {
  ok: boolean
  status: number
  body: string
}

/** 把网络层异常翻译成可直接展示的中文排查提示 */
function translateNetworkError(err: unknown, timeoutMs: number, useDesktop: boolean): string {
  const raw = err instanceof Error ? err.message : String(err)
  if (err instanceof Error && err.name === 'AbortError') {
    return `请求超时（${Math.round(timeoutMs / 1000)} 秒）：请检查网络、代理，或稍后重试。`
  }
  if (
    /failed to fetch|networkerror|network error|fetch failed|load failed|econnrefused|enotfound|etimedout|socket hang up/i.test(
      raw,
    )
  ) {
    return useDesktop
      ? '桌面端安全请求通道连接失败：请检查本机网络、代理或防火墙设置后重试。'
      : '网络或跨域（CORS）拦截：请检查网络与代理；若浏览器直连被服务商拦截，请改用 Windows 桌面客户端（自动走主进程安全请求通道），或检查 Base URL 是否可被外网访问。'
  }
  return raw || '未知网络错误，请稍后重试。'
}

/**
 * 统一发送 OpenAI 兼容 POST 请求。
 * - 浏览器 / PWA：直接 fetch；
 * - Electron 桌面端：走 preload 暴露的 IPC 安全通道，由主进程发起请求，彻底避开 CORS。
 * 本函数只负责传输，不抛 HTTP 业务错误，交由调用方按状态码给出中文提示。
 */
async function sendModelRequest(
  url: string,
  apiKey: string,
  payload: unknown,
  timeoutMs = 20000,
): Promise<RawModelResponse> {
  const body = JSON.stringify(payload)
  const bridge = getDesktopBridge()
  let desktopError = ''

  if (bridge) {
    try {
      const res = await bridge.requestAI({ url, apiKey, body, timeoutMs })
      // status 0 表示主进程网络层失败（并非 HTTP 状态）；其余情况直接按 HTTP 结果处理
      if (res.ok || res.status > 0) {
        return { ok: res.ok, status: res.status, body: res.body }
      }
      desktopError = res.body || '未知网络错误'
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('桌面端安全请求通道')) throw err
      desktopError = translateNetworkError(err, timeoutMs, true)
    }
    // 主进程网络层失败时再尝试一次浏览器直连（兼容必须走系统代理的网络环境）
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body,
      signal: controller.signal,
    })
    return { ok: res.ok, status: res.status, body: await res.text() }
  } catch (err) {
    const message = translateNetworkError(err, timeoutMs, false)
    throw new Error(desktopError ? `${message}（桌面端安全通道亦失败：${desktopError}）` : message)
  } finally {
    clearTimeout(timer)
  }
}

/** 解析 OpenAI 兼容响应体中的正文，结构异常时给出明确中文提示 */
function readChoiceContent(bodyText: string, scene: string): string {
  let data: unknown
  try {
    data = JSON.parse(bodyText)
  } catch {
    throw new Error(`${scene}：服务商返回的内容不是合法 JSON，可能被网络代理改写，请稍后重试。`)
  }
  const content = (data as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]
    ?.message?.content
  if (typeof content !== 'string' || content.trim() === '') {
    throw new Error(`${scene}：模型未返回有效文本内容，请稍后重试。`)
  }
  return content
}

/* ===================== 三层调用通道：个人 Key → 公共免费真 AI → 本地演示 ===================== */

/** 公共体验通道允许的模型白名单（服务端 api/ai-proxy.ts 会再次校验） */
const PUBLIC_MODELS: Record<AiProvider, string[]> = {
  deepseek: ['deepseek-chat', 'deepseek-reasoner'],
  qwen: ['qwen-vl-plus', 'qwen-vl-max'],
}

const PUBLIC_DEFAULT_MODEL: Record<AiProvider, string> = {
  deepseek: 'deepseek-chat',
  qwen: 'qwen-vl-plus',
}

/** 个人 Key 若填写了白名单之外的模型，公共通道自动回落到标准模型 */
function pickPublicModel(provider: AiProvider, model: string): string {
  const trimmed = model.trim()
  return PUBLIC_MODELS[provider].includes(trimmed) ? trimmed : PUBLIC_DEFAULT_MODEL[provider]
}

export type ChannelKind = 'personal' | 'public' | 'none'

export interface ChannelResolution {
  kind: ChannelKind
  /** 无可用通道时的中文说明（仅额度耗尽等需要提示用户的场景给出） */
  reason?: string
}

/**
 * 解析某通道当前可用的调用方式。
 * - personal：已填写个人 Key，直连服务商；
 * - public：未填 Key，但服务端公共体验通道可用；
 * - none：两者皆不可用 → 本地演示模式。
 */
async function resolveChannel(provider: AiProvider, config: ModelConfig): Promise<ChannelResolution> {
  if (isModelConfigured(config) && decryptApiKey(config.encryptedApiKey)) {
    return { kind: 'personal' }
  }
  await ensurePublicQuota()
  const snapshot = getPublicQuotaSnapshot()
  if (resolvePublicChannel(provider).available) return { kind: 'public' }
  // 服务端已开通公共体验，但今日额度耗尽 → 需要温和提示用户填入个人 Key
  // 通行码解锁态视为无限次，绝不判为耗尽
  const exhausted =
    snapshot.channels[provider] &&
    !snapshot.passcodeUnlocked &&
    snapshot.quota[provider].remaining <= 0
  return {
    kind: 'none',
    reason: exhausted
      ? provider === 'qwen'
        ? `今日免费识图体验额度已用完（每日 ${snapshot.quota[provider].limit} 次），可在设置页填入个人 Qwen-VL API Key 无限畅用。`
        : QUOTA_EXHAUSTED_HINT
      : undefined,
  }
}

interface ProxyCallResult {
  ok: boolean
  status: number
  body: string
}

/** 从公共代理的错误 JSON 中提取中文提示 */
function readProxyErrorMessage(res: ProxyCallResult): string {
  try {
    const data = JSON.parse(res.body) as { error?: { message?: unknown } }
    const message = data?.error?.message
    if (typeof message === 'string' && message.trim()) return message
  } catch {
    /* 非 JSON 响应，走通用提示 */
  }
  if (res.status === 429) return QUOTA_EXHAUSTED_HINT
  if (res.status === 503) {
    return '服务端尚未配置公共体验密钥，已自动降级为本地演示模式，可在设置页填入个人 API Key。'
  }
  return hintFromStatus(res.status, res.body)
}

/**
 * 通过服务端代理使用公共免费体验额度。
 * 代理地址：同源 /api/ai-proxy，或 VITE_PROXY_BASE_URL 指向的已部署 Vercel 域名（供桌面端复用）。
 */
async function requestPublicProxy(
  provider: AiProvider,
  payload: Record<string, unknown>,
  timeoutMs = 45000,
): Promise<ProxyCallResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(buildProxyUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...payload, provider, passcode: getDemoPasscode() }),
      signal: controller.signal,
    })
    // 无论成功或 429，响应头都带回最新剩余额度，用于实时刷新界面徽章
    applyQuotaFromResponse(provider, res)
    return { ok: res.ok, status: res.status, body: await res.text() }
  } catch (err) {
    throw new Error(translateNetworkError(err, timeoutMs, false))
  } finally {
    clearTimeout(timer)
  }
}

/* ===================== DeepSeek 文本推理 ===================== */

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface TextModelResult {
  text: string
  /** deepseek = 个人 Key 直连；public = 公共免费体验通道 */
  source: 'deepseek' | 'public'
}

/**
 * 统一文本请求入口（三层优先级）。
 * - 个人 Key 存在 → 直连服务商；
 * - 否则走公共体验通道（服务端代理，消耗每日免费额度）；
 * - 都不可用时抛错，由各业务生成器降级为本地演示并回传原因。
 */
async function sendTextModel(
  config: ModelConfig,
  messages: ChatMessage[],
  options: { temperature?: number; maxTokens?: number; json?: boolean } = {},
): Promise<TextModelResult> {
  const payload: Record<string, unknown> = {
    model: config.model,
    messages,
    temperature: options.temperature ?? 0.7,
    max_tokens: options.maxTokens ?? 2048,
  }
  // DeepSeek 官方 JSON Output 仅 deepseek-chat 系列支持；deepseek-reasoner 需跳过，否则报错
  if (options.json && /^deepseek/i.test(config.model) && !/reasoner/i.test(config.model)) {
    payload.response_format = { type: 'json_object' }
  }

  const channel = await resolveChannel('deepseek', config)
  if (channel.kind === 'personal') {
    const apiKey = decryptApiKey(config.encryptedApiKey)
    const res = await sendModelRequest(joinUrl(config.baseUrl, '/chat/completions'), apiKey, payload)
    if (!res.ok) throw new Error(hintFromStatus(res.status, res.body))
    return { text: readChoiceContent(res.body, 'DeepSeek 文本模型'), source: 'deepseek' }
  }

  if (channel.kind === 'public') {
    const res = await requestPublicProxy('deepseek', {
      ...payload,
      model: pickPublicModel('deepseek', config.model),
    })
    if (!res.ok) throw new Error(readProxyErrorMessage(res))
    return { text: readChoiceContent(res.body, '公共体验通道 DeepSeek'), source: 'public' }
  }

  throw new Error(channel.reason ?? '未检测到可用的 AI 调用通道，已使用本地演示模式。')
}

/** 通用文本聊天（DeepSeek 及任意 OpenAI 兼容文本模型），返回纯文本 */
export async function chatDeepSeek(
  config: ModelConfig,
  messages: ChatMessage[],
  options: { temperature?: number; maxTokens?: number; json?: boolean } = {},
): Promise<string> {
  const result = await sendTextModel(config, messages, options)
  return result.text
}

/** 一键测试文本通道连通性（填了个人 Key 测个人通道，否则测公共体验通道） */
export async function testDeepSeek(config: ModelConfig): Promise<ConnectivityResult> {
  const channel = await resolveChannel('deepseek', config)
  if (channel.kind === 'none') {
    return {
      ok: false,
      latencyMs: 0,
      message: channel.reason ?? '未填写 DeepSeek API Key，且公共体验通道不可用，当前为本地演示模式。',
    }
  }
  const via = channel.kind === 'personal' ? '个人 Key' : '公共免费体验通道'
  const start = performance.now()
  try {
    const result = await sendTextModel(
      config,
      [{ role: 'user', content: '请只回复两个字：收到。' }],
      { temperature: 0, maxTokens: 16 },
    )
    const latency = Math.round(performance.now() - start)
    return {
      ok: true,
      latencyMs: latency,
      message: `连接成功（耗时 ${latency} ms，${via}），模型可正常响应。`,
      reply: result.text.slice(0, 60),
    }
  } catch (err) {
    const latency = Math.round(performance.now() - start)
    const msg = err instanceof Error ? err.message : String(err)
    const enriched = msg.toLowerCase().includes('failed to fetch')
      ? '网络或跨域错误：请检查 Base URL 是否可访问、是否存在 CORS 限制。'
      : msg
    return { ok: false, latencyMs: latency, message: enriched }
  }
}

/* ===================== Qwen-VL 多模态视觉 ===================== */

export interface VisionContent {
  type: 'text' | 'image_url'
  text?: string
  image_url?: { url: string; detail?: 'low' | 'high' | 'auto' }
}

export interface VisionModelResult {
  text: string
  /** personal = 个人 Qwen-VL Key 直连；public = 公共免费体验通道 */
  source: 'personal' | 'public'
}

/**
 * 视觉请求统一入口（三层优先级，与文本通道一致）。
 * 上传前统一做白底高对比合成 + 宽度不超过 1024px 的适度压缩，提升识图速度并节省 Token。
 */
async function sendVisionModel(
  config: ModelConfig,
  imageDataUrl: string,
  prompt: string,
): Promise<VisionModelResult> {
  const channel = await resolveChannel('qwen', config)
  if (channel.kind === 'none') {
    throw new Error(channel.reason ?? '未配置 Qwen-VL API Key，且公共视觉体验通道不可用。')
  }
  const imageForModel = await prepareVisionDataUrl(imageDataUrl)
  if (!imageForModel) {
    throw new Error('图片预处理失败：请重新上传图片，或在画板上重新书写后再试。')
  }
  const content: VisionContent[] = [
    { type: 'text', text: prompt },
    { type: 'image_url', image_url: { url: imageForModel, detail: 'auto' } },
  ]

  if (channel.kind === 'personal') {
    const apiKey = decryptApiKey(config.encryptedApiKey)
    const res = await sendModelRequest(
      joinUrl(config.baseUrl, '/chat/completions'),
      apiKey,
      {
        model: config.model,
        messages: [{ role: 'user', content }],
        max_tokens: 2048,
      },
      45000,
    )
    if (!res.ok) throw new Error(hintFromStatus(res.status, res.body))
    return { text: readChoiceContent(res.body, 'Qwen-VL 视觉模型'), source: 'personal' }
  }

  const res = await requestPublicProxy(
    'qwen',
    {
      model: pickPublicModel('qwen', config.model),
      messages: [{ role: 'user', content }],
      max_tokens: 2048,
      temperature: 0.2,
    },
    60000,
  )
  if (!res.ok) throw new Error(readProxyErrorMessage(res))
  return { text: readChoiceContent(res.body, '公共体验通道 Qwen-VL'), source: 'public' }
}

/** 一键测试 Qwen-VL 连通性（填了个人 Key 测个人通道，否则测公共体验通道） */
export async function testQwenVision(config: ModelConfig): Promise<ConnectivityResult> {
  const channel = await resolveChannel('qwen', config)
  if (channel.kind === 'none') {
    return {
      ok: false,
      latencyMs: 0,
      message: channel.reason ?? '未填写 Qwen-VL API Key，且公共视觉体验通道不可用，当前为视觉演示模式。',
    }
  }
  const via = channel.kind === 'personal' ? '个人 Key' : '公共免费体验通道'
  const start = performance.now()
  try {
    const reply = await probeVisionChat(config, '请只回复两个字：收到。')
    const latency = Math.round(performance.now() - start)
    return {
      ok: true,
      latencyMs: latency,
      message: `连接成功（耗时 ${latency} ms，${via}），视觉模型可正常响应。`,
      reply: reply.slice(0, 60),
    }
  } catch (err) {
    const latency = Math.round(performance.now() - start)
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, latencyMs: latency, message: msg }
  }
}

/** 仅文本探测（Qwen-VL 兼容纯文本 chat），自动按三层优先级选择通道 */
async function probeVisionChat(config: ModelConfig, text: string): Promise<string> {
  const channel = await resolveChannel('qwen', config)
  if (channel.kind === 'personal') {
    const apiKey = decryptApiKey(config.encryptedApiKey)
    const res = await sendModelRequest(joinUrl(config.baseUrl, '/chat/completions'), apiKey, {
      model: config.model,
      messages: [{ role: 'user', content: text }],
      max_tokens: 32,
    })
    if (!res.ok) throw new Error(hintFromStatus(res.status, res.body))
    return readChoiceContent(res.body, 'Qwen-VL 视觉模型')
  }
  if (channel.kind === 'public') {
    const res = await requestPublicProxy('qwen', {
      model: pickPublicModel('qwen', config.model),
      messages: [{ role: 'user', content: text }],
      max_tokens: 32,
      temperature: 0,
    })
    if (!res.ok) throw new Error(readProxyErrorMessage(res))
    return readChoiceContent(res.body, '公共体验通道 Qwen-VL')
  }
  throw new Error(channel.reason ?? '未检测到可用的视觉模型通道。')
}

/* ===================== 视觉演示模式（Mock Demo） ===================== */

/**
 * 高保真本地模拟视觉批改：未充值 / 未配置 Qwen-VL Key 时启用。
 * 产出含标准 LaTeX 错因分析与知识点扣分提示的结构化结果，
 * 待充值配置 Key 后零代码改动即可切换到 sendVisionModel 实时识图。
 */
export function mockVisionAnalysis(imageDataUrl: string, prompt: string): string {
  // 图片是否存在（用于演示区分）
  const hasImage = Boolean(imageDataUrl && imageDataUrl.startsWith('data:image'))
  const tag = hasImage ? '已接收手写图片' : '未检测到图片（演示占位）'

  return [
    `【视觉演示模式 · Mock Demo】${tag}`,
    '',
    '一、识别题干（LaTeX）',
    '  设函数 $f(x) = x^2 - 3x + 2$，求 $f(x)$ 在区间 $[0, 3]$ 上的最小值。',
    '',
    '二、错因诊断',
    '  1. 求导后未正确解出驻点：应为 $f\'(x) = 2x - 3 = 0 \\Rightarrow x = \\frac{3}{2}$。',
    '  2. 比较端点值与驻点值时漏算 $f(0)=2$，导致误判最小值。',
    '',
    '三、标准解析',
    '  令 $f\'(x)=0$ 得 $x=\\tfrac{3}{2}$，$f\\!\\left(\\tfrac{3}{2}\\right) = -\\tfrac{1}{4}$；',
    '  端点 $f(0)=2,\\ f(3)=2$，故最小值为 $\\boxed{-\\dfrac{1}{4}}$。',
    '',
    '四、知识点联动扣分',
    '  - 关联知识点“函数单调性与极值”掌握度扣减 8 分。',
    '  - 建议在“每日课表”中安排 15 分钟复盘该知识点。',
    '',
    `（原始提示词摘要：${prompt.slice(0, 40)}${prompt.length > 40 ? '…' : ''}）`,
    '提示：待充值并配置通义千问 Qwen-VL API Key 后，此处将自动切换为实时识图批改，无需改动代码。',
  ].join('\n')
}

/* ===================== 摸底出题（DeepSeek 实时 + 本地示范兜底） ===================== */

export interface GeneratedQuiz {
  questions: DiagnosticQuestion[]
  /** 题目来源：个人 DeepSeek Key / 公共免费体验通道 / 本地示范题库 */
  source: 'deepseek' | 'public' | 'demo'
  /** 真实调用失败时的中文原因（用于页面明确提示，而非静默降级） */
  fallbackReason?: string
}

interface RawQuestion {
  stem?: unknown
  knowledgeId?: unknown
  knowledgeName?: unknown
  options?: unknown
  answer?: unknown
  explanation?: unknown
}

/** 从模型返回文本中提取 JSON（兼容 Markdown 代码块包裹、外层数组或对象） */
function extractJSON(text: string): unknown {
  let s = text.trim().replace(/^\uFEFF/, '')
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(s)
  if (fenceMatch) s = fenceMatch[1].trim()
  const first = s.search(/[{[]/)
  if (first === -1) throw new Error('未在返回内容中找到 JSON')
  s = s.slice(first)
  const last = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'))
  if (last !== -1) s = s.slice(0, last + 1)

  try {
    return JSON.parse(s)
  } catch {
    // 首次解析失败再做容错修复：尾随逗号、未转义的 LaTeX 反斜杠
    return JSON.parse(repairJsonText(s))
  }
}

/**
 * 修复模型常见的 JSON 小瑕疵。
 * 逐字符扫描字符串区域，把 LaTeX 命令中未转义的反斜杠（如 \int、\frac）
 * 补成合法转义，避免整段 JSON 解析失败。
 */
function repairJsonText(input: string): string {
  const withoutTrailingComma = input.replace(/,\s*([}\]])/g, '$1')
  let out = ''
  let inString = false
  for (let i = 0; i < withoutTrailingComma.length; i++) {
    const ch = withoutTrailingComma[i]
    if (!inString) {
      if (ch === '"') inString = true
      out += ch
      continue
    }
    if (ch === '"') {
      inString = false
      out += ch
      continue
    }
    if (ch !== '\\') {
      out += ch
      continue
    }
    const next = withoutTrailingComma[i + 1] ?? ''
    if (next === 'u') {
      const hex = withoutTrailingComma.slice(i + 2, i + 6)
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        out += `\\u${hex}`
        i += 5
        continue
      }
      out += '\\\\'
      continue
    }
    if (next === '"' || next === '\\' || next === '/' || next === 'b' || next === 'f' || next === 'n' || next === 'r' || next === 't') {
      out += `\\${next}`
      i += 1
      continue
    }
    out += '\\\\'
  }
  return out
}

/** 解析模型返回的 JSON，失败时抛出带场景说明的中文错误 */
function parseModelJSON(text: string, scene: string): unknown {
  try {
    return extractJSON(text)
  } catch {
    throw new Error(
      `${scene}：模型返回的内容不是合法 JSON（常见于公式反斜杠未正确转义或输出被截断），请重试一次。`,
    )
  }
}

/**
 * 还原 LaTeX 字段中被 JSON 解析吞掉的转义字符。
 * 模型若把 \frac 写成 \frac（单反斜杠），JSON 会解析成换页符 + rac，
 * 这里把不可见控制符还原为字面 LaTeX 命令，避免公式渲染成乱码。
 */
function restoreLatex(value: string, restoreNewline = false): string {
  let out = ''
  for (const ch of value) {
    const code = ch.charCodeAt(0)
    if (code === 8) out += '\\b'
    else if (code === 12) out += '\\f'
    else if (code === 9) out += '\\t'
    else if (code === 13) out += '\\r'
    else if (code === 10 && restoreNewline) out += '\\n'
    else out += ch
  }
  return out
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v)
}

/** 选项归一化：去掉空白与常见标点，用于重复选项检测 */
function normalizeOptionText(value: string): string {
  return value.replace(/\s+/g, '').replace(/[，。；、,.;:：]/g, '').toLowerCase()
}

/**
 * V1.2.2：统一解析选择题正确答案下标，摸底与考考我共用，彻底兼容：
 *  - 数字 0..N-1 或数字字符串 "0".."3"；
 *  - 选项字母 "A".."H"（含 "A." / "B " / "选项C" 等前缀，大小写不敏感）；
 *  - 直接给出的选项文本（去前缀 / 去空白 / 归一化后匹配）。
 * 解析失败返回 -1，由调用方决定是否判为坏题。
 */
function parseChoiceAnswerIndex(rawAnswer: unknown, options: string[]): number {
  if (typeof rawAnswer === 'number' && Number.isInteger(rawAnswer)) {
    if (rawAnswer >= 0 && rawAnswer < options.length) return rawAnswer
  }
  const text = asString(rawAnswer).trim()
  if (!text) return -1
  if (/^\d+$/.test(text)) {
    const n = parseInt(text, 10)
    if (n >= 0 && n < options.length) return n
  }
  const letterMatch = text.match(/[A-Ha-h]/)
  if (letterMatch) {
    const idx = letterMatch[0].toUpperCase().charCodeAt(0) - 65
    if (idx >= 0 && idx < options.length) return idx
  }
  const normAns = normalizeOptionText(text)
  if (normAns) {
    const idx = options.findIndex((option) => normalizeOptionText(option) === normAns)
    if (idx >= 0) return idx
  }
  return -1
}

/** 从解析文字中提取明确写出的选项字母（A/B/C/D），返回其下标；未提及返回 null */
function readExplainedAnswerIndex(explanation: string, optionCount: number): number | null {
  if (!explanation) return null
  const pattern = /(?:故选|应选|答案为|正确答案(?:是|为)?|正确选项(?:是|为)?)\s*[：:]?\s*([A-Ha-h])/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(explanation)) !== null) {
    const index = match[1].toUpperCase().charCodeAt(0) - 65
    if (index >= 0 && index < optionCount) return index
  }
  return null
}

/**
 * 选择题结构与一致性前置校验（写入草稿前生效）：
 * 1. 至少 2 个非空选项；
 * 2. 不存在归一化后完全重复的选项；
 * 3. answerIndex 为整数且落在合法区间；
 * 4. 解析中明确写出的选项字母与 answerIndex 不冲突。
 */
export function isChoiceQuestionConsistent(
  options: string[],
  answerIndex: number,
  explanation: string,
): boolean {
  if (!Array.isArray(options) || options.length < 2) return false
  if (options.some((item) => !item.trim())) return false
  const normalized = options.map(normalizeOptionText)
  if (new Set(normalized).size !== normalized.length) return false
  if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) {
    return false
  }
  const explained = readExplainedAnswerIndex(explanation, options.length)
  if (explained !== null && explained !== answerIndex) return false
  return true
}

/** 将模型返回的原始题目规范化为 DiagnosticQuestion，并校验知识点不超纲 */
function normalizeRawQuestion(raw: RawQuestion, params: DiagnosticQuizParams): DiagnosticQuestion | null {
  const stem = restoreLatex(asString(raw.stem).trim())
  if (!stem) return null
  const optionsRaw = raw.options
  const options = Array.isArray(optionsRaw)
    ? optionsRaw.map((o) => restoreLatex(asString(o)).trim()).filter((o) => o.length > 0)
    : []
  if (options.length < 2) return null

  // V1.2.2：统一兼容数字 / 字母（A/B/C/D）/ 选项文本答案，避免模型返回 "answer":"B" 被误判丢弃
  const answerIdx = parseChoiceAnswerIndex(raw.answer, options)
  if (answerIdx < 0 || answerIdx >= options.length) return null

  const explanation = restoreLatex(asString(raw.explanation).trim())
  // 前置一致性校验：重复选项、越界答案、解析与答案冲突一律判为坏题
  if (!isChoiceQuestionConsistent(options, answerIdx, explanation)) return null

  const modelKId = asString(raw.knowledgeId).trim()
  const modelKName = asString(raw.knowledgeName).trim()
  const learned = params.learnedKnowledge
  const k =
    learned.find((x) => x.id === modelKId) ??
    (modelKName ? learned.find((x) => x.name === modelKName) : undefined) ??
    learned[0]
  if (!k) return null

  return {
    id: genId('dq'),
    type: 'choice',
    stem,
    knowledgeId: k.id,
    knowledgeName: k.name,
    options,
    answer: '',
    correct: false,
    referenceAnswer: String(answerIdx),
    explanation: explanation || undefined,
  }
}

function buildPrompt(params: DiagnosticQuizParams): string {
  const scope = params.direction ? `${params.subjectLabel}（${params.directionLabel}）` : params.subjectLabel
  const kList = params.learnedKnowledge
    .map((k, i) => `${i + 1}. ${k.name}（章节：${k.chapterTitle}，知识点ID：${k.id}）`)
    .join('\n')
  return [
    `你是一位经验丰富的${scope}教师，正在为${params.gradeLabel}学生做定向摸底诊断。`,
    `学生当前目标：${params.goalLabel}。当前学到的章节终点为：${params.currentChapterTitle}。`,
    params.painPoint ? `学生自述痛点：${params.painPoint}` : '',
    `本次摸底必须严格限定在以下“已学知识点”范围内，绝不允许超纲：`,
    kList,
    `请生成 5 道四选一单选题。题干与解析可使用 $...$ 包裹的 LaTeX 公式。`,
    `注意：在 JSON 字符串中，单个反斜杠需转义为两个反斜杠（如 \\lim 应写为 \\\\lim）。`,
    `严格只返回 JSON，不要输出任何 JSON 之外的文字，格式如下：`,
    `{`,
    `  "questions": [`,
    `    { "stem": "题干", "knowledgeId": "已学知识点ID", "knowledgeName": "知识点名称", "options": ["A","B","C","D"], "answer": 0, "explanation": "解析" }`,
    `  ]`,
    `}`,
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * 生成 5 道定向摸底题。
 * 调用优先级：个人 DeepSeek Key → 公共免费体验通道 → 本地示范题库。
 */
export async function generateDiagnosticQuiz(
  params: DiagnosticQuizParams,
  deepseek: ModelConfig,
): Promise<GeneratedQuiz> {
  let fallbackReason: string | undefined
  const channel = await resolveChannel('deepseek', deepseek)
  if (channel.kind === 'none' && channel.reason) fallbackReason = channel.reason
  if (channel.kind !== 'none') {
    try {
      const { text, source } = await sendTextModel(
        deepseek,
        [{ role: 'user', content: buildPrompt(params) }],
        // V1.2.2：高数带大量公式的 5 道摸底题在 2048 处易截断，抬到 3072（仍受服务端 4096 上限约束）
        { temperature: 0.6, maxTokens: 3072, json: true },
      )
      const parsed = parseModelJSON(text, 'DeepSeek 摸底出题')
      const rawArr: unknown = Array.isArray(parsed)
        ? parsed
        : (parsed as { questions?: unknown })?.questions
      const arr: unknown[] = Array.isArray(rawArr) ? rawArr : []
      if (arr.length === 0) throw new Error('返回 JSON 结构异常（缺少 questions 数组）')
      const questions: DiagnosticQuestion[] = []
      const seenStems = new Set<string>()
      for (const item of arr) {
        const q = normalizeRawQuestion(item as RawQuestion, params)
        if (q && !seenStems.has(q.stem)) {
          questions.push(q)
          seenStems.add(q.stem)
        }
        if (questions.length >= 5) break
      }
      // V1.2.2：AI 已成功生成 >=3 道合法真题时，不整组扔掉回退演示题库，
      // 仅用同范围同难度的本地示范题补齐所缺的 1~2 道，保持总题量 5 道。
      if (questions.length >= 3 && questions.length < 5) {
        const learnedOrders = params.learnedChapters.map((c) => c.order)
        const fillPool = generateDemoQuiz(params.subjectId, params.direction, learnedOrders, 8)
        for (const demo of fillPool) {
          if (questions.length >= 5) break
          if (seenStems.has(demo.stem)) continue
          questions.push(demo)
          seenStems.add(demo.stem)
        }
        return { questions: questions.slice(0, 5), source }
      }
      if (questions.length < 5) throw new Error(`有效题目不足 5 道（仅解析出 ${questions.length} 道）`)
      return { questions: questions.slice(0, 5), source }
    } catch (err) {
      // 真实调用失败 → 降级示范题库，保证闭环可用，同时把原因回传给页面明确提示
      fallbackReason = err instanceof Error ? err.message : String(err)
      console.warn('[generateDiagnosticQuiz] DeepSeek 出题失败，降级为本地示范题库：', err)
    }
  }

  const learnedOrders = params.learnedChapters.map((c) => c.order)
  const questions = generateDemoQuiz(params.subjectId, params.direction, learnedOrders, 5)
  return { questions, source: 'demo', fallbackReason }
}

/* ===================== 动态排课（DeepSeek 实时 + 本地智能引擎兜底） ===================== */

interface RawStudyTask {
  dayIndex?: unknown
  type?: unknown
  title?: unknown
  chapterId?: unknown
  knowledgeId?: unknown
  minutes?: unknown
  description?: unknown
}

function buildStudyPlanPrompt(params: StudyPlanParams): string {
  const scope = params.directionLabel ? `${params.subjectLabel}（${params.directionLabel}）` : params.subjectLabel
  // V1.2.2：与本地引擎同源计算有效总天数 / 基础时长，避免 examDate 时 AI 与本地口径不一致
  const totalDays = effectiveTotalDays(params)
  const dailyMinutes = effectiveDailyMinutes(params)
  const hasWeak = params.learnedWeakNodes.length > 0
  const hasUnlearned = params.unlearnedChapters.length > 0

  const weakList = hasWeak
    ? params.learnedWeakNodes
        .map(
          (node) =>
            `${node.name}（知识点ID：${node.id}，章节ID：${node.chapterId}，掌握度：${node.masteryScore}）`,
        )
        .join('\n')
    : '无（当前无薄弱知识点）'
  const unlearnedList = hasUnlearned
    ? params.unlearnedChapters
        .map((chapter) => `第 ${chapter.order} 章 ${chapter.title}（章节ID：${chapter.id}）`)
        .join('\n')
    : '无，已全部学完'
  const chapterList = params.allChapters
    .map(
      (chapter) =>
        `第 ${chapter.order} 章 ${chapter.title}（章节ID：${chapter.id}）：${chapter.knowledge
          .map((node) => `${node.name}（${node.id}）`)
          .join('、')}`,
    )
    .join('\n')

  // 列出休整日（weeklyMinutes 为 0 的星期映射到的 dayIndex），提示 AI 不要给这些天排任务
  const restDays: number[] = []
  for (let day = 1; day <= totalDays; day++) {
    if (minutesForDay(day, params) === 0) restDays.push(day)
  }
  const exampleType = hasWeak ? 'review' : hasUnlearned ? 'new_chapter' : 'practice'
  const tasksPerDayCap = totalDays > 10 ? '1～2' : '1～3'

  return [
    `你是一位学习规划专家，请为${params.gradeLabel}学生制定${scope}的 ${totalDays} 天学习课表${params.examDate ? `（考试倒计时，截止日 ${params.examDate}）` : ''}。`,
    `目标程度：${params.goal}。当前进度：${params.currentChapterTitle}。${params.fastMode ? '已开启 15 分钟快刷模式：每天只安排 15 分钟的轻量任务。' : `每日基础可用 ${dailyMinutes} 分钟；若已启用按星期分配，则以各星期实际分钟数为准（0 表示当天休整，无需排任务）。`}`,
    `已学薄弱知识点（按掌握度从低到高）：\n${weakList}`,
    `尚未学习的章节（必须按顺序推进）：\n${unlearnedList}`,
    `完整大纲与可用ID：\n${chapterList}`,
    hasWeak
      ? ''
      : '重要约束：当前无薄弱知识点，禁止输出 type 为 "review" 的任务，全部安排 "new_chapter" 与 "practice"。',
    hasUnlearned
      ? ''
      : '重要约束：已无未学章节，禁止输出 type 为 "new_chapter" 的任务，全部安排 "review" 与 "practice"。',
    restDays.length > 0 ? `休整日（无需排任何任务）的 dayIndex：${restDays.join('、')}。` : '',
    `排课要求：前 35%～45% 的天数优先修补已学薄弱点，之后按顺序推进未学章节；每推进 1～2 章安排一次综合练习。若已无未学章节，则安排薄弱点攻坚与章节综合冲刺。`,
    `每天 ${tasksPerDayCap} 条任务，每天任务 minutes 之和必须严格等于当日可用分钟数（休整日为 0 条）。每条 description 不超过 25 个字，给出一句可执行建议。`,
    'chapterId 与 knowledgeId 只能使用上述完整大纲中的ID。review 必须关联已学薄弱知识点；new_chapter 必须且只能关联未学章节；综合 practice 可以不关联 knowledgeId。',
    '严格只返回 JSON，不要输出 Markdown 或解释文字，格式如下：',
    `{"strategyNote":"一句话说明排课策略","tasks":[{"dayIndex":1,"type":"${exampleType}","title":"任务标题","chapterId":"可用章节ID","knowledgeId":"可用知识点ID","minutes":30,"description":"执行建议"}]}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

/**
 * V1.2.2：全学科容错自归一化。
 * 不再因单条任务的微小偏差（review 误标、ID 微偏、时长差 15 分钟、漏排 1 天）一刀砍死整份课表，
 * 而是逐条降级清洗 + 每日时长平滑配平 + 缺天局部补全；仅当返回为空或彻底无法解析时才抛错回退本地引擎。
 */
function normalizeStudyTasks(rawTasks: unknown, params: StudyPlanParams): StudyTask[] {
  if (!Array.isArray(rawTasks) || rawTasks.length === 0) {
    throw new Error('返回 JSON 结构异常（缺少 tasks 数组）')
  }
  const totalDays = effectiveTotalDays(params)
  const validTypes: TaskType[] = ['review', 'new_chapter', 'practice']
  const chapters = params.allChapters
  const allKnowledge = chapters.flatMap((chapter) => chapter.knowledge)
  const unlearnedIds = new Set(params.unlearnedChapters.map((chapter) => chapter.id))
  const weakIds = new Set(params.learnedWeakNodes.map((node) => node.id))

  const tasks: StudyTask[] = []
  for (let index = 0; index < rawTasks.length; index++) {
    const raw = rawTasks[index] as RawStudyTask

    // dayIndex 非法：跳过该条，交由缺天兜底补全，不抛错
    const rawDay = raw.dayIndex
    const dayIndex = typeof rawDay === 'number' && Number.isInteger(rawDay) ? rawDay : NaN
    if (!Number.isInteger(dayIndex) || dayIndex < 1 || dayIndex > totalDays) continue
    if (typeof raw.type !== 'string' || !validTypes.includes(raw.type as TaskType)) continue
    const title = asString(raw.title).trim()
    const rawMinutes = typeof raw.minutes === 'number' && Number.isFinite(raw.minutes) ? Math.round(raw.minutes) : 0
    if (!title || rawMinutes <= 0) continue

    let chapterId = asString(raw.chapterId).trim() || undefined
    let knowledgeId = asString(raw.knowledgeId).trim() || undefined
    let chapter = chapterId ? chapters.find((item) => item.id === chapterId) : undefined
    let knowledge = knowledgeId ? allKnowledge.find((item) => item.id === knowledgeId) : undefined

    // 名称纠偏：模型偶发把 ID 写成中文名
    if (!chapter && chapterId) {
      const byTitle = chapters.find((c) => c.title === chapterId)
      if (byTitle) {
        chapter = byTitle
        chapterId = byTitle.id
      }
    }
    if (!knowledge && knowledgeId) {
      const byName = allKnowledge.find((k) => k.name === knowledgeId)
      if (byName) {
        knowledge = byName
        knowledgeId = byName.id
      }
    }
    // 用 knowledge.chapterId 补齐缺失 / 不匹配的 chapter
    if (knowledge && (!chapter || knowledge.chapterId !== chapter.id)) {
      const kChapterId = knowledge.chapterId
      const kChapter = chapters.find((c) => c.id === kChapterId)
      if (kChapter) {
        chapter = kChapter
        chapterId = kChapter.id
      }
    }
    // chapter 与 knowledge 不匹配时清空 knowledge（保留 chapter 用于 practice）
    if (chapter && knowledge && knowledge.chapterId !== chapter.id) {
      knowledge = undefined
      knowledgeId = undefined
    }
    // 仍非法的 ID 清空，降级为通用 practice
    if (chapterId && !chapter) chapterId = undefined
    if (knowledgeId && !knowledge) knowledgeId = undefined

    let type: TaskType = raw.type as TaskType
    // review 但 knowledge 不在薄弱点中 → 降级为 practice（保留合法章节/知识点），不抛错
    if (type === 'review' && (!knowledge || !weakIds.has(knowledge.id))) {
      type = 'practice'
    }
    // new_chapter 但 chapter 不在未学章节中 → 尝试用 knowledge.chapterId 补齐，否则降级 practice，不抛错
    if (type === 'new_chapter') {
      if (!chapter || !unlearnedIds.has(chapter.id)) {
        const viaKnowledge = knowledge ? chapters.find((c) => c.id === knowledge.chapterId) : undefined
        if (viaKnowledge && unlearnedIds.has(viaKnowledge.id)) {
          chapter = viaKnowledge
          chapterId = viaKnowledge.id
        } else {
          type = 'practice'
        }
      }
    }

    tasks.push({
      id: genId('task'),
      dayIndex,
      type,
      title,
      chapterId,
      chapterTitle: chapter?.title,
      knowledgeId,
      knowledgeName: knowledge?.name,
      minutes: rawMinutes,
      description: asString(raw.description).trim() || '按任务要求完成学习，并记录疑难与错因。',
      completed: false,
    })
  }

  if (tasks.length === 0) {
    throw new Error('返回 JSON 中没有可解析的有效任务')
  }

  // 每日时长自动配平 + 缺天局部兜底（与本地引擎同源的 minutesForDay）
  const fixed: StudyTask[] = []
  for (let day = 1; day <= totalDays; day++) {
    const target = minutesForDay(day, params)
    let dayTasks = tasks.filter((task) => task.dayIndex === day)
    if (target === 0) {
      // 休整日：过滤掉 AI 误排的任务，允许 0 任务
      continue
    }
    if (dayTasks.length === 0) {
      // 仅该天漏排：本地规则补 1 条任务，不整份回退
      dayTasks = [buildFallbackTaskForDay(day, params, target)]
    } else {
      const total = dayTasks.reduce((sum, task) => sum + task.minutes, 0)
      if (total !== target) {
        const scaled = scaleTaskMinutes(dayTasks.map((task) => task.minutes), target)
        dayTasks = dayTasks.map((task, i) => ({ ...task, minutes: scaled[i] }))
      }
    }
    fixed.push(...dayTasks)
  }
  return fixed
}

export interface GeneratedStudyPlan {
  plan: StudyPlan
  /** 已配置 DeepSeek 但真实调用失败时的中文原因（用于页面明确提示） */
  fallbackReason?: string
}

/** 生成动态课表；个人 Key → 公共体验通道 → 本地智能排课引擎依次回退。 */
export async function generateStudyPlan(
  params: StudyPlanParams,
  deepseek: ModelConfig,
  accountId: string,
): Promise<GeneratedStudyPlan> {
  let fallbackReason: string | undefined
  const channel = await resolveChannel('deepseek', deepseek)
  if (channel.kind === 'none' && channel.reason) fallbackReason = channel.reason
  if (channel.kind !== 'none') {
    try {
      const { text, source } = await sendTextModel(
        deepseek,
        [{ role: 'user', content: buildStudyPlanPrompt(params) }],
        // V1.2.2：与服务端代理 deepseek.maxTokens 对齐为 4096，避免 8192 被代理拦腰截断导致 JSON 断裂
        { temperature: 0.4, maxTokens: 4096, json: true },
      )
      const parsed = parseModelJSON(text, 'DeepSeek 动态排课') as {
        strategyNote?: unknown
        tasks?: unknown
      }
      const strategyNote = asString(parsed.strategyNote).trim()
      if (!strategyNote) throw new Error('返回 JSON 缺少 strategyNote')
      const tasks = normalizeStudyTasks(parsed.tasks, params)
      return {
        plan: {
          id: genId('plan'),
          accountId,
          subjectId: params.subjectId,
          direction: params.direction,
          // V1.2.2：与本地引擎同源，记录 examDate 推导出的有效总天数 / 夹取后的基础时长
          totalDays: effectiveTotalDays(params),
          dailyMinutes: effectiveDailyMinutes(params),
          goal: params.goal,
          tasks,
          source,
          strategyNote,
          currentChapterTitle: params.currentChapterTitle,
          examDate: params.examDate,
          weeklyMinutes: params.weeklyMinutes,
          startDate: params.startDate ?? new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
      }
    } catch (err) {
      fallbackReason = err instanceof Error ? err.message : String(err)
      console.warn('[generateStudyPlan] DeepSeek 排课失败，降级为本地智能排课：', err)
    }
  }
  return { plan: buildLocalStudyPlan(params, accountId), fallbackReason }
}

/* ===================== 模块 4：错题试卷视觉分析（Qwen-VL 实时 + 演示兜底） ===================== */

export interface MistakeKnowledgeOption {
  id: string
  name: string
  chapterTitle: string
}

export interface MistakeAnalysisParams {
  /** 压缩后的图片 DataURL */
  imageDataUrl: string
  subjectId: SubjectId
  subjectLabel: string
  direction?: EnglishDirection
  directionLabel?: string
  gradeLabel: string
  /** 当前学科可用的真实知识点，供模型直接匹配 */
  knowledgeOptions: MistakeKnowledgeOption[]
  userNote?: string
}

export interface MistakeAnalysisResult {
  recognizedLatex: string
  errorDiagnosis: string
  standardSolution: string
  knowledgeIds: string[]
  /** V1.2：6 大标准错因分类（学生可手改确认） */
  errorType?: ErrorType
  /** true 表示来自本地视觉演示模式 */
  isDemo: boolean
  /** true 表示本次识图走的是公共免费体验通道（而非个人 Key） */
  isPublic?: boolean
  /** 真实调用失败时的中文原因 */
  fallbackReason?: string
}

function buildMistakePrompt(params: MistakeAnalysisParams): string {
  const scope = params.directionLabel ? `${params.subjectLabel}（${params.directionLabel}）` : params.subjectLabel
  const knowledgeList = params.knowledgeOptions
    .map((item, index) => `${index + 1}. ${item.name}（章节：${item.chapterTitle}，知识点ID：${item.id}）`)
    .join('\n')
  return [
    `你是一位严谨的${scope}阅卷老师，正在分析${params.gradeLabel}学生上传的错题 / 试卷图片。`,
    params.userNote ? `学生补充的卡壳点：${params.userNote}` : '',
    '请先识别图片中的题目（手写或印刷均可），再给出错因诊断与标准解析。',
    '以下为本学科可用知识点清单，knowledgeIds 必须严格从中选择，不得编造：',
    knowledgeList,
    '要求：',
    '1. recognizedLatex：识别出的题干，公式使用 $...$ 或 $$...$$ 包裹的 LaTeX；',
    '2. errorDiagnosis：逐条列出具体错因（分点，结合学生作答步骤）；',
    '3. standardSolution：标准解析与关键步骤，公式使用 LaTeX；',
    '4. knowledgeIds：关联知识点ID数组（1～3 个，只能来自上方清单）；',
    '5. errorType：从以下 6 类中选最主要的一项：concept_gap（概念不清）、formula_error（公式记忆错误）、strategy_missing（解题思路缺失）、calculation_error（计算错误）、reading_error（审题错误）、prerequisite_gap（知识前置不足）。',
    '注意：JSON 字符串中的单个反斜杠需转义为两个反斜杠（如 \\int 应写为 \\\\int）。',
    '严格只返回 JSON，不要输出 JSON 之外的任何文字：',
    '{"recognizedLatex":"题干","errorDiagnosis":"错因","standardSolution":"标准解析","knowledgeIds":["知识点ID"],"errorType":"strategy_missing"}',
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * 错题试卷视觉分析。
 * 调用优先级：个人 Qwen-VL Key → 公共免费体验通道 → 按学科定制的高保真本地 Mock。
 */
export async function analyzeMistakeImage(
  params: MistakeAnalysisParams,
  qwenConfig: ModelConfig,
  forceDemo = false,
): Promise<MistakeAnalysisResult> {
  let fallbackReason: string | undefined
  const channel: ChannelResolution = forceDemo
    ? { kind: 'none' }
    : await resolveChannel('qwen', qwenConfig)
  if (channel.kind === 'none' && channel.reason) fallbackReason = channel.reason
  if (channel.kind !== 'none') {
    try {
      const { text, source } = await sendVisionModel(
        qwenConfig,
        params.imageDataUrl,
        buildMistakePrompt(params),
      )
      const parsed = parseModelJSON(text, 'Qwen-VL 错题识图') as {
        recognizedLatex?: unknown
        errorDiagnosis?: unknown
        standardSolution?: unknown
        knowledgeIds?: unknown
        errorType?: unknown
      }
      const recognizedLatex = restoreLatex(asString(parsed.recognizedLatex).trim())
      const errorDiagnosis = restoreLatex(asString(parsed.errorDiagnosis).trim())
      const standardSolution = restoreLatex(asString(parsed.standardSolution).trim())
      const validIds = new Set(params.knowledgeOptions.map((item) => item.id))
      const rawKnowledge = Array.isArray(parsed.knowledgeIds)
        ? parsed.knowledgeIds.map((item) => asString(item).trim()).filter(Boolean)
        : []
      // V1.2.2：先按 ID 精确匹配；模型偶发返回知识点名称时按名称精确 / 模糊包含匹配；
      // 全部未命中时取本学科第一个知识点保底，避免单条识别结果因 ID 微偏被整组丢弃。
      let knowledgeIds: string[] = []
      for (const raw of rawKnowledge) {
        const byId = params.knowledgeOptions.find((o) => o.id === raw)
        const byName = params.knowledgeOptions.find((o) => o.name === raw)
        const byFuzzy = params.knowledgeOptions.find(
          (o) => raw.length >= 2 && (o.name.includes(raw) || raw.includes(o.name)),
        )
        const hit = byId ?? byName ?? byFuzzy
        if (hit) knowledgeIds.push(hit.id)
      }
      knowledgeIds = Array.from(new Set(knowledgeIds)).filter((id) => validIds.has(id))
      if (knowledgeIds.length === 0 && params.knowledgeOptions.length > 0) {
        knowledgeIds = [params.knowledgeOptions[0].id]
      }
      // errorType 为可选增强字段，模型漏填不阻塞识图主流程
      const errorType = normalizeErrorType(asString(parsed.errorType))
      if (!recognizedLatex || !errorDiagnosis || !standardSolution || knowledgeIds.length === 0) {
        throw new Error('返回 JSON 缺少必要字段，或知识点 ID 不在本学科大纲范围内')
      }
      return {
        recognizedLatex,
        errorDiagnosis,
        standardSolution,
        knowledgeIds: Array.from(new Set(knowledgeIds)).slice(0, 3),
        errorType,
        isDemo: false,
        isPublic: source === 'public',
      }
    } catch (err) {
      fallbackReason = err instanceof Error ? err.message : String(err)
      console.warn('[analyzeMistakeImage] Qwen-VL 识别失败，降级为视觉演示模式：', err)
    }
  }

  const demo = getDemoMistakeAnalysis(params.subjectId, params.direction, params.userNote)
  const validIds = new Set(params.knowledgeOptions.map((item) => item.id))
  const matchedIds = demo.knowledgeIds.filter((id) => validIds.has(id))
  return {
    recognizedLatex: demo.recognizedLatex,
    errorDiagnosis: demo.errorDiagnosis,
    standardSolution: demo.standardSolution,
    knowledgeIds: matchedIds.length > 0 ? matchedIds : params.knowledgeOptions.slice(0, 2).map((item) => item.id),
    errorType: 'strategy_missing',
    isDemo: true,
    fallbackReason,
  }
}

/* ===================== 模块 4：课堂内容与公式总结（DeepSeek 实时 + 演示兜底） ===================== */

export interface LectureChapterOption {
  id: string
  order: number
  title: string
}

export interface LectureSummaryParams {
  /** 清洗后的课堂文本 */
  text: string
  /** 来源说明（文件名或“粘贴网课笔记”） */
  source: string
  subjectId: SubjectId
  subjectLabel: string
  direction?: EnglishDirection
  directionLabel?: string
  gradeLabel: string
  chapters: LectureChapterOption[]
  /** 用户指定的关联章节（留空表示由 AI 自动匹配） */
  chapterId?: string
}

export interface LectureSummaryResult {
  title: string
  chapterId?: string
  outline: string[]
  formulaItems: FormulaItem[]
  highFreqPoints: string[]
  sourceType: 'deepseek' | 'public' | 'demo'
  /** 真实调用失败时的中文原因 */
  fallbackReason?: string
}

function buildLecturePrompt(params: LectureSummaryParams): string {
  const scope = params.directionLabel ? `${params.subjectLabel}（${params.directionLabel}）` : params.subjectLabel
  const chapterList = params.chapters
    .map((chapter) => `第 ${chapter.order} 章 ${chapter.title}（章节ID：${chapter.id}）`)
    .join('\n')
  return [
    `你是一位擅长课堂内容提炼的${scope}老师，正在为${params.gradeLabel}学生整理课堂笔记。`,
    `课堂文本来源：${params.source}${params.chapterId ? `；用户指定关联章节ID：${params.chapterId}` : '；章节由你自动匹配'}`,
    `本学科章节清单（chapterId 只能从中选择）：\n${chapterList}`,
    '以下是课堂文本：',
    params.text,
    '请提炼出：',
    '1. title：一句简洁的课堂总结标题；',
    '2. chapterId：最相关的章节ID；',
    '3. outline：核心知识大纲，5～8 条有序要点；',
    '4. formulaItems：重要公式 / 核心结构速查卡片数组，每项含 name（名称）、latex（LaTeX 源码，不带 $ 包裹）、note（适用条件或使用提示）；英语学科请给出核心句型 / 写作模板 / 语法结构卡片；',
    '5. highFreqPoints：高频考点 / 易错点标签，3～6 条。',
    '注意：JSON 字符串中的单个反斜杠需转义为两个反斜杠（如 \\int 应写为 \\\\int）。',
    '严格只返回 JSON，不要输出 JSON 之外的任何文字：',
    '{"title":"标题","chapterId":"章节ID","outline":["要点"],"formulaItems":[{"name":"名称","latex":"\\\\int f(x)\\\\,dx","note":"提示"}],"highFreqPoints":["考点"]}',
  ]
    .filter(Boolean)
    .join('\n')
}

function normalizeFormulaItems(raw: unknown): FormulaItem[] {
  if (!Array.isArray(raw)) return []
  const items: FormulaItem[] = []
  for (const value of raw) {
    const item = value as { name?: unknown; latex?: unknown; note?: unknown }
    const name = asString(item.name).trim()
    const latex = restoreLatex(asString(item.latex).trim(), true)
      .replace(/^\${1,2}/, '')
      .replace(/\${1,2}$/, '')
      .trim()
    if (!name || !latex) continue
    items.push({
      name,
      latex,
      note: restoreLatex(asString(item.note).trim()) || '结合课堂例题理解该公式的适用条件。',
    })
    if (items.length >= 8) break
  }
  return items
}

function normalizeStringList(raw: unknown, limit: number): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => asString(item).trim())
    .filter((item) => item.length > 0)
    .slice(0, limit)
}

/**
 * 课堂内容与公式总结。
 * 调用优先级：个人 DeepSeek Key → 公共免费体验通道 → 按学科定制的本地总结演示。
 */
export async function summarizeLectureText(
  params: LectureSummaryParams,
  deepseekConfig: ModelConfig,
): Promise<LectureSummaryResult> {
  let fallbackReason: string | undefined
  const channel = await resolveChannel('deepseek', deepseekConfig)
  if (channel.kind === 'none' && channel.reason) fallbackReason = channel.reason
  if (channel.kind !== 'none') {
    try {
      const { text, source } = await sendTextModel(
        deepseekConfig,
        [{ role: 'user', content: buildLecturePrompt(params) }],
        { temperature: 0.4, maxTokens: 4096, json: true },
      )
      const parsed = parseModelJSON(text, 'DeepSeek 课堂总结') as {
        title?: unknown
        chapterId?: unknown
        outline?: unknown
        formulaItems?: unknown
        highFreqPoints?: unknown
      }
      const rawTitle = asString(parsed.title).trim()
      const outline = normalizeStringList(parsed.outline, 8)
      const formulaItems = normalizeFormulaItems(parsed.formulaItems)
      const highFreqPoints = normalizeStringList(parsed.highFreqPoints, 8)
      const chapterIdRaw = asString(parsed.chapterId).trim()
      const chapterId = params.chapters.some((chapter) => chapter.id === chapterIdRaw)
        ? chapterIdRaw
        : params.chapterId
      // V1.2.2：短课堂总结只要 outline >= 1 即放行；标题与高频考点缺失时自动补齐，
      // 不再因 outline<3 或漏填标题/高频考点而把真实总结整组回退为演示结果。
      if (outline.length < 1) {
        throw new Error('返回 JSON 缺少核心知识大纲')
      }
      const title = rawTitle || (params.source ? `${params.source} 精要总结` : '课堂精要总结')
      const finalHighFreq =
        highFreqPoints.length > 0
          ? highFreqPoints
          : outline
              .slice(0, 3)
              .map((line) => line.replace(/\${1,2}[^$]*\${1,2}/g, '').replace(/\s+/g, ' ').trim())
              .filter(Boolean)
      return {
        title,
        chapterId,
        outline,
        formulaItems,
        highFreqPoints: finalHighFreq.length > 0 ? finalHighFreq : ['掌握课堂核心要点', '结合例题巩固练习'],
        sourceType: source,
      }
    } catch (err) {
      fallbackReason = err instanceof Error ? err.message : String(err)
      console.warn('[summarizeLectureText] DeepSeek 总结失败，降级为本地演示结果：', err)
    }
  }

  const demo = getDemoLectureSummary(params.subjectId, params.direction)
  return {
    title: demo.title,
    chapterId: demo.chapterId ?? params.chapterId,
    outline: demo.outline,
    formulaItems: demo.formulaItems,
    highFreqPoints: demo.highFreqPoints,
    sourceType: 'demo',
    fallbackReason,
  }
}

/* ===================== 模块 5：自适应出题（DeepSeek 实时 + 演示题库兜底） ===================== */

export interface AdaptiveQuizParams {
  gradeLabel: string
  subjectId: SubjectId
  subjectLabel: string
  direction?: EnglishDirection
  directionLabel?: string
  mode: QuizMode
  difficulty: QuizDifficulty
  typePreset: QuizTypePreset
  /** 本次出题允许使用的知识点范围（薄弱点或指定章节知识点） */
  targets: QuizTarget[]
  /** 可选：课堂讲义上下文（标题、大纲与公式），用于讲义直出巩固题 */
  contextText?: string
}

export interface AdaptiveQuizResult {
  questions: QuizQuestion[]
  /** 题目来源：个人 DeepSeek Key / 公共免费体验通道 / 演示题库 */
  source: 'deepseek' | 'public' | 'demo'
  /** 真实调用失败时的中文原因 */
  fallbackReason?: string
}

const QUIZ_DIFFICULTY_TEXT: Record<QuizDifficulty, string> = {
  basic: '基础（概念辨析与直接套用公式）',
  intermediate: '进阶（需要两步以上推理或公式变形）',
  challenge: '挑战（综合应用、易错陷阱与多步推导）',
}

const QUIZ_TYPE_TEXT: Record<QuizTypePreset, string> = {
  mixed: '2 道四选一单选题 + 1 道主观推导题',
  subjective: '2 道主观推导题',
  choice: '4 道四选一单选题',
}

function quotaOfPreset(preset: QuizTypePreset): { choice: number; subjective: number } {
  if (preset === 'subjective') return { choice: 0, subjective: 2 }
  if (preset === 'choice') return { choice: 4, subjective: 0 }
  return { choice: 2, subjective: 1 }
}

function buildAdaptiveQuizPrompt(params: AdaptiveQuizParams): string {
  const scope = params.directionLabel
    ? `${params.subjectLabel}（${params.directionLabel}）`
    : params.subjectLabel
  const targetList = params.targets
    .map(
      (item, index) =>
        `${index + 1}. ${item.name}（章节：${item.chapterTitle}，知识点ID：${item.id}）`,
    )
    .join('\n')
  return [
    `你是一位经验丰富的${scope}出题老师，正在为${params.gradeLabel}学生设计自适应练习。`,
    `出题模式：${params.mode === 'weak_points' ? '针对薄弱点智能出题' : '按指定章节出题'}。`,
    `难度档位：${QUIZ_DIFFICULTY_TEXT[params.difficulty]}。`,
    `题型组合：${QUIZ_TYPE_TEXT[params.typePreset]}。`,
    params.contextText ? `本节课讲义要点（必须紧扣这些内容出题）：${params.contextText}` : '',
    '本次只能使用以下知识点出题，knowledgeId 必须严格从中选择，绝不超纲：',
    targetList,
    '出题要求：',
    '1. 题干可含公式，公式统一用 $...$ 包裹的 LaTeX；',
    '2. 选择题必须提供 4 个选项，answer 为正确选项索引（0~3），干扰项要对应真实易错点；',
    '3. 主观推导题必须适合在草稿纸或手写画板上分步推导，referenceAnswer 给出核心步骤与最终结论，hint 给一句解题提示；',
    '4. explanation 给出完整解析或标准推导；',
    '注意：JSON 字符串中的单个反斜杠需转义为两个反斜杠（如 \\int 应写为 \\\\int）。',
    '严格只返回 JSON，不要输出 JSON 之外的任何文字：',
    '{"questions":[{"type":"choice","difficulty":"basic","stem":"题干","options":["A","B","C","D"],"answer":0,"explanation":"解析","knowledgeId":"知识点ID"},{"type":"subjective","difficulty":"intermediate","stem":"题干","referenceAnswer":"核心步骤","explanation":"标准推导","hint":"提示","knowledgeId":"知识点ID"}]}',
  ]
    .filter(Boolean)
    .join('\n')
}

interface RawAdaptiveQuestion {
  type?: unknown
  difficulty?: unknown
  stem?: unknown
  options?: unknown
  answer?: unknown
  referenceAnswer?: unknown
  explanation?: unknown
  hint?: unknown
  knowledgeId?: unknown
  knowledgeName?: unknown
}

function normalizeAdaptiveQuestion(
  raw: RawAdaptiveQuestion,
  params: AdaptiveQuizParams,
  index = 0,
): QuizQuestion | null {
  const type = raw.type === 'subjective' ? 'subjective' : raw.type === 'choice' ? 'choice' : null
  const stem = restoreLatex(asString(raw.stem).trim())
  if (!type || !stem) return null

  const difficulty: QuizDifficulty =
    raw.difficulty === 'basic' || raw.difficulty === 'intermediate' || raw.difficulty === 'challenge'
      ? raw.difficulty
      : params.difficulty

  const modelKId = asString(raw.knowledgeId).trim()
  const modelKName = asString(raw.knowledgeName).trim()
  // V1.2.2：兼容模型把 knowledgeId 写成名称 / 名称与 ID 微偏，依次按 ID 精确 → 名称精确 → 名称去空白相等 → 名称包含模糊匹配；
  // 全部未命中时按题号轮询 params.targets[index % length] 保底，绝不因单题知识点对不上而把整组真题丢弃回退演示题库。
  const normName = (value: string) => value.replace(/\s+/g, '')
  const target =
    params.targets.find((item) => item.id === modelKId) ??
    (modelKName ? params.targets.find((item) => item.name === modelKName) : undefined) ??
    (modelKName ? params.targets.find((item) => normName(item.name) === normName(modelKName)) : undefined) ??
    (modelKId && modelKId.length >= 2
      ? params.targets.find((item) => normName(item.name).includes(normName(modelKId)))
      : undefined) ??
    params.targets[index % params.targets.length]
  if (!target) return null

  const explanation = restoreLatex(asString(raw.explanation).trim())

  if (type === 'choice') {
    const options = Array.isArray(raw.options)
      ? raw.options.map((item) => restoreLatex(asString(item)).trim()).filter((item) => item.length > 0)
      : []
    if (options.length < 2) return null
    // V1.2.2：统一兼容数字 / 字母（A/B/C/D）/ 选项文本答案，避免模型返回 "answer":"B" 被误判丢弃
    const answerIdx = parseChoiceAnswerIndex(raw.answer, options)
    if (answerIdx < 0 || answerIdx >= options.length) return null
    // 前置一致性校验：重复选项、越界答案、解析与答案冲突一律判为坏题
    if (!isChoiceQuestionConsistent(options, answerIdx, explanation)) return null
    return {
      id: genId('quiz'),
      type: 'choice',
      difficulty,
      stem,
      options,
      referenceAnswer: String(answerIdx),
      explanation,
      chapterId: target.chapterId,
      chapterTitle: target.chapterTitle,
      knowledgeId: target.id,
      knowledgeName: target.name,
    }
  }

  const referenceAnswer = restoreLatex(asString(raw.referenceAnswer).trim()) || explanation
  if (!referenceAnswer) return null
  const hint = restoreLatex(asString(raw.hint).trim())
  return {
    id: genId('quiz'),
    type: 'subjective',
    difficulty,
    stem,
    referenceAnswer,
    explanation: explanation || referenceAnswer,
    hint: hint || undefined,
    chapterId: target.chapterId,
    chapterTitle: target.chapterTitle,
    knowledgeId: target.id,
    knowledgeName: target.name,
  }
}

/**
 * 自适应出题：个人 DeepSeek Key → 公共免费体验通道 → 演示题库。
 * 解析失败、题量不足或知识点超纲时平滑降级，不向上抛错。
 */
export async function generateAdaptiveQuiz(
  params: AdaptiveQuizParams,
  deepseekConfig: ModelConfig,
): Promise<AdaptiveQuizResult> {
  const quota = quotaOfPreset(params.typePreset)
  let fallbackReason: string | undefined
  const channel: ChannelResolution =
    params.targets.length > 0
      ? await resolveChannel('deepseek', deepseekConfig)
      : { kind: 'none' }
  if (channel.kind === 'none' && channel.reason) fallbackReason = channel.reason
  if (channel.kind !== 'none') {
    try {
      const { text, source } = await sendTextModel(
        deepseekConfig,
        [{ role: 'user', content: buildAdaptiveQuizPrompt(params) }],
        { temperature: 0.7, maxTokens: 4096, json: true },
      )
      const parsed = parseModelJSON(text, 'DeepSeek 自适应出题')
      const arrRaw = Array.isArray(parsed)
        ? parsed
        : (parsed as { questions?: unknown })?.questions
      const arr: unknown[] = Array.isArray(arrRaw) ? arrRaw : []
      const questions: QuizQuestion[] = []
      const seenStems = new Set<string>()
      let choiceCount = 0
      let subjectiveCount = 0
      arr.forEach((item, idx) => {
        const question = normalizeAdaptiveQuestion(item as RawAdaptiveQuestion, params, idx)
        if (!question || seenStems.has(question.stem)) return
        questions.push(question)
        seenStems.add(question.stem)
        if (question.type === 'choice') choiceCount += 1
        else subjectiveCount += 1
      })
      // V1.2.2：AI 已生成 >=1 道有效题时，保留全部合法真题，仅用本地示范题补齐所缺题型题量，不整组回退演示题库
      if (questions.length >= 1 && (choiceCount < quota.choice || subjectiveCount < quota.subjective)) {
        const pool = generateModule5DemoQuiz({
          subjectId: params.subjectId,
          direction: params.direction,
          difficulty: params.difficulty,
          typePreset: params.typePreset,
          targets: params.targets,
        })
        for (const demo of pool) {
          if (choiceCount >= quota.choice && subjectiveCount >= quota.subjective) break
          if (seenStems.has(demo.stem)) continue
          if (demo.type === 'choice' && choiceCount >= quota.choice) continue
          if (demo.type === 'subjective' && subjectiveCount >= quota.subjective) continue
          questions.push(demo)
          seenStems.add(demo.stem)
          if (demo.type === 'choice') choiceCount += 1
          else subjectiveCount += 1
        }
      }
      if (choiceCount < quota.choice || subjectiveCount < quota.subjective) {
        throw new Error(`有效题目数量不足（选择 ${choiceCount} 道 / 主观 ${subjectiveCount} 道）`)
      }
      const ordered = [
        ...questions.filter((item) => item.type === 'choice').slice(0, quota.choice),
        ...questions.filter((item) => item.type === 'subjective').slice(0, quota.subjective),
      ]
      return { questions: ordered, source }
    } catch (err) {
      fallbackReason = err instanceof Error ? err.message : String(err)
      console.warn('[generateAdaptiveQuiz] DeepSeek 出题失败，降级为演示题库：', err)
    }
  }

  const questions = generateModule5DemoQuiz({
    subjectId: params.subjectId,
    direction: params.direction,
    difficulty: params.difficulty,
    typePreset: params.typePreset,
    targets: params.targets,
  })
  return { questions, source: 'demo', fallbackReason }
}

/* ===================== 模块 5：手写 / 文本逐行批改 ===================== */

export interface HandwritingGradeParams {
  question: QuizQuestion
  /** 画板导出的 PNG DataURL */
  imageDataUrl: string
  gradeLabel: string
  subjectLabel: string
  subjectId: SubjectId
  direction?: EnglishDirection
}

export interface TextSubjectiveGradeParams {
  question: QuizQuestion
  answer: string
  gradeLabel: string
  subjectLabel: string
  subjectId: SubjectId
  direction?: EnglishDirection
}

function normalizeStepStatus(value: unknown): HandwritingStepStatus {
  return value === 'correct' || value === 'error' || value === 'warning' ? value : 'warning'
}

function normalizeGradeResult(raw: unknown): HandwritingGradeResult {
  const obj = raw as {
    isCorrect?: unknown
    score?: unknown
    recognizedSteps?: unknown
    errorSummary?: unknown
    standardSolution?: unknown
    errorType?: unknown
  }
  const scoreRaw = Number(obj.score)
  const score = Number.isFinite(scoreRaw) ? Math.max(0, Math.min(100, Math.round(scoreRaw))) : NaN
  const stepsRaw = Array.isArray(obj.recognizedSteps) ? obj.recognizedSteps : []
  const recognizedSteps: HandwritingStepFeedback[] = []
  for (const value of stepsRaw) {
    const item = value as { step?: unknown; status?: unknown; comment?: unknown }
    const step = restoreLatex(asString(item.step).trim())
    const comment = restoreLatex(asString(item.comment).trim())
    if (!step || !comment) continue
    recognizedSteps.push({ step, status: normalizeStepStatus(item.status), comment })
    if (recognizedSteps.length >= 12) break
  }
  const errorSummary = restoreLatex(asString(obj.errorSummary).trim())
  const standardSolution = restoreLatex(asString(obj.standardSolution).trim())
  if (
    !Number.isFinite(score) ||
    recognizedSteps.length === 0 ||
    !errorSummary ||
    !standardSolution
  ) {
    throw new Error('返回 JSON 缺少 score / recognizedSteps / errorSummary / standardSolution')
  }
  const isCorrect = obj.isCorrect === true
  return {
    isCorrect,
    score,
    recognizedSteps,
    errorSummary,
    standardSolution,
    // 仅答错时给出错因分类，用于针对性再练
    errorType: isCorrect ? undefined : normalizeErrorType(asString(obj.errorType)),
    isDemo: false,
  }
}

function buildHandwritingGradePrompt(params: HandwritingGradeParams): string {
  return [
    `你是一位严谨的${params.subjectLabel}阅卷老师，正在逐行批改${params.gradeLabel}学生的手写推导。`,
    `题目：${params.question.stem}`,
    `标准答案与核心步骤：${params.question.referenceAnswer}`,
    '请先识别手写稿中的推导过程，再逐行判断每一步的正确性。',
    '要求：',
    '1. isCorrect：整体是否正确（关键步骤全部正确才算 true）；',
    '2. score：0~100 的综合得分；',
    '3. recognizedSteps：逐行批改数组，每项含 step（识别出的该行，公式用 $...$ 包裹）、status（correct / error / warning）、comment（中文点评）；',
    '4. errorSummary：整体错因总结或改进建议；',
    '5. standardSolution：标准推导过程，公式用 $...$ 或 $$...$$；',
    '6. errorType：仅当 isCorrect 为 false 时，从 6 类中选最主要的一项：concept_gap（概念不清）、formula_error（公式记忆错误）、strategy_missing（解题思路缺失）、calculation_error（计算错误）、reading_error（审题错误）、prerequisite_gap（知识前置不足）；答对时可省略。',
    '注意：JSON 字符串中的单个反斜杠需转义为两个反斜杠（如 \\int 应写为 \\\\int）。',
    '严格只返回 JSON，不要输出 JSON 之外的任何文字：',
    '{"isCorrect":false,"score":65,"recognizedSteps":[{"step":"$...$","status":"correct","comment":"点评"}],"errorSummary":"错因总结","standardSolution":"标准推导","errorType":"calculation_error"}',
  ].join('\n')
}

/**
 * 手写稿逐行批改。
 * 调用优先级：个人 Qwen-VL Key → 公共免费体验通道 → 与题目强匹配的高保真 Mock。
 */
export async function gradeHandwritingAnswer(
  params: HandwritingGradeParams,
  qwenConfig: ModelConfig,
  forceDemo = false,
): Promise<HandwritingGradeResult> {
  let fallbackReason: string | undefined
  const channel: ChannelResolution = forceDemo
    ? { kind: 'none' }
    : await resolveChannel('qwen', qwenConfig)
  if (channel.kind === 'none' && channel.reason) fallbackReason = channel.reason
  if (channel.kind !== 'none') {
    try {
      const { text, source } = await sendVisionModel(
        qwenConfig,
        params.imageDataUrl,
        buildHandwritingGradePrompt(params),
      )
      const graded = normalizeGradeResult(parseModelJSON(text, 'Qwen-VL 手写批改'))
      return { ...graded, isPublic: source === 'public', fallbackReason }
    } catch (err) {
      fallbackReason = err instanceof Error ? err.message : String(err)
      console.warn('[gradeHandwritingAnswer] Qwen-VL 批改失败，降级为视觉演示模式：', err)
    }
  }
  return {
    ...getDemoHandwritingGrade(params.question, params.subjectId, params.direction),
    fallbackReason,
  }
}

/** 简单字符二元组覆盖率，用于无 Key 时的本地文本作答评估 */
function textOverlapRatio(answer: string, reference: string): number {
  const norm = (text: string) =>
    text
      .replace(/[\s$\\{}]/g, '')
      .replace(/[，。、；：！？,.;:!?（）()【】[\]"'`]/g, '')
      .toLowerCase()
  const a = norm(answer)
  const r = norm(reference)
  if (!a || !r) return 0
  const grams = new Set<string>()
  for (let i = 0; i + 2 <= r.length; i++) grams.add(r.slice(i, i + 2))
  if (grams.size === 0) return 0
  let hit = 0
  const total = Math.max(1, a.length - 1)
  for (let i = 0; i + 2 <= a.length; i++) {
    if (grams.has(a.slice(i, i + 2))) hit++
  }
  return Math.min(1, hit / total)
}

/**
 * 键盘文本作答批改（主观题可选作答方式）。
 * 配置 DeepSeek 时逐条批改，无 Key 时走本地关键词覆盖率评估。
 */
export async function gradeTextSubjectiveAnswer(
  params: TextSubjectiveGradeParams,
  deepseekConfig: ModelConfig,
): Promise<HandwritingGradeResult> {
  const answer = params.answer.trim()
  if (answer.length === 0) throw new Error('请先输入你的作答内容。')
  let fallbackReason: string | undefined
  const channel = await resolveChannel('deepseek', deepseekConfig)
  if (channel.kind === 'none' && channel.reason) fallbackReason = channel.reason

  if (channel.kind !== 'none') {
    try {
      const { text, source } = await sendTextModel(
        deepseekConfig,
        [
          {
            role: 'user',
            content: [
              `你是一位严谨的${params.subjectLabel}阅卷老师，正在批改${params.gradeLabel}学生的文本作答。`,
              `题目：${params.question.stem}`,
              `标准答案与核心步骤：${params.question.referenceAnswer}`,
              `学生作答：${answer}`,
              '请按逐条要点批改，返回字段与要求：',
              '1. isCorrect：整体是否正确；2. score：0~100；',
              '3. recognizedSteps：逐条批改数组 { step, status: correct/error/warning, comment }；',
              '4. errorSummary：错因总结或改进建议；5. standardSolution：标准答案要点；',
              '6. errorType：仅当答错时从 6 类选最主要的一项：concept_gap / formula_error / strategy_missing / calculation_error / reading_error / prerequisite_gap。',
              '注意：JSON 字符串中的单个反斜杠需转义为两个反斜杠（如 \\int 应写为 \\\\int）。',
              '严格只返回 JSON：{"isCorrect":false,"score":65,"recognizedSteps":[{"step":"要点","status":"correct","comment":"点评"}],"errorSummary":"总结","standardSolution":"标准答案","errorType":"strategy_missing"}',
            ].join('\n'),
          },
        ],
        { temperature: 0.2, maxTokens: 2048, json: true },
      )
      const graded = normalizeGradeResult(parseModelJSON(text, 'DeepSeek 文本批改'))
      return { ...graded, isPublic: source === 'public', fallbackReason }
    } catch (err) {
      fallbackReason = err instanceof Error ? err.message : String(err)
      console.warn('[gradeTextSubjectiveAnswer] DeepSeek 批改失败，降级为本地演示批改：', err)
    }
  }

  const ratio = textOverlapRatio(answer, params.question.referenceAnswer)
  const isCorrect = ratio >= 0.45
  const score = Math.max(45, Math.min(95, Math.round(50 + ratio * 45)))
  const errorType: ErrorType | undefined = isCorrect
    ? undefined
    : ratio < 0.25
      ? 'concept_gap'
      : 'strategy_missing'
  return {
    isCorrect,
    score,
    recognizedSteps: [
      {
        step: `你的作答：${answer.slice(0, 120)}${answer.length > 120 ? '…' : ''}`,
        status: isCorrect ? 'correct' : 'error',
        comment: isCorrect
          ? '关键词与标准答案要点覆盖度较高，方向正确。'
          : '与标准答案要点覆盖度偏低，建议对照标准步骤补充关键结论。',
      },
      {
        step: `标准答案要点：${params.question.referenceAnswer}`,
        status: 'warning',
        comment: '请逐项核对公式符号、单位与最终结论是否一致。',
      },
    ],
    errorSummary: isCorrect
      ? '整体方向正确，建议再检查符号与细节表述，确保与标准推导完全一致。'
      : '作答与标准答案要点差距较大，建议先看解析再独立重写一遍关键步骤。',
    standardSolution: params.question.explanation || params.question.referenceAnswer,
    errorType,
    isDemo: true,
    fallbackReason,
  }
}

/* ===================== V1.2 模块 C：AI 老师三层分层引导抽屉 ===================== */

export type AiTutorMode = 'hint' | 'guided' | 'explain'

export interface AiTutorMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AiTutorParams {
  subjectId: SubjectId
  subjectLabel: string
  direction?: EnglishDirection
  directionLabel?: string
  gradeLabel: string
  question: QuizQuestion
  mode: AiTutorMode
  round: number
  maxRounds: number
  learnerTags?: string[]
  answerSoFar?: string
  history?: AiTutorMessage[]
}

export interface AiTutorReply {
  reply: string
  suggestedQuestion?: string
  isDemo: boolean
  isPublic?: boolean
  fallbackReason?: string
}

function buildAiTutorPrompt(params: AiTutorParams): string {
  const scope = params.directionLabel
    ? `${params.subjectLabel}（${params.directionLabel}）`
    : params.subjectLabel
  const modeGuide =
    params.mode === 'hint'
      ? '【提示我】只给一句方向性提示，绝不透露答案、最终结论或完整推导；可在结尾抛一个引导性小问题。'
      : params.mode === 'guided'
        ? '【引导我】把解题拆成 2~3 个极短步骤，每步只给方向不写完整答案；最后用 suggestedQuestion 抛一个该步骤的小问题，让学生先回答再继续。'
        : '【讲给我听】完整讲解这道题的思路与标准推导，可以揭示答案与关键步骤，适合提交后复盘。'
  const historyText =
    params.history && params.history.length > 0
      ? '\n【之前的对话】\n' +
        params.history
          .map((item) => `${item.role === 'user' ? '学生' : '老师'}：${item.content}`)
          .join('\n')
      : ''
  return [
    `你是一位耐心的${scope}AI 老师，正在一对一引导${params.gradeLabel}学生。`,
    `题目知识点：${params.question.knowledgeName}（${params.question.chapterTitle}）`,
    `题目：${params.question.stem}`,
    params.answerSoFar
      ? `学生目前已写出的思路 / 作答：${params.answerSoFar}`
      : '学生尚未作答，正在思考。',
    params.learnerTags && params.learnerTags.length > 0
      ? `该生近期画像标签：${params.learnerTags.join('、')}（据此调整讲解深浅）`
      : '',
    `本次请求模式：${params.mode}。${modeGuide}`,
    `这是第 ${params.round} / ${params.maxRounds} 轮引导（最多 ${params.maxRounds} 轮），之后应让学生独立完成作答。`,
    historyText,
    '严格只返回 JSON：{"reply":"你的回复正文，可含 $...$ 公式","suggestedQuestion":"可选，抛给学生的下一个小问题"}',
    '注意：JSON 字符串中单个反斜杠需转义为两个（如 \\frac 写为 \\\\frac），不要输出 JSON 以外文字。',
  ]
    .filter(Boolean)
    .join('\n')
}

function demoAiTutorReply(params: AiTutorParams): AiTutorReply {
  const name = params.question.knowledgeName || '本题知识点'
  if (params.mode === 'explain') {
    return {
      reply: `我们来完整拆解这道“${name}”题（演示讲解）：先明确已知与所求，再回忆${name}的核心公式或性质，建立第一步关系后代入化简，最后回代检验符号与单位。你可以对照题目逐步完成。`,
      suggestedQuestion: `你觉得本题最关键的一步是用${name}的哪个性质？`,
      isDemo: true,
    }
  }
  if (params.mode === 'hint') {
    return {
      reply: `先别着急算（演示提示）：试着从题目所求出发，倒推需要先求出哪个中间量，这往往就是${name}的入口。`,
      suggestedQuestion: `你认为求最终结果前，必须先得到哪个量？`,
      isDemo: true,
    }
  }
  return {
    reply: `我们分 3 小步走（演示引导）：① 圈出已知条件与所求；② 联想${name}对应的公式 / 性质，写出第一步关系式；③ 代入并化简。先完成第 ①② 步。`,
    suggestedQuestion: `第 ② 步你打算用${name}的哪个公式或性质？先把它写出来。`,
    isDemo: true,
  }
}

/**
 * 离线拆解兜底：单题引导连续 2 次 JSON 解析失败时，按知识点把题目拆成 3 步小问题。
 * 纯本地、零 AI 额度，保证引导抽屉不卡死。
 */
export function buildOfflineTutorFallback(question: QuizQuestion, mode: AiTutorMode): AiTutorReply {
  const name = question.knowledgeName || '本题知识点'
  const steps = [
    `先圈出题目中的已知条件与所求目标，回忆“${name}”的核心定义或公式。`,
    `想一想：这道题应该用“${name}”的哪个性质 / 公式建立第一步关系？把它写下来。`,
    `在草稿上完成后续推导，最后代回检验结果是否合理、单位与符号是否正确。`,
  ]
  const body =
    mode === 'explain'
      ? `AI 老师暂时连不上，我们用离线拆解一起看（离线引导模式）：\n${steps
          .map((s, i) => `${i + 1}. ${s}`)
          .join('\n')}`
      : `别急着看答案，按这 3 步自己走一遍（离线引导模式）：\n${steps
          .map((s, i) => `${i + 1}. ${s}`)
          .join('\n')}`
  return {
    reply: body,
    suggestedQuestion: `关于“${name}”，你打算先用哪个公式或性质？为什么？`,
    isDemo: true,
  }
}

/**
 * AI 老师一对一引导：提示我 / 引导我 / 讲给我听。
 * - 真实通道解析失败时抛出错误，由组件统计连续失败次数，2 次后切换离线兜底；
 * - 无 Key / 演示模式时返回高保真演示引导，不抛错。
 */
export async function askAiTutor(
  params: AiTutorParams,
  deepseekConfig: ModelConfig,
  forceDemo = false,
): Promise<AiTutorReply> {
  let fallbackReason: string | undefined
  const channel: ChannelResolution = forceDemo
    ? { kind: 'none' }
    : await resolveChannel('deepseek', deepseekConfig)
  if (channel.kind === 'none' && channel.reason) fallbackReason = channel.reason
  if (channel.kind !== 'none') {
    const { text, source } = await sendTextModel(
      deepseekConfig,
      [{ role: 'user', content: buildAiTutorPrompt(params) }],
      { temperature: 0.6, maxTokens: 1024, json: true },
    )
    const parsed = parseModelJSON(text, 'AI 老师引导') as {
      reply?: unknown
      suggestedQuestion?: unknown
    }
    const reply = restoreLatex(asString(parsed.reply)).trim()
    if (!reply) throw new Error('AI 老师返回内容为空，请重试一次。')
    const suggestedQuestion =
      restoreLatex(asString(parsed.suggestedQuestion)).trim() || undefined
    return { reply, suggestedQuestion, isDemo: false, isPublic: source === 'public', fallbackReason }
  }
  return { ...demoAiTutorReply(params), fallbackReason }
}

/* ===================== V1.2 模块 D：针对这个错误再练一道 ===================== */

export interface TargetedFollowUpParams {
  gradeLabel: string
  subjectId: SubjectId
  subjectLabel: string
  direction?: EnglishDirection
  directionLabel?: string
  node: QuizTarget
  errorType: ErrorType
  originalStem: string
  difficulty?: QuizDifficulty
}

export interface TargetedFollowUpResult {
  question: QuizQuestion | null
  source: 'deepseek' | 'public' | 'demo'
  fallbackReason?: string
}

function buildFollowUpPrompt(params: TargetedFollowUpParams): string {
  const scope = params.directionLabel
    ? `${params.subjectLabel}（${params.directionLabel}）`
    : params.subjectLabel
  const meta = ERROR_TYPE_CONFIG[params.errorType]
  const diffText = QUIZ_DIFFICULTY_TEXT[params.difficulty ?? 'intermediate']
  return [
    `你是一位经验丰富的${scope}出题老师，正在为${params.gradeLabel}学生出“针对这个错误再练一道”的变式题。`,
    `目标知识点：${params.node.name}（章节：${params.node.chapterTitle}，知识点ID：${params.node.id}）`,
    `学生的错因分类：${meta.label}（${meta.short}）。教学策略：${meta.strategy}`,
    `原题：${params.originalStem}`,
    `请出 1 道与原题同知识点、但不同情境 / 数字的变式练习，专门帮助克服“${meta.label}”。难度：${diffText}。`,
    '题型：优先主观推导题（适合分步推导），也可是单选题。',
    '要求：knowledgeId 必须严格等于上方知识点ID；公式用 $...$ 包裹；JSON 中单反斜杠转义为双反斜杠。',
    '严格只返回 JSON：{"questions":[{"type":"subjective","difficulty":"intermediate","stem":"题干","referenceAnswer":"核心步骤","explanation":"标准推导","hint":"提示","knowledgeId":"知识点ID"}]}',
  ].join('\n')
}

/**
 * 针对某个错因再出 1 道同知识点变式题。
 * 复用 DeepSeek 自适应出题同一通道；失败 / 无 Key 时平滑降级为本地演示题库。
 */
export async function generateTargetedFollowUpQuestion(
  params: TargetedFollowUpParams,
  deepseekConfig: ModelConfig,
): Promise<TargetedFollowUpResult> {
  let fallbackReason: string | undefined
  const channel = await resolveChannel('deepseek', deepseekConfig)
  if (channel.kind === 'none' && channel.reason) fallbackReason = channel.reason
  if (channel.kind !== 'none') {
    try {
      const { text, source } = await sendTextModel(
        deepseekConfig,
        [{ role: 'user', content: buildFollowUpPrompt(params) }],
        { temperature: 0.7, maxTokens: 2048, json: true },
      )
      const parsed = parseModelJSON(text, '针对性再练出题')
      const arrRaw = Array.isArray(parsed)
        ? parsed
        : (parsed as { questions?: unknown })?.questions
      const arr: unknown[] = Array.isArray(arrRaw) ? arrRaw : []
      const synthetic: AdaptiveQuizParams = {
        gradeLabel: params.gradeLabel,
        subjectId: params.subjectId,
        subjectLabel: params.subjectLabel,
        direction: params.direction,
        directionLabel: params.directionLabel,
        mode: 'chapter',
        difficulty: params.difficulty ?? 'intermediate',
        typePreset: 'subjective',
        targets: [params.node],
      }
      for (const item of arr) {
        const question = normalizeAdaptiveQuestion(item as RawAdaptiveQuestion, synthetic)
        if (question) return { question, source }
      }
      throw new Error('未生成有效变式题，请重试一次。')
    } catch (err) {
      fallbackReason = err instanceof Error ? err.message : String(err)
      console.warn('[generateTargetedFollowUpQuestion] 出题失败，降级演示题库：', err)
    }
  }
  const demoQuestions = generateModule5DemoQuiz({
    subjectId: params.subjectId,
    direction: params.direction,
    difficulty: params.difficulty ?? 'intermediate',
    typePreset: 'subjective',
    targets: [params.node],
  })
  return { question: demoQuestions[0] ?? null, source: 'demo', fallbackReason }
}

/* ===================== V1.2.1 模块 A：题目重新核查 ===================== */

export interface QuestionRecheckParams {
  question: QuizQuestion
  gradeLabel: string
  subjectLabel: string
}

export interface QuestionRecheckResult {
  /** 题干、选项、答案与解析是否一致 */
  consistent: boolean
  conclusion: string
  isDemo: boolean
  isPublic?: boolean
  fallbackReason?: string
}

/** 本地一致性核查（0 额度）：无可用通道或解析失败时兜底 */
function localRecheckQuestion(params: QuestionRecheckParams): QuestionRecheckResult {
  const { question } = params
  if (question.type === 'subjective') {
    return {
      consistent: true,
      conclusion:
        '本地核查：主观题以标准推导为准，题干与解析均已给出；如仍有疑问，可点“讲给我听”逐步对照。',
      isDemo: true,
    }
  }
  const options = question.options ?? []
  const answerIndex = Number(question.referenceAnswer)
  const optionText = options.map((item, index) => `${String.fromCharCode(65 + index)}. ${item}`).join('；')
  if (isChoiceQuestionConsistent(options, answerIndex, question.explanation)) {
    return {
      consistent: true,
      conclusion: `本地核查通过：共 ${options.length} 个选项且无重复，答案下标合法，解析未出现与答案冲突的选项字母。选项：${optionText}`,
      isDemo: true,
    }
  }
  return {
    consistent: false,
    conclusion:
      '本地核查发现问题：选项可能重复、答案下标越界，或解析中写出的选项字母与标准答案冲突。建议标记争议，暂不计入掌握度。',
    isDemo: true,
  }
}

/**
 * 重新核查题干、选项、答案与解析是否一致。
 * 个人 Key / 公共通道可用时交给文本模型复核；无额度或离线时走本地一致性校验，绝不阻断。
 */
export async function recheckQuizQuestion(
  params: QuestionRecheckParams,
  deepseekConfig: ModelConfig,
): Promise<QuestionRecheckResult> {
  const channel = await resolveChannel('deepseek', deepseekConfig)
  if (channel.kind !== 'none') {
    try {
      const { question } = params
      const { text, source } = await sendTextModel(
        deepseekConfig,
        [
          {
            role: 'user',
            content: [
              `你是严谨的${params.subjectLabel}阅卷老师，正在为${params.gradeLabel}学生复核一道练习题。`,
              `题干：${question.stem}`,
              question.options
                ? `选项：${question.options
                    .map((item, index) => `${String.fromCharCode(65 + index)}. ${item}`)
                    .join('；')}`
                : '题型：主观推导题',
              `标准答案 / 核心结论：${question.referenceAnswer}`,
              `解析：${question.explanation}`,
              '请核查：题干是否自洽、选项是否重复或缺项、标准答案与解析是否矛盾。',
              '严格只返回 JSON：{"consistent":true,"conclusion":"不超过 120 字的核查结论"}',
            ].join('\n'),
          },
        ],
        { temperature: 0.1, maxTokens: 512, json: true },
      )
      const parsed = parseModelJSON(text, '题目重新核查') as {
        consistent?: unknown
        conclusion?: unknown
      }
      const conclusion = restoreLatex(asString(parsed.conclusion)).trim()
      if (!conclusion) throw new Error('核查结论为空')
      return {
        consistent: parsed.consistent === true,
        conclusion,
        isDemo: false,
        isPublic: source === 'public',
      }
    } catch (err) {
      const local = localRecheckQuestion(params)
      return {
        ...local,
        fallbackReason: err instanceof Error ? err.message : String(err),
      }
    }
  }
  const local = localRecheckQuestion(params)
  return { ...local, fallbackReason: channel.reason }
}

/* ===================== V1.2 模块 E：课堂讲义直出 3 题（复用自适应出题通道） ===================== */

export interface LectureQuizParams {
  gradeLabel: string
  subjectId: SubjectId
  subjectLabel: string
  direction?: EnglishDirection
  directionLabel?: string
  targets: QuizTarget[]
  difficulty?: QuizDifficulty
  /** 课堂总结标题 */
  lectureTitle?: string
  /** 课堂总结核心大纲 */
  outline?: string[]
  /** 重要公式卡片（LaTeX 源码） */
  formulaCards?: string[]
}

/**
 * 课堂讲义提炼出的关键知识点直出 3 题（2 选择 + 1 主观）。
 * 直接复用模块 5 自适应出题同一条 DeepSeek 通道：0 新增 API、0 新增提示词场景。
 */
export async function generateLectureQuiz(
  params: LectureQuizParams,
  deepseekConfig: ModelConfig,
): Promise<AdaptiveQuizResult> {
  const contextParts = [
    params.lectureTitle ? `标题：${params.lectureTitle}` : '',
    params.outline && params.outline.length > 0
      ? `核心大纲：${params.outline.slice(0, 6).join('；')}`
      : '',
    params.formulaCards && params.formulaCards.length > 0
      ? `重要公式：${params.formulaCards.slice(0, 4).join('；')}`
      : '',
  ].filter(Boolean)
  return generateAdaptiveQuiz(
    {
      gradeLabel: params.gradeLabel,
      subjectId: params.subjectId,
      subjectLabel: params.subjectLabel,
      direction: params.direction,
      directionLabel: params.directionLabel,
      mode: 'chapter',
      difficulty: params.difficulty ?? 'basic',
      typePreset: 'mixed', // 2 道选择 + 1 道主观 = 3 题
      targets: params.targets,
      contextText: contextParts.length > 0 ? contextParts.join('\n') : undefined,
    },
    deepseekConfig,
  )
}
