/**
 * 公共免费真 AI 体验通道的状态与额度（三层调用架构第 2 层的前置判断）。
 *
 * 三层优先级：
 *  1. 个人 API Key（BYOK）→ 直连服务商，无限流；
 *  2. 公共免费真 AI → 走 /api/ai-proxy 服务端代理，消耗当日公共体验额度；
 *  3. 本地演示模式 → 无 Key、额度用尽或纯离线时兜底。
 *
 * 本模块只维护状态与请求，不包含任何密钥；服务端密钥永远留在 Vercel 环境变量中。
 */

import { useEffect, useSyncExternalStore } from 'react'
import { isModelConfigured } from '@/data/defaults'
import type { AIConfig } from '@/types/study'

export type AiProvider = 'deepseek' | 'qwen'

/** 与 api/ai-proxy.ts 中的访客额度保持一致（仅用于首屏占位展示） */
const DEFAULT_LIMITS: Record<AiProvider, number> = { deepseek: 8, qwen: 3 }

/** 额度用尽时展示给用户的温和提示（多处复用，保持文案一致） */
export const QUOTA_EXHAUSTED_HINT =
  '今日免费体验额度已用完，可在设置页填入个人 API Key 无限畅用。'

/** 路演 / 评委通行码：仅保存在本机，随代理请求发送给服务端校验 */
const LS_PASSCODE = 'studyflow_demo_passcode_v1'

export interface QuotaInfo {
  remaining: number
  limit: number
}

export type PublicChannelStatus = 'unknown' | 'checking' | 'available' | 'unavailable'

export interface PublicQuotaState {
  status: PublicChannelStatus
  /** 服务端是否已配置对应公共体验通道 */
  channels: Record<AiProvider, boolean>
  quota: Record<AiProvider, QuotaInfo>
  /** 通行码是否已通过服务端校验（路演解锁不限次） */
  passcodeUnlocked: boolean
  /** 服务端是否已配置路演通行码（DEMO_PASSCODE），仅布尔值，不含明文 */
  passcodeConfigured: boolean
  /** 服务端通行码位数（校验失败时用于精准提示，不含任何明文字符） */
  passcodeExpectedLength: number
  /** 不可用或提示信息（中文） */
  message: string
}

function defaultQuota(): Record<AiProvider, QuotaInfo> {
  return {
    deepseek: { remaining: DEFAULT_LIMITS.deepseek, limit: DEFAULT_LIMITS.deepseek },
    qwen: { remaining: DEFAULT_LIMITS.qwen, limit: DEFAULT_LIMITS.qwen },
  }
}

let state: PublicQuotaState = {
  status: 'unknown',
  channels: { deepseek: false, qwen: false },
  quota: defaultQuota(),
  passcodeUnlocked: false,
  passcodeConfigured: false,
  passcodeExpectedLength: 0,
  message: '',
}

const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function setState(patch: Partial<PublicQuotaState>): void {
  state = { ...state, ...patch }
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getPublicQuotaSnapshot(): PublicQuotaState {
  return state
}

/* ---------------- 通行码 ---------------- */

export function getDemoPasscode(): string {
  try {
    return localStorage.getItem(LS_PASSCODE) ?? ''
  } catch {
    return ''
  }
}

/** 保存通行码并强制重新探测额度（无需重新加载页面） */
export function setDemoPasscode(value: string): void {
  try {
    const trimmed = value.trim()
    if (trimmed) localStorage.setItem(LS_PASSCODE, trimmed)
    else localStorage.removeItem(LS_PASSCODE)
  } catch {
    /* 隐私模式下静默失败 */
  }
  // 通行码一旦变更，旧的解锁态立即失效，避免沿用上一次通行码的解锁结果
  setState({ status: 'unknown', passcodeUnlocked: false })
}

// 跨标签页同步：其他标签页保存 / 清空通行码时，本页自动重新校验并刷新额度
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== LS_PASSCODE) return
    void refreshPublicQuota(true)
  })
}

/* ---------------- 代理地址 ---------------- */

