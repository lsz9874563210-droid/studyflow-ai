/**
 * V1.2 模块 A：个人轻量知识掌握地图。
 * 无重型图谱依赖：按章节渲染知识点矩阵，五态着色，点击弹出详情抽屉，
 * 可一键发起针对薄弱 / 任意知识点的专项练习。
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight, Lock, Target, X } from 'lucide-react'
import { getChapters } from '@/data/curriculum'
import { MASTERY_LEVEL_LABELS } from '@/types/study'
import type { EnglishDirection, KnowledgeNode, MasteryLevel, SubjectId } from '@/types/study'
import { useApp } from '@/store/appContext'
import { buildLearnerProfile } from '@/lib/learnerProfile'
import { ERROR_TYPE_CONFIG, errorTypeLabel } from '@/lib/errorTypes'
import { MathText } from '@/components/Math'
import { BilibiliRecommend } from '@/components/BilibiliRecommend'

const LEVEL_STYLE: Record<MasteryLevel, string> = {
  unassessed: 'bg-surface-2 text-text-muted',
  evaluating: 'bg-info-soft text-info',
  weak: 'bg-danger-soft text-danger',
  basic: 'bg-accent-soft text-accent',
  mastered: 'bg-success-soft text-success',
}

const LEVEL_DOT: Record<MasteryLevel, string> = {
  unassessed: 'bg-text-muted',
  evaluating: 'bg-info',
  weak: 'bg-danger',
  basic: 'bg-accent',
  mastered: 'bg-success',
}

function fmtRelative(iso?: string): string {
  if (!iso) return '—'
  const diff = Date.now() - new Date(iso).getTime()
  const day = 86400000
  if (diff < 0) {
    const ahead = Math.ceil(-diff / day)
    return ahead === 0 ? '今天' : `${ahead} 天后`
  }
  const days = Math.floor(diff / day)
  if (days === 0) return '今天'
  if (days === 1) return '昨天'
  if (days < 30) return `${days} 天前`
  return new Date(iso).toLocaleDateString('zh-CN')
}

export interface KnowledgeMapProps {
  subjectId: SubjectId
  direction?: EnglishDirection
  /** 点击节点详情抽屉中的“专项练习”时回调，由父页面导航到出题考考我 */
  onPracticeNode?: (node: KnowledgeNode) => void
  /** 紧凑模式（用于嵌入学科诊断页，只展示矩阵与抽屉，不展示画像摘要条） */
  compact?: boolean
}

