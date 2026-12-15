/**
 * 纯前端 B 站链接解析与时间戳工具（零外部依赖、0 AI 额度）。
 * 合规红线：
 * - 只做文本解析与官方外链拼装，绝不爬取音视频流 / 字幕接口，绝不绕过登录态或防盗链；
 * - 不引入任何第三方视频下载 / 解析库；
 * - 任何非法输入都返回温和中文提示，不抛未捕获异常。
 */
import type { BilibiliVideoRef, EnglishDirection, SubjectId } from '@/types/study'

/** 标准 BV 号：BV + 10 位字母数字 */
const BV_PATTERN = /BV[0-9A-Za-z]{10}/i
/** B 站短链域名（无法在前端还原出 BV 号） */
const SHORT_LINK_PATTERN = /(?:b23\.tv|bili2233\.cn)/i
/** 分享文案中的标题包裹符与标题正则（避免源码里写死字面量） */
const TITLE_PATTERN = /\u3010([^\u3011]{1,80})\u3011/
/** 直角引号与中文引号（标题清洗用） */
const QUOTE_PATTERN = /[\u300c\u300d\u201c\u201d]/g

export interface ParsedBilibiliInput {
  ok: boolean
  video?: BilibiliVideoRef
  /** 解析失败时的温和中文提示 */
  error?: string
}

export interface BilibiliVideoInput {
  bvid: string
  page?: number
  startSeconds?: number
  title?: string
}

function clampPage(value?: number): number {
  const page = Math.floor(Number(value) || 1)
  if (!Number.isFinite(page) || page < 1) return 1
  return Math.min(page, 9999)
}

function clampSeconds(value?: number): number | undefined {
  const seconds = Math.floor(Number(value))
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined
  return Math.min(seconds, 86399)
}

/** 统一 BV 前缀大小写（其余 10 位保持原样，BV 号区分大小写） */
function normalizeBvid(bvid: string): string {
  return bvid.replace(/^bv/i, 'BV')
}

/** 依据 BV 号与分集 / 起始时间生成规范化引用，格式非法时返回 null */
export function buildBilibiliVideoRef(input: BilibiliVideoInput): BilibiliVideoRef | null {
  const raw = String(input.bvid ?? '').trim()
  const matched = raw.match(/^BV[0-9A-Za-z]{10}$/i)
  if (!matched) return null
  const bvid = normalizeBvid(matched[0])
  const page = clampPage(input.page)
  const startSeconds = clampSeconds(input.startSeconds)
  const title = String(input.title ?? '').trim().slice(0, 80) || undefined
  const pageUrl = `https://www.bilibili.com/video/${bvid}?p=${page}`
  const embedBase = `https://player.bilibili.com/player.html?bvid=${bvid}&page=${page}&high_quality=1&danmaku=0&autoplay=0`
  const video: BilibiliVideoRef = {
    bvid,
    page,
    url: startSeconds ? `${pageUrl}&t=${startSeconds}` : pageUrl,
    embedUrl: startSeconds ? `${embedBase}&t=${startSeconds}` : embedBase,
  }
  if (startSeconds) video.startSeconds = startSeconds
  if (title) video.title = title
  return video
}

/** 从分享文案中提取参考标题并清洗引号包裹符 */
function extractShareTitle(text: string): string | undefined {
  const matched = text.match(TITLE_PATTERN)
  if (!matched) return undefined
  const cleaned = matched[1].replace(QUOTE_PATTERN, '').trim()
  return cleaned || undefined
}

/**
 * 解析用户粘贴的任意内容：完整链接 / 移动端链接 / App 分享文案 / 纯 BV 号。
 * 支持 ?p=2&t=125 形式的分集与起始时间。
 */