/**
 * 代理根地址：
 * - Web / PWA：同源 /api/ai-proxy（Vercel 上即云函数）；
 * - Electron 桌面安装包：通过 VITE_PROXY_BASE_URL 指向已部署的 Vercel 域名复用同一代理。
 */
export function getProxyBaseUrl(): string {
  const raw = import.meta.env.VITE_PROXY_BASE_URL
  return typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : ''
}

export function buildProxyUrl(query = ''): string {
  const base = getProxyBaseUrl()
  return `${base}/api/ai-proxy${query}`
}

/* ---------------- 状态探测 ---------------- */

let inflight: Promise<PublicQuotaState> | null = null
/** 递增请求序号：只有最新一次请求的结果才允许写回 state，杜绝旧响应覆盖新解锁态 */
let requestSeq = 0

function parseQuota(raw: unknown, provider: AiProvider): QuotaInfo {
  const value = (raw ?? {}) as { remaining?: unknown; limit?: unknown }
  const limit = Number.isFinite(Number(value.limit))
    ? Math.max(0, Number(value.limit))
    : DEFAULT_LIMITS[provider]
  const remaining = Number.isFinite(Number(value.remaining))
    ? Math.max(0, Math.min(limit, Number(value.remaining)))
    : limit
  return { remaining, limit }
}

/**
 * 探测服务端公共体验通道是否可用，并拉取当前访客剩余额度。
 * 结果会被缓存：探测成功后仅在真正调用代理时通过响应头刷新。
 *
 * force = true 时忽略已存在的 inflight 请求，强制携带最新通行码重新探测，
 * 避免页面刚加载时的旧空通行码请求把刚保存的解锁态吞掉。
 */
export function refreshPublicQuota(force = false): Promise<PublicQuotaState> {
  if (typeof fetch !== 'function') {
    setState({
      status: 'unavailable',
      message: '当前环境不支持网络请求，已使用本地演示模式。',
    })
    return Promise.resolve(state)
  }
  if (inflight && !force) return inflight

  const seq = ++requestSeq
  setState({ status: 'checking' })
  const task = (async () => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    try {
      const passcode = getDemoPasscode()
      const query = `?action=status${passcode ? `&passcode=${encodeURIComponent(passcode)}` : ''}`
      const res = await fetch(buildProxyUrl(query), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as {
        ok?: unknown
        channels?: unknown
        quota?: unknown
        passcodeUnlocked?: unknown
        passcodeConfigured?: unknown
        passcodeExpectedLength?: unknown
      }
      if (data?.ok !== true) throw new Error('代理返回异常')
      // 过期响应直接丢弃，绝不覆盖更新的通行码校验结果
      if (seq !== requestSeq) return state
      const channelsRaw = (data.channels ?? {}) as Record<string, unknown>
      const channels: Record<AiProvider, boolean> = {
        deepseek: channelsRaw.deepseek === true,
        qwen: channelsRaw.qwen === true,
      }
      const quotaRaw = (data.quota ?? {}) as Record<string, unknown>
      const anyChannel = channels.deepseek || channels.qwen
      const expectedLength = Number(data.passcodeExpectedLength)
      setState({
        status: anyChannel ? 'available' : 'unavailable',
        channels,
        quota: {
          deepseek: parseQuota(quotaRaw.deepseek, 'deepseek'),
          qwen: parseQuota(quotaRaw.qwen, 'qwen'),
        },
        passcodeUnlocked: data.passcodeUnlocked === true,
        passcodeConfigured: data.passcodeConfigured === true,
        passcodeExpectedLength: Number.isFinite(expectedLength) ? Math.max(0, expectedLength) : 0,
        message: anyChannel
          ? ''
          : '服务端尚未配置公共体验密钥，已自动使用本地演示模式。',
      })
    } catch {
      if (seq !== requestSeq) return state
      setState({
        status: 'unavailable',
        channels: { deepseek: false, qwen: false },
        message: '当前环境未接入公共免费体验通道（本地开发或离线运行），已自动使用本地演示模式。',
      })
    } finally {
      clearTimeout(timer)
      // 仅最新一次请求负责清空 inflight，防止旧请求把新请求的句柄提前抹掉
      if (seq === requestSeq) inflight = null
    }
    return state
  })()
  inflight = task
  return task
}

