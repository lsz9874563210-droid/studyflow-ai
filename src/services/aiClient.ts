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
import { getDemoLectureSummary, getDemoMistakeAnalysis } from '@/data/module4Demo'
import { generateDemoQuiz as generateModule5DemoQuiz, getDemoHandwritingGrade } from '@/data/module5Demo'
import type { QuizTarget } from '@/data/module5Demo'
import type { DiagnosticQuizParams } from '@/lib/diagnostic'
import { buildLocalStudyPlan } from '@/lib/planner'
import type { StudyPlanParams } from '@/lib/planner'
import type {
  DiagnosticQuestion,
  EnglishDirection,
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
  const weakList = params.learnedWeakNodes.length
    ? params.learnedWeakNodes
        .map(
          (node) =>
            `${node.name}（知识点ID：${node.id}，章节ID：${node.chapterId}，掌握度：${node.masteryScore}）`,
        )
        .join('\n')
    : '无'
  const unlearnedList = params.unlearnedChapters.length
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

  return [
    `你是一位学习规划专家，请为${params.gradeLabel}学生制定${scope}的 ${params.totalDays} 天学习课表。`,
    `每日可用 ${params.dailyMinutes} 分钟，目标程度：${params.goal}。当前进度：${params.currentChapterTitle}。`,
    `已学薄弱知识点（按掌握度从低到高）：\n${weakList}`,
    `尚未学习的章节（必须按顺序推进）：\n${unlearnedList}`,
    `完整大纲与可用ID：\n${chapterList}`,
    '排课要求：前 35%～45% 的天数优先修补已学薄弱点，之后按顺序推进未学章节；每推进 1～2 章安排一次综合练习。若已无未学章节，则安排薄弱点攻坚与章节综合冲刺。',
    '每天 1～3 条任务，每天任务 minutes 之和必须严格等于每日可用分钟数。任务需含具体中文标题与一句可执行的 description。',
    'chapterId 与 knowledgeId 只能使用上述完整大纲中的ID。review 必须关联已学薄弱知识点；new_chapter 必须且只能关联未学章节；综合 practice 可以不关联 knowledgeId。',
    '严格只返回 JSON，不要输出 Markdown 或解释文字，格式如下：',
    '{"strategyNote":"一句话说明排课策略","tasks":[{"dayIndex":1,"type":"review","title":"任务标题","chapterId":"可用章节ID","knowledgeId":"可用知识点ID","minutes":30,"description":"执行建议"}]}',
  ].join('\n\n')
}

function normalizeStudyTasks(rawTasks: unknown, params: StudyPlanParams): StudyTask[] {
  if (!Array.isArray(rawTasks) || rawTasks.length === 0) {
    throw new Error('返回 JSON 结构异常（缺少 tasks 数组）')
  }
  const validTypes: TaskType[] = ['review', 'new_chapter', 'practice']
  const chapters = params.allChapters
  const allKnowledge = chapters.flatMap((chapter) => chapter.knowledge)
  const unlearnedIds = new Set(params.unlearnedChapters.map((chapter) => chapter.id))
  const weakIds = new Set(params.learnedWeakNodes.map((node) => node.id))

  const tasks = rawTasks.map((value, index): StudyTask => {
    const raw = value as RawStudyTask
    if (!Number.isInteger(raw.dayIndex) || (raw.dayIndex as number) < 1 || (raw.dayIndex as number) > params.totalDays) {
      throw new Error(`第 ${index + 1} 条任务的 dayIndex 不合法`)
    }
    if (typeof raw.type !== 'string' || !validTypes.includes(raw.type as TaskType)) {
      throw new Error(`第 ${index + 1} 条任务的 type 不合法`)
    }
    const title = asString(raw.title).trim()
    const minutes = raw.minutes
    if (!title || typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes <= 0) {
      throw new Error(`第 ${index + 1} 条任务的标题或 minutes 不合法`)
    }

    const chapterId = asString(raw.chapterId).trim() || undefined
    const knowledgeId = asString(raw.knowledgeId).trim() || undefined
    const chapter = chapterId ? chapters.find((item) => item.id === chapterId) : undefined
    const knowledge = knowledgeId ? allKnowledge.find((item) => item.id === knowledgeId) : undefined
    if ((chapterId && !chapter) || (knowledgeId && !knowledge)) {
      throw new Error(`第 ${index + 1} 条任务使用了大纲之外的关联ID`)
    }
    if (chapter && knowledge && knowledge.chapterId !== chapter.id) {
      throw new Error(`第 ${index + 1} 条任务的章节与知识点不匹配`)
    }
    if (raw.type === 'new_chapter' && (!chapter || !unlearnedIds.has(chapter.id))) {
      throw new Error(`第 ${index + 1} 条新课任务未关联合法的未学章节`)
    }
    if (raw.type === 'review' && (!knowledge || !weakIds.has(knowledge.id))) {
      throw new Error(`第 ${index + 1} 条复盘任务未关联合法的薄弱知识点`)
    }

    return {
      id: genId('task'),
      dayIndex: raw.dayIndex as number,
      type: raw.type as TaskType,
      title,
      chapterId,
      chapterTitle: chapter?.title,
      knowledgeId,
      knowledgeName: knowledge?.name,
      minutes,
      description: asString(raw.description).trim() || '按任务要求完成学习，并记录疑难与错因。',
      completed: false,
    }
  })

  for (let day = 1; day <= params.totalDays; day++) {
    const dayTasks = tasks.filter((task) => task.dayIndex === day)
    const totalMinutes = dayTasks.reduce((sum, task) => sum + task.minutes, 0)
    if (dayTasks.length === 0 || Math.abs(totalMinutes - params.dailyMinutes) > 10) {
      throw new Error(`第 ${day} 天任务缺失或总时长不符合要求`)
    }
  }
  return tasks
}

