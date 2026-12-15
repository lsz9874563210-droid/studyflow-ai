/**
 * 全闭环 B 站网课推荐组件（V1.2.4）。
 * 克制、轻量、极简浅色风格，清晰标明免费直达 B 站学习且不消耗 AI 额度。
 * 只做展示与官方外链 / 站内跳转，不抓取任何音视频流与字幕。
 */
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ExternalLink, Play, Video } from 'lucide-react'
import { recommendBilibiliForKnowledge } from '@/data/bilibiliCourses'
import type { BilibiliRecommendation } from '@/data/bilibiliCourses'
import { useApp } from '@/store/appContext'
import type { EnglishDirection, ErrorType, SubjectId } from '@/types/study'

export interface BilibiliRecommendProps {
  subjectId: SubjectId
  direction?: EnglishDirection
  /** 当前知识点名称 */
  knowledgeName: string
  /** 所属章节名称（用于优先命中同章节已存视频） */
  chapterTitle?: string
  /** 学生确认的 6 大错因，用于生成对症检索 */
  errorType?: ErrorType
  /** 展示条数上限，默认 2 条 */
  limit?: number
  /** 紧凑模式：错题卡 / 答题卡内联使用 */
  compact?: boolean
  /** 知识地图抽屉：跳转课堂总结页导入 B 站视频 */
  onImportVideo?: () => void
  className?: string
}

export function BilibiliRecommend({
  subjectId,
  direction,
  knowledgeName,
  chapterTitle,
  errorType,
  limit = 2,
  compact = false,
  onImportVideo,
  className,
}: BilibiliRecommendProps) {
  const { getLectureNotes } = useApp()
  const savedNotes = useMemo(
    () => getLectureNotes(subjectId, direction),
    [getLectureNotes, subjectId, direction],
  )
  const items = useMemo(
    () =>
      recommendBilibiliForKnowledge({
        subjectId,
        direction,
        knowledgeName,
        chapterTitle,
        errorType,
        savedNotes,
      }).slice(0, Math.max(1, limit)),
    [subjectId, direction, knowledgeName, chapterTitle, errorType, savedNotes, limit],
  )

  if (items.length === 0) return null

  const renderItem = (item: BilibiliRecommendation) => {
    const isSaved = item.kind === 'saved' && item.playPath
    const content = (
      <>
        {isSaved ? (
          <Play size={11} className="mt-0.5 shrink-0" />
        ) : (
          <ExternalLink size={11} className="mt-0.5 shrink-0" />
        )}
        <span className="min-w-0">
          <span className="block truncate">{item.title}</span>
          {!compact && <span className="mt-0.5 block text-[11px] text-text-subtle">{item.reason}</span>}
        </span>
      </>
    )
    return (
      <li key={item.id}>
        {isSaved ? (
          <Link
            to={item.playPath as string}
            className="inline-flex w-full items-start gap-1.5 text-xs text-accent hover:underline"
          >
            {content}
          </Link>
        ) : (
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex w-full items-start gap-1.5 text-xs text-accent hover:underline"
          >
            {content}
          </a>
        )}
      </li>
    )
  }

  if (compact) {
    return (
      <div
        className={`rounded-md border border-border bg-surface-2/40 px-3 py-2 ${className ?? ''}`}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-text-subtle">
          <Video size={12} />
          <span>看对应 B 站讲解</span>
          <span className="text-success">免费直达 · 不消耗 AI 额度</span>
        </div>
        <ul className="mt-1 space-y-1">{items.map(renderItem)}</ul>
      </div>
    )
  }

  return (
    <div className={`rounded-lg border border-border bg-surface-2/40 px-3 py-3 ${className ?? ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-sm font-medium text-text">
          <Video size={14} className="text-accent" /> 配套 B 站网课推荐
        </div>
        <span className="chip bg-success-soft text-success">免费直达 B 站学习 · 不消耗 AI 额度</span>
      </div>
      <ul className="mt-2 space-y-1.5">{items.map(renderItem)}</ul>
      {onImportVideo && (
        <button
          type="button"
          onClick={onImportVideo}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
        >
          导入 B 站视频边看边记 <ArrowRight size={12} />
        </button>
      )}
    </div>
  )
}