export function KnowledgeMap({ subjectId, direction, onPracticeNode, compact }: KnowledgeMapProps) {
  const { getKnowledgeNodes, getAttempts, getMistakes } = useApp()
  const navigate = useNavigate()
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const chapters = useMemo(() => getChapters(subjectId, direction), [subjectId, direction])
  const nodes = useMemo(
    () => getKnowledgeNodes(subjectId, direction),
    [getKnowledgeNodes, subjectId, direction],
  )
  const attempts = useMemo(
    () => getAttempts(subjectId, direction),
    [getAttempts, subjectId, direction],
  )
  const mistakes = useMemo(
    () => getMistakes(subjectId, direction),
    [getMistakes, subjectId, direction],
  )
  const profile = useMemo(
    () => buildLearnerProfile({ attempts, mistakes, nodes }),
    [attempts, mistakes, nodes],
  )

  const nodeById = useMemo(() => {
    const map = new Map<string, KnowledgeNode>()
    for (const node of nodes) map.set(node.id, node)
    return map
  }, [nodes])

  const chapterTitleById = useMemo(() => {
    const map = new Map<string, string>()
    for (const chapter of chapters) map.set(chapter.id, chapter.title)
    return map
  }, [chapters])

  const selected = selectedId ? nodeById.get(selectedId) ?? null : null

  // ESC 关闭抽屉
  useEffect(() => {
    if (!selectedId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedId(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedId])

  const learnedCount = nodes.filter((n) => n.isLearned).length

  // 选中节点的相关作答与错题
  const nodeAttempts = useMemo(() => {
    if (!selected) return []
    return attempts
      .filter((a) => a.knowledgeId === selected.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 5)
  }, [selected, attempts])

  const nodeMistakes = useMemo(() => {
    if (!selected) return []
    return mistakes.filter((m) => m.knowledgeIds.includes(selected.id)).slice(0, 3)
  }, [selected, mistakes])

  const nodeErrorCounts = useMemo(() => {
    if (!selected) return [] as { label: string; count: number }[]
    const counts: Record<string, number> = {}
    for (const a of attempts) {
      if (a.knowledgeId !== selected.id || a.correct || !a.errorType) continue
      counts[a.errorType] = (counts[a.errorType] ?? 0) + 1
    }
    for (const m of mistakes) {
      if (!m.knowledgeIds.includes(selected.id) || !m.errorType) continue
      counts[m.errorType] = (counts[m.errorType] ?? 0) + 1
    }
    return Object.entries(counts)
      .map(([key, count]) => ({ label: errorTypeLabel(key), count }))
      .sort((a, b) => b.count - a.count)
  }, [selected, attempts, mistakes])

  const weakestNode = useMemo(() => {
    const learned = nodes.filter((n) => n.isLearned)
    if (learned.length === 0) return null
    return learned
      .slice()
      .sort((a, b) => (a.masteryScore ?? 0) - (b.masteryScore ?? 0))[0]
  }, [nodes])

  return (
    <div className="space-y-4">
      {!compact && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
          <span>
            已学 <b className="text-text">{learnedCount}</b> / {nodes.length} 个知识点
          </span>
          <span>
            平均掌握 <b className="text-text">{profile.avgLearnedMastery}</b> 分
          </span>
          <span>
            薄弱点 <b className="text-text">{profile.weakCount}</b> 个
          </span>
          {profile.topErrorTypes[0] && (
            <span>
              高频错因：
              <b className="text-text">{ERROR_TYPE_CONFIG[profile.topErrorTypes[0]].label}</b>
            </span>
          )}
          {weakestNode && (
            <button
              type="button"
              onClick={() => onPracticeNode?.(weakestNode)}
              className="ml-auto inline-flex items-center gap-1 rounded-lg bg-text px-3 py-1.5 text-xs font-medium text-surface transition hover:opacity-90"
            >
              <Target className="h-3.5 w-3.5" />
              针对最薄弱点专项练习
            </button>
          )}
        </div>
      )}

      {/* 五态图例 */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
        {(Object.keys(LEVEL_STYLE) as MasteryLevel[]).map((level) => (
          <span key={level} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${LEVEL_DOT[level]}`} />
            {MASTERY_LEVEL_LABELS[level]}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border border-border bg-transparent" />
          未学（灰显）
        </span>
      </div>

      {/* 章节 × 知识点矩阵 */}
      <div className="space-y-3">
        {chapters.map((chapter) => (
          <div key={chapter.id} className="rounded-xl border border-border bg-surface p-3">
            <div className="mb-2 text-sm font-medium text-text">{chapter.title}</div>
            <div className="flex flex-wrap gap-2">
              {chapter.knowledge.map((knowledge) => {
                const node = nodeById.get(knowledge.id)
                const level = node?.masteryLevel ?? 'unassessed'
                const learned = node?.isLearned ?? false
                return (
                  <button
                    key={knowledge.id}
                    type="button"
                    onClick={() => setSelectedId(knowledge.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                      learned
                        ? `${LEVEL_STYLE[level]} border-transparent hover:opacity-80`
                        : 'border-border bg-transparent text-text-muted opacity-60 hover:opacity-90'
                    }`}
                    title={knowledge.name}
                  >
                    <span className={`h-2 w-2 rounded-full ${learned ? LEVEL_DOT[level] : ''}`} />
                    <span className="max-w-[10rem] truncate">{knowledge.name}</span>
                    {!learned && <Lock className="h-3 w-3 shrink-0" />}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      {/* 节点详情抽屉 */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/30"
          onClick={() => setSelectedId(null)}
        >
          <div
            className="flex h-full w-full max-w-md flex-col bg-surface shadow-xl sm:max-w-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-border px-5 py-4">
              <div>
                <div className="text-xs text-text-muted">{chapterTitleById.get(selected.chapterId) ?? '未分章'}</div>
                <div className="mt-0.5 text-base font-semibold text-text">{selected.name}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="rounded-lg p-1 text-text-muted hover:bg-surface-2"
                aria-label="关闭"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {selected.isLearned ? (
                <>
                  <div className="flex items-center gap-3">
                    <div
                      className={`inline-flex h-12 w-12 items-center justify-center rounded-xl text-lg font-semibold ${LEVEL_STYLE[selected.masteryLevel ?? 'unassessed']}`}
                    >
                      {selected.masteryScore ?? 0}
                    </div>
                    <div className="text-sm">
                      <div className="font-medium text-text">
                        {MASTERY_LEVEL_LABELS[selected.masteryLevel ?? 'unassessed']} · {selected.masteryScore ?? 0} 分
                      </div>
                      <div className="text-text-muted">
                        已积累 {selected.evidenceCount} 次有效作答
                      </div>
                    </div>
                  </div>

                  {selected.masteryBasis && (
                    <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs leading-relaxed text-text-muted">
                      {selected.masteryBasis}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-surface-2 px-2.5 py-1 text-text-muted">
                      下次复习：{fmtRelative(selected.nextReviewAt)}
                    </span>
                    {nodeErrorCounts.length > 0 &&
                      nodeErrorCounts.slice(0, 2).map((item) => (
                        <span
                          key={item.label}
                          className="rounded-full bg-danger-soft px-2.5 py-1 text-danger"
                        >
                          高频错因：{item.label} × {item.count}
                        </span>
                      ))}
                  </div>

                  {nodeAttempts.length > 0 && (
                    <div>
                      <div className="mb-1.5 text-xs font-medium text-text-subtle">最近作答</div>
                      <ul className="space-y-1.5">
                        {nodeAttempts.map((a) => (
                          <li
                            key={a.attemptId}
                            className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-xs"
                          >
                            <span className={a.correct ? 'text-success' : 'text-danger'}>
                              {a.correct ? '答对' : '答错'} · {a.difficulty}
                              {a.usedHint ? ' · 用了提示' : ''}
                            </span>
                            <span className="text-text-muted">{fmtRelative(a.createdAt)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {nodeMistakes.length > 0 && (
                    <div>
                      <div className="mb-1.5 text-xs font-medium text-text-subtle">关联错题</div>
                      <ul className="space-y-1.5">
                        {nodeMistakes.map((m) => (
                          <li
                            key={m.id}
                            className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-text-muted"
                          >
                            <MathText text={m.recognizedLatex.slice(0, 60)} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {onPracticeNode && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(null)
                        onPracticeNode(selected)
                      }}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-text px-4 py-2.5 text-sm font-medium text-surface transition hover:opacity-90"
                    >
                      <Target className="h-4 w-4" />
                      针对这个知识点专项练习
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  )}
                </>
              ) : (
                <div className="py-10 text-center text-sm text-text-muted">
                  <Lock className="mx-auto mb-2 h-8 w-8 opacity-60" />
                  这个知识点还没学到，先按课表推进到这里吧。
                </div>
              )}

              {/* V1.2.4：配套 B 站网课推荐（优先已存同章节视频，其次精准站内检索） */}
              <BilibiliRecommend
                subjectId={subjectId}
                direction={direction}
                knowledgeName={selected.name}
                chapterTitle={chapterTitleById.get(selected.chapterId)}
                onImportVideo={() => {
                  const chapterTitle = chapterTitleById.get(selected.chapterId)
                  const params = new URLSearchParams({ tab: 'lecture', subject: subjectId })
                  if (direction) params.set('direction', direction)
                  if (chapterTitle) params.set('chapter', chapterTitle)
                  setSelectedId(null)
                  navigate(`/mistakes?${params.toString()}`)
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