export function parseBilibiliInput(raw: string): ParsedBilibiliInput {
  const text = String(raw ?? '').trim()
  if (!text) {
    return { ok: false, error: '请粘贴 B 站视频链接、App 分享文案或纯 BV 号后再加载。' }
  }
  if (SHORT_LINK_PATTERN.test(text)) {
    return {
      ok: false,
      error:
        '检测到 B 站短链，请先在浏览器打开后复制地址栏中的完整 bilibili.com/video/BV... 链接（或直接粘贴 BV 号）',
    }
  }

  const bvMatched = text.match(BV_PATTERN)
  if (!bvMatched) {
    return {
      ok: false,
      error:
        '没有识别到有效的 B 站视频号，请粘贴形如 https://www.bilibili.com/video/BV1xx411c7mD 的链接，或直接粘贴 BV 号。',
    }
  }

  const pageMatched = text.match(/[?&]p=(\d+)/i)
  const timeMatched = text.match(/[?&](?:t|start)=(\d+)/i)
  const video = buildBilibiliVideoRef({
    bvid: bvMatched[0],
    page: pageMatched ? Number(pageMatched[1]) : 1,
    startSeconds: timeMatched ? Number(timeMatched[1]) : undefined,
    title: extractShareTitle(text),
  })
  if (!video) {
    return { ok: false, error: 'BV 号格式不正确，请确认是 BV 开头加 10 位字母数字。' }
  }
  return { ok: true, video }
}

/** 生成标准安全的 B 站站内搜索直达链接（永不死链） */
export function buildBilibiliSearchUrl(keyword: string): string {
  const text = String(keyword ?? '').trim() || '大学 公开课'
  return `https://search.bilibili.com/all?keyword=${encodeURIComponent(text)}&order=totalrank`
}

/**
 * 生成课堂总结页的站内直达路径（打开即可恢复播放器与章节）。
 * 仅使用 B 站官方外链嵌入地址，不涉及任何流媒体抓取。
 */
export function buildBilibiliLecturePath(
  video: BilibiliVideoRef,
  options?: {
    chapterTitle?: string
    subjectId?: SubjectId
    direction?: EnglishDirection
  },
): string {
  const params = new URLSearchParams()
  params.set('tab', 'lecture')
  params.set('bvid', video.bvid)
  params.set('p', String(video.page))
  if (video.startSeconds) params.set('t', String(video.startSeconds))
  if (options?.chapterTitle) params.set('chapter', options.chapterTitle)
  if (options?.subjectId) params.set('subject', options.subjectId)
  if (options?.direction) params.set('direction', options.direction)
  return `/mistakes?${params.toString()}`
}

/**
 * 解析时间戳文本：支持 125（秒）、05:20（分:秒）、1:02:15（时:分:秒）。
 * 非法格式返回 null。
 */
export function parseTimestampText(text: string): number | null {
  const trimmed = String(text ?? '').trim()
  if (!trimmed) return null
  if (/^\d{1,6}$/.test(trimmed)) return Number(trimmed)

  const parts = trimmed.split(':')
  if (parts.length === 2) {
    const [minute, second] = parts
    if (!/^\d{1,3}$/.test(minute) || !/^\d{1,2}$/.test(second)) return null
    const m = Number(minute)
    const s = Number(second)
    if (s >= 60) return null
    return m * 60 + s
  }
  if (parts.length === 3) {
    const [hour, minute, second] = parts
    if (!/^\d{1,2}$/.test(hour) || !/^\d{1,2}$/.test(minute) || !/^\d{1,2}$/.test(second)) {
      return null
    }
    const h = Number(hour)
    const m = Number(minute)
    const s = Number(second)
    if (m >= 60 || s >= 60) return null
    return h * 3600 + m * 60 + s
  }
  return null
}

/** 秒数格式化为 mm:ss 或 h:mm:ss（用于笔记时间点标记） */
export function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/**
 * 校验并规范化快照 / 云端传入的视频引用：
 * 旧快照没有该字段时返回 undefined，结构非法时丢弃，避免脏链接进入播放器。
 */
export function sanitizeBilibiliVideoRef(value: unknown): BilibiliVideoRef | undefined {
  if (!value || typeof value !== 'object') return undefined
  const source = value as Partial<BilibiliVideoRef>
  if (typeof source.bvid !== 'string') return undefined
  return (
    buildBilibiliVideoRef({
      bvid: source.bvid,
      page: Number(source.page) || 1,
      startSeconds: Number(source.startSeconds) || undefined,
      title: typeof source.title === 'string' ? source.title : undefined,
    }) ?? undefined
  )
}