/** 生成动态课表；真实模型未配置、请求失败或结构不合规时自动使用本地智能引擎。 */
export async function generateStudyPlan(
  params: StudyPlanParams,
  deepseek: ModelConfig,
  accountId: string,
): Promise<StudyPlan> {
  if (isModelConfigured(deepseek)) {
    try {
      const raw = await chatDeepSeek(
        deepseek,
        [{ role: 'user', content: buildStudyPlanPrompt(params) }],
        { temperature: 0.4, maxTokens: 8192 },
      )
      const parsed = extractJSON(raw) as { strategyNote?: unknown; tasks?: unknown }
      const strategyNote = asString(parsed.strategyNote).trim()
      if (!strategyNote) throw new Error('返回 JSON 缺少 strategyNote')
      const tasks = normalizeStudyTasks(parsed.tasks, params)
      return {
        id: genId('plan'),
        accountId,
        subjectId: params.subjectId,
        direction: params.direction,
        totalDays: params.totalDays,
        dailyMinutes: params.dailyMinutes,
        goal: params.goal,
        tasks,
        source: 'deepseek',
        strategyNote,
        currentChapterTitle: params.currentChapterTitle,
        createdAt: new Date().toISOString(),
      }
    } catch (err) {
      console.warn('[generateStudyPlan] DeepSeek 排课失败，降级为本地智能排课：', err)
    }
  }
  return buildLocalStudyPlan(params, accountId)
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
  /** true 表示来自本地视觉演示模式 */
  isDemo: boolean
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
    '4. knowledgeIds：关联知识点ID数组（1～3 个，只能来自上方清单）。',
    '注意：JSON 字符串中的单个反斜杠需转义为两个反斜杠（如 \\int 应写为 \\\\int）。',
    '严格只返回 JSON，不要输出 JSON 之外的任何文字：',
    '{"recognizedLatex":"题干","errorDiagnosis":"错因","standardSolution":"标准解析","knowledgeIds":["知识点ID"]}',
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * 错题试卷视觉分析。
 * - Qwen-VL 已配置且未强制演示 → 实时识图；
 * - 未配置 Key、开启视觉演示模式或请求 / 解析失败 → 按学科定制的高保真本地 Mock。
 */
export async function analyzeMistakeImage(
  params: MistakeAnalysisParams,
  qwenConfig: ModelConfig,
  forceDemo = false,
): Promise<MistakeAnalysisResult> {
  if (!forceDemo && isModelConfigured(qwenConfig)) {
    try {
      const raw = await callQwenVision(qwenConfig, params.imageDataUrl, buildMistakePrompt(params))
      const parsed = extractJSON(raw) as {
        recognizedLatex?: unknown
        errorDiagnosis?: unknown
        standardSolution?: unknown
        knowledgeIds?: unknown
      }
      const recognizedLatex = asString(parsed.recognizedLatex).trim()
      const errorDiagnosis = asString(parsed.errorDiagnosis).trim()
      const standardSolution = asString(parsed.standardSolution).trim()
      const validIds = new Set(params.knowledgeOptions.map((item) => item.id))
      const knowledgeIds = Array.isArray(parsed.knowledgeIds)
        ? parsed.knowledgeIds
            .map((item) => asString(item).trim())
            .filter((id) => validIds.has(id))
        : []
      if (!recognizedLatex || !errorDiagnosis || !standardSolution || knowledgeIds.length === 0) {
        throw new Error('返回 JSON 缺少必要字段，或知识点 ID 不在本学科大纲范围内')
      }
      return {
        recognizedLatex,
        errorDiagnosis,
        standardSolution,
        knowledgeIds: Array.from(new Set(knowledgeIds)).slice(0, 3),
        isDemo: false,
      }
    } catch (err) {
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
    isDemo: true,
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
  sourceType: 'deepseek' | 'demo'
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
    const latex = asString(item.latex)
      .trim()
      .replace(/^\${1,2}/, '')
      .replace(/\${1,2}$/, '')
      .trim()
    if (!name || !latex) continue
    items.push({
      name,
      latex,
      note: asString(item.note).trim() || '结合课堂例题理解该公式的适用条件。',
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
 * - DeepSeek 已配置且启用 → 实时提炼；
 * - 未配置、请求失败或返回结构不合规 → 按学科定制的本地总结演示。
 */
export async function summarizeLectureText(
  params: LectureSummaryParams,
  deepseekConfig: ModelConfig,
): Promise<LectureSummaryResult> {
  if (isModelConfigured(deepseekConfig)) {
    try {
      const raw = await chatDeepSeek(
        deepseekConfig,
        [{ role: 'user', content: buildLecturePrompt(params) }],
        { temperature: 0.4, maxTokens: 4096 },
      )
      const parsed = extractJSON(raw) as {
        title?: unknown
        chapterId?: unknown
        outline?: unknown
        formulaItems?: unknown
        highFreqPoints?: unknown
      }
      const title = asString(parsed.title).trim()
      const outline = normalizeStringList(parsed.outline, 8)
      const formulaItems = normalizeFormulaItems(parsed.formulaItems)
      const highFreqPoints = normalizeStringList(parsed.highFreqPoints, 8)
      const chapterIdRaw = asString(parsed.chapterId).trim()
      const chapterId = params.chapters.some((chapter) => chapter.id === chapterIdRaw)
        ? chapterIdRaw
        : params.chapterId
      if (!title || outline.length < 3 || highFreqPoints.length === 0) {
        throw new Error('返回 JSON 缺少标题、大纲或高频考点')
      }
      return {
        title,
        chapterId,
        outline,
        formulaItems,
        highFreqPoints,
        sourceType: 'deepseek',
      }
    } catch (err) {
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
}

export interface AdaptiveQuizResult {
  questions: QuizQuestion[]
  /** 题目来源：DeepSeek 实时出题 / 演示题库 */
  source: 'deepseek' | 'demo'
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
): QuizQuestion | null {
  const type = raw.type === 'subjective' ? 'subjective' : raw.type === 'choice' ? 'choice' : null
  const stem = asString(raw.stem).trim()
  if (!type || !stem) return null

  const difficulty: QuizDifficulty =
    raw.difficulty === 'basic' || raw.difficulty === 'intermediate' || raw.difficulty === 'challenge'
      ? raw.difficulty
      : params.difficulty

  const modelKId = asString(raw.knowledgeId).trim()
  const modelKName = asString(raw.knowledgeName).trim()
  const target =
    params.targets.find((item) => item.id === modelKId) ??
    (modelKName ? params.targets.find((item) => item.name === modelKName) : undefined)
  if (!target) return null

  const explanation = asString(raw.explanation).trim()

  if (type === 'choice') {
    const options = Array.isArray(raw.options)
      ? raw.options.map((item) => asString(item)).filter((item) => item.length > 0)
      : []
    if (options.length < 2) return null
    let answerIdx = -1
    if (typeof raw.answer === 'number' && Number.isInteger(raw.answer)) {
      answerIdx = raw.answer
    } else if (typeof raw.answer === 'string' && /^\d+$/.test(raw.answer.trim())) {
      answerIdx = parseInt(raw.answer.trim(), 10)
    } else if (typeof raw.answer === 'string' && raw.answer.trim()) {
      const idx = options.findIndex((option) => option.trim() === raw.answer)
      if (idx >= 0) answerIdx = idx
    }
    if (answerIdx < 0 || answerIdx >= options.length) return null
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

  const referenceAnswer = asString(raw.referenceAnswer).trim() || explanation
  if (!referenceAnswer) return null
  const hint = asString(raw.hint).trim()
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
 * 自适应出题：DeepSeek 已配置且启用时实时生成，否则走演示题库。
 * 解析失败、题量不足或知识点超纲时平滑降级，不向上抛错。
 */
export async function generateAdaptiveQuiz(
  params: AdaptiveQuizParams,
  deepseekConfig: ModelConfig,
): Promise<AdaptiveQuizResult> {
  const quota = quotaOfPreset(params.typePreset)
  if (isModelConfigured(deepseekConfig) && params.targets.length > 0) {
    try {
      const raw = await chatDeepSeek(
        deepseekConfig,
        [{ role: 'user', content: buildAdaptiveQuizPrompt(params) }],
        { temperature: 0.7, maxTokens: 4096 },
      )
      const parsed = extractJSON(raw)
      const arrRaw = Array.isArray(parsed)
        ? parsed
        : (parsed as { questions?: unknown })?.questions
      const arr: unknown[] = Array.isArray(arrRaw) ? arrRaw : []
      const questions: QuizQuestion[] = []
      for (const item of arr) {
        const question = normalizeAdaptiveQuestion(item as RawAdaptiveQuestion, params)
        if (question) questions.push(question)
      }
      const choiceCount = questions.filter((item) => item.type === 'choice').length
      const subjectiveCount = questions.filter((item) => item.type === 'subjective').length
      if (choiceCount < quota.choice || subjectiveCount < quota.subjective) {
        throw new Error(
          `有效题目数量不足（选择 ${choiceCount} 道 / 主观 ${subjectiveCount} 道）`,
        )
      }
      const ordered = [
        ...questions.filter((item) => item.type === 'choice').slice(0, quota.choice),
        ...questions.filter((item) => item.type === 'subjective').slice(0, quota.subjective),
      ]
      return { questions: ordered, source: 'deepseek' }
    } catch (err) {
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
  return { questions, source: 'demo' }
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
  }
  const scoreRaw = Number(obj.score)
  const score = Number.isFinite(scoreRaw) ? Math.max(0, Math.min(100, Math.round(scoreRaw))) : NaN
  const stepsRaw = Array.isArray(obj.recognizedSteps) ? obj.recognizedSteps : []
  const recognizedSteps: HandwritingStepFeedback[] = []
  for (const value of stepsRaw) {
    const item = value as { step?: unknown; status?: unknown; comment?: unknown }
    const step = asString(item.step).trim()
    const comment = asString(item.comment).trim()
    if (!step || !comment) continue
    recognizedSteps.push({ step, status: normalizeStepStatus(item.status), comment })
    if (recognizedSteps.length >= 12) break
  }
  const errorSummary = asString(obj.errorSummary).trim()
  const standardSolution = asString(obj.standardSolution).trim()
  if (
    !Number.isFinite(score) ||
    recognizedSteps.length === 0 ||
    !errorSummary ||
    !standardSolution
  ) {
    throw new Error('返回 JSON 缺少 score / recognizedSteps / errorSummary / standardSolution')
  }
  return {
    isCorrect: obj.isCorrect === true,
    score,
    recognizedSteps,
    errorSummary,
    standardSolution,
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
    '5. standardSolution：标准推导过程，公式用 $...$ 或 $$...$$。',
    '注意：JSON 字符串中的单个反斜杠需转义为两个反斜杠（如 \\int 应写为 \\\\int）。',
    '严格只返回 JSON，不要输出 JSON 之外的任何文字：',
    '{"isCorrect":false,"score":65,"recognizedSteps":[{"step":"$...$","status":"correct","comment":"点评"}],"errorSummary":"错因总结","standardSolution":"标准推导"}',
  ].join('\n')
}

/**
 * 手写稿逐行批改。
 * - Qwen-VL 已配置且未强制演示 → 实时识图逐行批改；
 * - 未配置 Key、开启视觉演示或请求失败 → 与题目强匹配的高保真 Mock。
 */
export async function gradeHandwritingAnswer(
  params: HandwritingGradeParams,
  qwenConfig: ModelConfig,
  forceDemo = false,
): Promise<HandwritingGradeResult> {
  if (!forceDemo && isModelConfigured(qwenConfig)) {
    try {
      const raw = await callQwenVision(
        qwenConfig,
        params.imageDataUrl,
        buildHandwritingGradePrompt(params),
      )
      return normalizeGradeResult(extractJSON(raw))
    } catch (err) {
      console.warn('[gradeHandwritingAnswer] Qwen-VL 批改失败，降级为视觉演示模式：', err)
    }
  }
  return getDemoHandwritingGrade(params.question, params.subjectId, params.direction)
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

  if (isModelConfigured(deepseekConfig)) {
    try {
      const raw = await chatDeepSeek(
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
              '4. errorSummary：错因总结或改进建议；5. standardSolution：标准答案要点。',
              '注意：JSON 字符串中的单个反斜杠需转义为两个反斜杠（如 \\int 应写为 \\\\int）。',
              '严格只返回 JSON：{"isCorrect":false,"score":65,"recognizedSteps":[{"step":"要点","status":"correct","comment":"点评"}],"errorSummary":"总结","standardSolution":"标准答案"}',
            ].join('\n'),
          },
        ],
        { temperature: 0.2, maxTokens: 2048 },
      )
      return normalizeGradeResult(extractJSON(raw))
    } catch (err) {
      console.warn('[gradeTextSubjectiveAnswer] DeepSeek 批改失败，降级为本地演示批改：', err)
    }
  }

  const ratio = textOverlapRatio(answer, params.question.referenceAnswer)
  const isCorrect = ratio >= 0.45
  const score = Math.max(45, Math.min(95, Math.round(50 + ratio * 45)))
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
    isDemo: true,
  }
}
