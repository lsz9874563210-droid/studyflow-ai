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
import type { ModelConfig } from '@/types/study'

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

async function safeFetch(url: string, init: RequestInit, timeoutMs = 20000): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

/* ===================== DeepSeek 文本推理 ===================== */

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** 通用文本聊天（DeepSeek 及任意 OpenAI 兼容文本模型） */
export async function chatDeepSeek(
  config: ModelConfig,
  messages: ChatMessage[],
  options: { temperature?: number; maxTokens?: number } = {},
): Promise<string> {
  const apiKey = decryptApiKey(config.encryptedApiKey)
  if (!apiKey) {
    throw new Error('尚未配置 DeepSeek API Key，请先到「设置与模型配置」填写。')
  }
  const url = joinUrl(config.baseUrl, '/chat/completions')
  const res = await safeFetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: options.temperature ?? 0.7,
      max_tokens: options.maxTokens ?? 2048,
    }),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(hintFromStatus(res.status, text))
  const data = JSON.parse(text)
  return data?.choices?.[0]?.message?.content ?? ''
}

/** 一键测试 DeepSeek 连通性 */
export async function testDeepSeek(config: ModelConfig): Promise<ConnectivityResult> {
  const apiKey = decryptApiKey(config.encryptedApiKey)
  if (!apiKey) {
    return { ok: false, latencyMs: 0, message: '未填写 API Key。' }
  }
  const start = performance.now()
  try {
    const reply = await chatDeepSeek(
      config,
      [{ role: 'user', content: '请只回复两个字：收到。' }],
      { temperature: 0, maxTokens: 16 },
    )
    const latency = Math.round(performance.now() - start)
    return {
      ok: true,
      latencyMs: latency,
      message: `连接成功（耗时 ${latency} ms），模型 ${config.model} 可正常响应。`,
      reply: reply.slice(0, 60),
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

/** 调用视觉模型识别 / 批改图片 */
export async function callQwenVision(
  config: ModelConfig,
  imageDataUrl: string,
  prompt: string,
): Promise<string> {
  const apiKey = decryptApiKey(config.encryptedApiKey)
  if (!apiKey) {
    throw new Error('尚未配置 Qwen-VL API Key。')
  }
  const url = joinUrl(config.baseUrl, '/chat/completions')
  const content: VisionContent[] = [
    { type: 'text', text: prompt },
    { type: 'image_url', image_url: { url: imageDataUrl, detail: 'auto' } },
  ]
  const res = await safeFetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [{ role: 'user', content }],
      max_tokens: 2048,
    }),
  }, 40000)
  const text = await res.text()
  if (!res.ok) throw new Error(hintFromStatus(res.status, text))
  const data = JSON.parse(text)
  return data?.choices?.[0]?.message?.content ?? ''
}

/** 一键测试 Qwen-VL 连通性（用一条最小文本消息探测） */
export async function testQwenVision(config: ModelConfig): Promise<ConnectivityResult> {
  const apiKey = decryptApiKey(config.encryptedApiKey)
  if (!apiKey) {
    return { ok: false, latencyMs: 0, message: '未填写 Qwen-VL API Key，当前处于视觉演示模式。' }
  }
  const start = performance.now()
  try {
    const reply = await callQwenVisionTextOnly(config, '请只回复两个字：收到。')
    const latency = Math.round(performance.now() - start)
    return {
      ok: true,
      latencyMs: latency,
      message: `连接成功（耗时 ${latency} ms），视觉模型 ${config.model} 可正常响应。`,
      reply: reply.slice(0, 60),
    }
  } catch (err) {
    const latency = Math.round(performance.now() - start)
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, latencyMs: latency, message: msg }
  }
}

/** 仅文本探测（Qwen-VL 兼容纯文本 chat） */
async function callQwenVisionTextOnly(config: ModelConfig, text: string): Promise<string> {
  const apiKey = decryptApiKey(config.encryptedApiKey)
  const url = joinUrl(config.baseUrl, '/chat/completions')
  const res = await safeFetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [{ role: 'user', content: text }],
      max_tokens: 32,
    }),
  })
  const bodyText = await res.text()
  if (!res.ok) throw new Error(hintFromStatus(res.status, bodyText))
  const data = JSON.parse(bodyText)
  return data?.choices?.[0]?.message?.content ?? ''
}

/* ===================== 视觉演示模式（Mock Demo） ===================== */

/**
 * 高保真本地模拟视觉批改：未充值 / 未配置 Qwen-VL Key 时启用。
 * 产出含标准 LaTeX 错因分析与知识点扣分提示的结构化结果，
 * 待充值配置 Key 后零代码改动即可切换到 callQwenVision 实时识图。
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
    '  - 关联知识点「函数单调性与极值」掌握度扣减 8 分。',
    '  - 建议在「每日课表」中安排 15 分钟复盘该知识点。',
    '',
    `（原始提示词摘要：${prompt.slice(0, 40)}${prompt.length > 40 ? '…' : ''}）`,
    '提示：待充值并配置通义千问 Qwen-VL API Key 后，此处将自动切换为实时识图批改，无需改动代码。',
  ].join('\n')
}
