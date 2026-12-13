/**
 * 纯文本字幕 / 讲义清洗工具：
 * 解析 .srt / .txt / .md，剥离字幕序号与时间轴，合并为干净课堂文本，并做长度保护。
 */

export const MAX_LECTURE_CHARS = 12000

export const SUPPORTED_TEXT_ACCEPT = '.srt,.txt,.md,text/plain'

export interface CleanedSubtitle {
  /** 清洗后的纯文本 */
  text: string
  /** 原文是否因超长被截断 */
  truncated: boolean
  /** 清洗前的字符数 */
  originalLength: number
}

const TIMESTAMP_RE =
  /^\d{1,2}:\d{2}(?::\d{2})?[,.]\d{1,3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[,.]\d{1,3}/

/** 清洗字幕 / 讲义文本：去序号、去时间轴、去标签、去连续重复行，并做长度保护 */
export function cleanSubtitle(raw: string, maxChars = MAX_LECTURE_CHARS): CleanedSubtitle {
  const originalLength = raw.length
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/<[^>]+>/g, '').trim())

  const kept: string[] = []
  for (const line of lines) {
    if (!line) continue
    if (/^WEBVTT/i.test(line)) continue
    if (/^\d+$/.test(line)) continue
    if (TIMESTAMP_RE.test(line)) continue
    if (kept.length > 0 && kept[kept.length - 1] === line) continue
    kept.push(line)
  }

  const merged = kept.join('\n')
  const truncated = merged.length > maxChars
  return {
    text: truncated ? merged.slice(0, maxChars) : merged,
    truncated,
    originalLength,
  }
}

/** 读取用户选择的纯文本文件（不解析 PDF） */
export async function readSubtitleFile(file: File): Promise<string> {
  const name = file.name.toLowerCase()
  const isText =
    name.endsWith('.srt') ||
    name.endsWith('.txt') ||
    name.endsWith('.md') ||
    file.type === 'text/plain' ||
    file.type === 'text/markdown'
  if (!isText) {
    throw new Error('仅支持 .srt / .txt / .md 纯文本字幕或讲义，不解析 PDF。')
  }
  return file.text()
}