/** 需要时确保已探测过（首次调用模型前 await 一次，避免误判为不可用） */
export async function ensurePublicQuota(): Promise<PublicQuotaState> {
  if (state.status === 'available' || state.status === 'unavailable') return state
  return refreshPublicQuota()
}

/**
 * 解析响应头整数：仅在 header 确实存在且为有限数字时返回，
 * 绝不因 Number(null) === 0 把“缺失响应头”误判成“剩余 0 次”。
 */
export function parseHeaderInt(header: string | null): number | null {
  if (header === null) return null
  const trimmed = header.trim()
  if (trimmed === '') return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

/** 根据代理响应头刷新剩余额度（成功与 429 都会带回最新值） */
export function applyQuotaFromResponse(provider: AiProvider, res: Response): void {
  const remainingHeader = parseHeaderInt(res.headers.get('x-ai-remaining'))
  const limitHeader = parseHeaderInt(res.headers.get('x-ai-limit'))
  const bypassHeader = res.headers.get('x-ai-bypass')
  const bypass = bypassHeader === 'true'
  const explicitNotBypass = bypassHeader === 'false'
  const previous = state.quota[provider]
  const limit = limitHeader !== null ? Math.max(0, limitHeader) : previous.limit
  // 解锁态直接锁定满额；缺失响应头时沿用旧值，避免误刷成 0
  const remaining = bypass
    ? limit
    : remainingHeader !== null
      ? Math.max(0, Math.min(limit, remainingHeader))
      : previous.remaining
  setState({
    status: 'available',
    channels: { ...state.channels, [provider]: true },
    quota: { ...state.quota, [provider]: { remaining, limit } },
    // 响应明确带回 x-ai-bypass: false 时同步撤销解锁，不再被旧状态卡死
    passcodeUnlocked: bypass ? true : explicitNotBypass ? false : state.passcodeUnlocked,
    message: '',
  })
}

/* ---------------- 通道解析 ---------------- */

export interface PublicChannel {
  available: boolean
  remaining: number
  limit: number
  /** 不可用原因（中文，用于降级提示） */
  reason?: string
}

/** 判断某公共通道当前是否可直接使用 */
export function resolvePublicChannel(provider: AiProvider): PublicChannel {
  const quota = state.quota[provider]
  if (state.status === 'unavailable') {
    return { available: false, remaining: 0, limit: quota.limit, reason: state.message }
  }
  if (!state.channels[provider]) {
    return {
      available: false,
      remaining: 0,
      limit: quota.limit,
      reason:
        provider === 'qwen'
          ? '服务端尚未配置公共 Qwen-VL 视觉体验密钥，可在设置页填入个人 API Key 使用真实识图。'
          : '服务端尚未配置公共 DeepSeek 体验密钥，可在设置页填入个人 API Key 使用真实出题。',
    }
  }
  // 通行码解锁态无视剩余次数，直接放行（服务端同样不计次）
  if (state.passcodeUnlocked) {
    return { available: true, remaining: quota.limit, limit: quota.limit }
  }
  if (quota.remaining <= 0) {
    return {
      available: false,
      remaining: 0,
      limit: quota.limit,
      reason: provider === 'qwen'
        ? `今日免费识图体验额度已用完（每日 ${quota.limit} 次），可在设置页填入个人 Qwen-VL API Key 无限畅用。`
        : QUOTA_EXHAUSTED_HINT,
    }
  }
  return { available: true, remaining: quota.remaining, limit: quota.limit }
}

/* ---------------- React 绑定 ---------------- */

export function usePublicQuota(): PublicQuotaState {
  return useSyncExternalStore(subscribe, getPublicQuotaSnapshot, getPublicQuotaSnapshot)
}

export type AiRunMode = 'personal' | 'public' | 'demo'

export interface AiRunSource {
  mode: AiRunMode
  /** 徽章主文案 */
  label: string
  /** 悬浮说明 */
  detail: string
  remaining: number
  limit: number
  /** 是否已通过路演通行码解锁（公共通道无限次、不扣额度），供顶栏 / 提示统一展示 */
  passcodeUnlocked: boolean
  /** 文本 / 视觉各自的实际通道，便于设置页分行说明 */
  textMode: AiRunMode
  visionMode: AiRunMode
}

/**
 * 是否显式强制视觉演示模式。
 * 该开关仅在已填写个人 Qwen-VL Key 时生效；未填 Key 时让公共体验通道正常兜底，
 * 避免游客因默认勾选而永远停留在演示模式。
 */
export function isVisionForcedDemo(aiConfig: AIConfig): boolean {
  return aiConfig.qwenVisionDemoMode === true && isModelConfigured(aiConfig.qwenVision)
}

/**
 * 汇总当前 AI 运行来源（顶栏与设置页共用同一真相源）。
 * 个人 Key 优先；否则看公共体验通道；都不行则本地演示。
 */
export function useAiRunSource(aiConfig: AIConfig): AiRunSource {
  const quota = usePublicQuota()

  useEffect(() => {
    if (quota.status === 'unknown') void refreshPublicQuota()
  }, [quota.status])

  const textPersonal = isModelConfigured(aiConfig.deepseek)
  const visionPersonal = isModelConfigured(aiConfig.qwenVision) && !aiConfig.qwenVisionDemoMode
  const textPublic =
    !textPersonal &&
    quota.channels.deepseek &&
    (quota.passcodeUnlocked || quota.quota.deepseek.remaining > 0)
  const visionPublic =
    !visionPersonal &&
    quota.channels.qwen &&
    (quota.passcodeUnlocked || quota.quota.qwen.remaining > 0)

  const textMode: AiRunMode = textPersonal ? 'personal' : textPublic ? 'public' : 'demo'
  const visionMode: AiRunMode = isVisionForcedDemo(aiConfig)
    ? 'demo'
    : visionPersonal
      ? 'personal'
      : visionPublic
        ? 'public'
        : 'demo'

  if (textMode === 'personal') {
    return {
      mode: 'personal',
      label: '个人 API 实时模式',
      detail:
        visionMode === 'personal'
          ? '文本与视觉请求均直连你填写的个人 Key，不受公共额度限制。'
          : '文本请求直连你的 DeepSeek Key；视觉请求按设置决定是否实时识图。',
      remaining: quota.quota.deepseek.remaining,
      limit: quota.quota.deepseek.limit,
      passcodeUnlocked: false,
      textMode,
      visionMode,
    }
  }

  if (textMode === 'public') {
    return {
      mode: 'public',
      label: quota.passcodeUnlocked
        ? '通行码已解锁 · 无限次使用'
        : `公共免费真 AI（今日余 ${quota.quota.deepseek.remaining} 次）`,
      detail: quota.passcodeUnlocked
        ? '已通过路演通行码解锁，接下来的所有 AI 功能均无限次使用，不消耗公共免费额度。'
        : `未填写个人 Key，当前使用服务端公共体验通道，每日文本 ${quota.quota.deepseek.limit} 次、识图 ${quota.quota.qwen.limit} 次。`,
      remaining: quota.quota.deepseek.remaining,
      limit: quota.quota.deepseek.limit,
      passcodeUnlocked: quota.passcodeUnlocked,
      textMode,
      visionMode,
    }
  }

  return {
    mode: 'demo',
    label: '本地演示模式',
    detail:
      quota.status === 'unavailable'
        ? quota.message
        : '尚未填写个人 API Key，且公共体验额度不可用，当前展示内置演示内容。',
    remaining: 0,
    limit: quota.quota.deepseek.limit,
    passcodeUnlocked: false,
    textMode,
    visionMode,
  }
}
