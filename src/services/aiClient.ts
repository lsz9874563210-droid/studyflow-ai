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
import { genId, isModelConfigured } from '@/data/defaults'
import { generateDemoQuiz } from '@/data/diagnosticDemo'
import type { DiagnosticQuizParams } from '@/lib/diagnostic'
import type { DiagnosticQuestion, ModelConfig } from '@/types/study'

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
    throw new Error('尚未配置 DeepSeek API Key，请先到“设置与模型配置”填写。')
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
  /** 题目来源：DeepSeek 实时出题 / 本地示范题库 */
  source: 'deepseek' | 'demo'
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
  let s = text.trim()
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(s)
  if (fenceMatch) s = fenceMatch[1].trim()
  const first = s.search(/[{[]/)
  if (first === -1) throw new Error('未在返回内容中找到 JSON')
  s = s.slice(first)
  const last = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'))
  if (last !== -1) s = s.slice(0, last + 1)
  return JSON.parse(s)
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v)
}

/** 将模型返回的原始题目规范化为 DiagnosticQuestion，并校验知识点不超纲 */
function normalizeRawQuestion(raw: RawQuestion, params: DiagnosticQuizParams): DiagnosticQuestion | null {
  const stem = asString(raw.stem).trim()
  if (!stem) return null
  const optionsRaw = raw.options
  const options = Array.isArray(optionsRaw)
    ? optionsRaw.map((o) => asString(o)).filter((o) => o.length > 0)
    : []
  if (options.length < 2) return null

  let answerIdx = -1
  const ans = raw.answer
  if (typeof ans === 'number' && Number.isInteger(ans)) {
    answerIdx = ans
  } else if (typeof ans === 'string' && /^\d+$/.test(ans.trim())) {
    answerIdx = parseInt(ans.trim(), 10)
  } else if (typeof ans === 'string' && ans.trim()) {
    const idx = options.findIndex((o) => o.trim() === ans.trim())
    if (idx >= 0) answerIdx = idx
  }
  if (answerIdx < 0 || answerIdx >= options.length) return null

  const modelKId = asString(raw.knowledgeId).trim()
  const modelKName = asString(raw.knowledgeName).trim()
  const learned = params.learnedKnowledge
  const k =
    learned.find((x) => x.id === modelKId) ??
    (modelKName ? learned.find((x) => x.name === modelKName) : undefined) ??
    learned[0]
  if (!k) return null

  const explanation = asString(raw.explanation).trim()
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
 * - DeepSeek 已配置且启用 → 调用真实模型；解析失败或请求报错 → 自动降级本地示范题库；
 * - 未配置 / 未启用 / 游客无 Key → 直接使用本地示范题库。
 */
export async function generateDiagnosticQuiz(
  params: DiagnosticQuizParams,
  deepseek: ModelConfig,
): Promise<GeneratedQuiz> {
  if (isModelConfigured(deepseek)) {
    try {
      const raw = await chatDeepSeek(
        deepseek,
        [{ role: 'user', content: buildPrompt(params) }],
        { temperature: 0.6, maxTokens: 2048 },
      )
      const parsed = extractJSON(raw)
      const rawArr: unknown = Array.isArray(parsed)
        ? parsed
        : (parsed as { questions?: unknown })?.questions
      const arr: unknown[] = Array.isArray(rawArr) ? rawArr : []
      if (arr.length === 0) throw new Error('返回 JSON 结构异常（缺少 questions 数组）')
      const questions: DiagnosticQuestion[] = []
      for (const item of arr) {
        const q = normalizeRawQuestion(item as RawQuestion, params)
        if (q) questions.push(q)
        if (questions.length >= 5) break
      }
      if (questions.length < 5) throw new Error(`有效题目不足 5 道（仅解析出 ${questions.length} 道）`)
      return { questions: questions.slice(0, 5), source: 'deepseek' }
    } catch (err) {
      // 真实调用失败 → 降级示范题库，保证闭环可用，不向上抛出
      console.warn('[generateDiagnosticQuiz] DeepSeek 出题失败，降级为本地示范题库：', err)
    }
  }

  const learnedOrders = params.learnedChapters.map((c) => c.order)
  const questions = generateDemoQuiz(params.subjectId, params.direction, learnedOrders, 5)
  return { questions, source: 'demo' }
}
