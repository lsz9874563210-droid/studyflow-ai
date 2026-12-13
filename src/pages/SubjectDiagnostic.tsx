import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileQuestion,
  GraduationCap,
  Loader2,
  RotateCcw,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-react'
import { CURRICULUM_LIST, getChapters } from '@/data/curriculum'
import { MathText } from '@/components/Math'
import { KnowledgeMap } from '@/components/KnowledgeMap'
import { QuotaCostHint } from '@/components/QuotaHint'
import { getPublicQuotaSnapshot } from '@/lib/publicQuota'
import { useApp } from '@/store/appContext'
import {
  buildDiagnosticReport,
  buildMasteryFromDiagnostic,
  gradeQuestion,
  resolveLearnedKnowledgeIds,
  type DiagnosticQuizParams,
} from '@/lib/diagnostic'
import { computeOverallMastery, filterWeakNodes } from '@/lib/mastery'
import { genId } from '@/data/defaults'
import { recheckQuizQuestion } from '@/services/aiClient'
import type { ActiveDiagnosticDraft } from '@/lib/storage'
import {
  DISPUTE_REASON_LABELS,
  ENGLISH_DIRECTION_LABELS,
  GOAL_LABELS,
  GRADE_LABELS,
  SUBJECT_LABELS,
} from '@/types/study'
import type {
  DiagnosticQuestion,
  DiagnosticResult,
  DisputeReason,
  EnglishDirection,
  GoalLevel,
  GradeLevel,
  KnowledgeNode,
  SubjectId,
} from '@/types/study'

const STEPS = [
  { n: 1, label: '选择学科' },
  { n: 2, label: '年级调研' },
  { n: 3, label: '勾选进度' },
  { n: 4, label: '测评报告' },
] as const

const GRADE_GROUPS: { label: string; options: GradeLevel[] }[] = [
  { label: '本科', options: ['undergrad_1', 'undergrad_2', 'undergrad_3', 'undergrad_4'] },
  { label: '研究生', options: ['grad_1', 'grad_2', 'grad_3'] },
]

const MINUTE_OPTIONS = [30, 60, 90, 120]

/** 三大学科封面微插画（纯装饰，位于卡片顶部浅色横幅） */
const SUBJECT_COVERS: Record<SubjectId, string> = {
  finance: './assets/cover-finance.jpg',
  advanced_math: './assets/cover-math.jpg',
  english: './assets/cover-english.jpg',
}

export function SubjectDiagnostic() {
  const {
    activeAccount,
    updateActiveAccount,
    getProgress,
    saveProgress,
    getLatestDiagnostic,
    saveDiagnosticResult,
    diagnosticDrafts,
    getDiagnosticDraft,
    saveDiagnosticDraft,
    clearDiagnosticDraft,
    getPendingJob,
    dismissPendingJob,
    startDiagnosticQuiz,
  } = useApp()
  const navigate = useNavigate()

  const latestDraft = useMemo(() => {
    return (
      Object.values(diagnosticDrafts)
        .filter((item) => item.accountId === activeAccount.id)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null
    )
  }, [diagnosticDrafts, activeAccount.id])

  const [subjectId, setSubjectId] = useState<SubjectId>(
    () => latestDraft?.subjectId ?? 'advanced_math',
  )
  const [direction, setDirection] = useState<EnglishDirection>(
    () => latestDraft?.direction ?? 'cet4',
  )
  const [result, setResult] = useState<DiagnosticResult | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [confirmRestart, setConfirmRestart] = useState(false)

  /** 英语学科才使用子方向，其他学科统一为 undefined */
  const effDirection = subjectId === 'english' ? direction : undefined

  const savedDraft = getDiagnosticDraft(subjectId, effDirection)
  const pendingJob = getPendingJob('diagnostic', subjectId, effDirection)
  const loading = pendingJob?.status === 'running'

  const chapters = useMemo(() => getChapters(subjectId, effDirection), [subjectId, effDirection])
  const latest = getLatestDiagnostic(subjectId, effDirection)

  const draft: ActiveDiagnosticDraft = savedDraft ?? {
    accountId: activeAccount.id,
    subjectId,
    direction: effDirection,
    step: 1,
    survey: {
      grade: activeAccount.grade,
      goal: 'proficient',
      dailyMinutes: 60,
      painPoint: '',
    },
    currentChapterId: getProgress(subjectId, effDirection)?.currentChapterId ?? null,
    questions: null,
    source: null,
    fallbackReason: null,
    updatedAt: new Date().toISOString(),
  }

  const step = draft.step
  const quiz = draft.questions
  const reportResult = result ?? draft.result ?? null
  const currentChapterId = draft.currentChapterId
  // V1.2：精确到知识点的已学范围。草稿无精确列表时，按旧 currentChapterId 展开（旧账号 / 旧快照兼容）。
  const selectedIds = useMemo<Set<string>>(() => {
    if (draft.learnedKnowledgeIds && draft.learnedKnowledgeIds.length > 0) {
      return new Set(draft.learnedKnowledgeIds)
    }
    return new Set(
      resolveLearnedKnowledgeIds(subjectId, effDirection, getProgress(subjectId, effDirection)),
    )
  }, [draft.learnedKnowledgeIds, subjectId, effDirection, getProgress])
  const anchorId = draft.teacherStoppedKnowledgeId
  const totalCount = chapters.reduce((sum, chapter) => sum + chapter.knowledge.length, 0)
  const learnedCount = selectedIds.size
  // 已选知识点涉及的章节（诊断出题的章节上下文）
  const learnedChapters = useMemo(
    () => chapters.filter((chapter) => chapter.knowledge.some((k) => selectedIds.has(k.id))),
    [chapters, selectedIds],
  )
  const currentChapter = useMemo(() => {
    if (anchorId) {
      const ch = chapters.find((c) => c.knowledge.some((k) => k.id === anchorId))
      if (ch) return ch
    }
    let best: (typeof chapters)[number] | null = null
    let bestOrder = -1
    for (const chapter of chapters) {
      for (const k of chapter.knowledge) {
        if (selectedIds.has(k.id) && chapter.order > bestOrder) {
          bestOrder = chapter.order
          best = chapter
        }
      }
    }
    return best ?? chapters.find((c) => c.id === currentChapterId) ?? null
  }, [chapters, anchorId, selectedIds, currentChapterId])

  function persist(patch: Partial<ActiveDiagnosticDraft>) {
    saveDiagnosticDraft({ ...draft, ...patch, updatedAt: new Date().toISOString() })
  }

  function setStep(next: 1 | 2 | 3 | 4) {
    persist({ step: next })
  }

  /** 切换学科时回填该学科已保存的进度；英语学科沿用当前子方向 */
  function selectSubject(id: SubjectId) {
    const dir = id === 'english' ? direction : undefined
    setSubjectId(id)
    setResult(null)
    setLoadError(null)
    const progress = getProgress(id, dir)
    if (progress?.currentChapterId && !getDiagnosticDraft(id, dir)) {
      saveDiagnosticDraft({
        accountId: activeAccount.id,
        subjectId: id,
        direction: dir,
        step: 1,
        survey: {
          grade: activeAccount.grade,
          goal: 'proficient',
          dailyMinutes: 60,
          painPoint: '',
        },
        currentChapterId: progress.currentChapterId,
        questions: null,
        source: null,
        fallbackReason: null,
        updatedAt: new Date().toISOString(),
      })
    }
  }

  function selectDirection(next: EnglishDirection) {
    setDirection(next)
    setResult(null)
    setLoadError(null)
    const progress = getProgress('english', next)
    if (progress?.currentChapterId && !getDiagnosticDraft('english', next)) {
      saveDiagnosticDraft({
        accountId: activeAccount.id,
        subjectId: 'english',
        direction: next,
        step: 1,
        survey: {
          grade: activeAccount.grade,
          goal: 'proficient',
          dailyMinutes: 60,
          painPoint: '',
        },
        currentChapterId: progress.currentChapterId,
        questions: null,
        source: null,
        fallbackReason: null,
        updatedAt: new Date().toISOString(),
      })
    }
  }

  /** 提交精确知识点选择：同步草稿与学习进度，并推导兼容字段 currentChapterId */
  function commitSelection(next: Set<string>, anchor?: string) {
    const ids = Array.from(next)
    let derivedChapterId: string | null = null
    if (anchor) {
      const ch = chapters.find((c) => c.knowledge.some((k) => k.id === anchor))
      if (ch) derivedChapterId = ch.id
    }
    if (!derivedChapterId) {
      let bestOrder = -1
      for (const chapter of chapters) {
        for (const k of chapter.knowledge) {
          if (next.has(k.id) && chapter.order > bestOrder) {
            bestOrder = chapter.order
            derivedChapterId = chapter.id
          }
        }
      }
    }
    persist({
      learnedKnowledgeIds: ids,
      teacherStoppedKnowledgeId: anchor ?? undefined,
      currentChapterId: derivedChapterId,
    })
    saveProgress({
      subjectId,
      direction: effDirection,
      currentChapterId: derivedChapterId,
      learnedKnowledgeIds: ids,
      teacherStoppedKnowledgeId: anchor ?? undefined,
      accountId: activeAccount.id,
      updatedAt: new Date().toISOString(),
    })
  }

  function toggleKnowledge(id: string) {
    const next = new Set(selectedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    commitSelection(next, anchorId ?? undefined)
  }

  function toggleChapter(chapterId: string) {
    const chapter = chapters.find((c) => c.id === chapterId)
    if (!chapter) return
    const ids = chapter.knowledge.map((k) => k.id)
    const allSelected = ids.every((id) => selectedIds.has(id))
    const next = new Set(selectedIds)
    if (allSelected) ids.forEach((id) => next.delete(id))
    else ids.forEach((id) => next.add(id))
    commitSelection(next, anchorId ?? undefined)
  }

  /** “老师今天讲到这里”：一键选中到该知识点（含）为止，更靠后的自动取消 */
  function markTeacherStopped(id: string) {
    const next = new Set<string>()
    let stop = false
    for (const chapter of chapters) {
      for (const k of chapter.knowledge) {
        if (!stop) next.add(k.id)
        if (k.id === id) stop = true
      }
    }
    commitSelection(next, id)
  }

  /** 个人账号同步账号资料；游客仅在本次调研中修改年级 */
  function handleGradeChange(grade: GradeLevel) {
    persist({ survey: { ...draft.survey, grade } })
    if (!activeAccount.isGuest) updateActiveAccount({ grade })
  }

  async function startQuiz() {
    if (!currentChapter || selectedIds.size === 0) return
    setLoadError(null)
    setResult(null)
    const ids = Array.from(selectedIds)
    saveProgress({
      subjectId,
      direction: effDirection,
      currentChapterId: currentChapter.id,
      learnedKnowledgeIds: ids,
      teacherStoppedKnowledgeId: anchorId ?? undefined,
      accountId: activeAccount.id,
      updatedAt: new Date().toISOString(),
    })

    const params: DiagnosticQuizParams = {
      grade: draft.survey.grade,
      gradeLabel: GRADE_LABELS[draft.survey.grade],
      subjectId,
      subjectLabel: SUBJECT_LABELS[subjectId],
      direction: effDirection,
      directionLabel: effDirection ? ENGLISH_DIRECTION_LABELS[effDirection] : undefined,
      currentChapterTitle: currentChapter.title,
      learnedChapters: learnedChapters.map((chapter) => ({
        id: chapter.id,
        order: chapter.order,
        title: chapter.title,
      })),
      learnedKnowledge: chapters.flatMap((chapter) =>
        chapter.knowledge
          .filter((knowledge) => selectedIds.has(knowledge.id))
          .map((knowledge) => ({
            id: knowledge.id,
            name: knowledge.name,
            chapterTitle: chapter.title,
          })),
      ),
      goal: draft.survey.goal,
      goalLabel: GOAL_LABELS[draft.survey.goal],
      painPoint: draft.survey.painPoint.trim() || undefined,
    }

    persist({ step: 3, currentChapterId: currentChapter.id, questions: null, result: undefined })
    await startDiagnosticQuiz({
      params,
      currentChapterId: currentChapter.id,
      survey: { ...draft.survey },
    })
  }

  function selectOption(questionId: string, optionIndex: number) {
    if (!quiz) return
    persist({
      questions: quiz.map((question) =>
        question.id === questionId ? { ...question, answer: String(optionIndex) } : question,
      ),
    })
  }

  function submitQuiz() {
    if (!quiz) return
    const now = new Date().toISOString()
    const diagnosticId = genId('diag')
    const graded = quiz.map((question) => ({ ...question, correct: gradeQuestion(question) }))
    const { nodes, attempts } = buildMasteryFromDiagnostic({
      subjectId,
      direction: effDirection,
      currentChapterId,
      learnedKnowledgeIds: Array.from(selectedIds),
      questions: graded,
      now,
      diagnosticId,
    })
    const report = buildDiagnosticReport({ questions: graded, nodes, goal: draft.survey.goal })
    const newResult: DiagnosticResult = {
      id: diagnosticId,
      accountId: activeAccount.id,
      survey: {
        grade: draft.survey.grade,
        subjectId,
        direction: effDirection,
        currentChapterId,
        goal: draft.survey.goal,
        dailyMinutes: draft.survey.dailyMinutes,
        painPoint: draft.survey.painPoint.trim() || undefined,
      },
      questions: graded,
      report,
      createdAt: now,
    }
    saveDiagnosticResult(newResult, nodes, attempts)
    // 报告保留在草稿中：刷新后仍可查看，且不会重复提交重复计分
    persist({ questions: graded, result: newResult, step: 4 })
  }

  function viewLastReport() {
    if (!latest) return
    setResult(latest)
    setStep(4)
  }

  function requestRestart() {
    if (quiz && quiz.some((question) => question.answer === '')) {
      setConfirmRestart(true)
      return
    }
    doRestart()
  }

  function doRestart() {
    clearDiagnosticDraft(subjectId, effDirection)
    setResult(null)
    setLoadError(null)
    setConfirmRestart(false)
    saveDiagnosticDraft({
      accountId: activeAccount.id,
      subjectId,
      direction: effDirection,
      step: 3,
      survey: draft.survey,
      currentChapterId,
      questions: null,
      source: null,
      fallbackReason: null,
      updatedAt: new Date().toISOString(),
    })
  }

  const answeredCount = quiz ? quiz.filter((question) => question.answer !== '').length : 0
  const canSubmit = quiz !== null && answeredCount === quiz.length

  return (
    <div className="space-y-6">
      {/* 4 步进度条 */}
      <div className="card">
        <div className="flex items-center justify-between gap-1">
          {STEPS.map((item, index) => {
            const done = step > item.n
            const active = step === item.n
            return (
              <div key={item.n} className="flex flex-1 items-center">
                <button
                  type="button"
                  onClick={() => !reportResult && setStep(item.n)}
                  disabled={Boolean(reportResult)}
                  className="flex items-center gap-2 disabled:cursor-default"
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors ${
                      done
                        ? 'bg-success text-white'
                        : active
                          ? 'bg-accent text-white'
                          : 'bg-surface-2 text-text-subtle'
                    }`}
                  >
                    {done ? <Check size={14} /> : item.n}
                  </span>
                  <span
                    className={`hidden text-sm sm:inline ${
                      active ? 'font-medium text-text' : done ? 'text-text-muted' : 'text-text-subtle'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
                {index < STEPS.length - 1 && (
                  <ChevronRight size={14} className="mx-1 shrink-0 text-text-subtle" />
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* 上次测评入口 */}
      {latest && !reportResult && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-accent/40 bg-accent-soft/40">
          <div className="flex items-center gap-2 text-sm text-text">
            <Sparkles size={16} className="text-accent" />
            <span>
              当前学科已有测评记录（{new Date(latest.createdAt).toLocaleDateString('zh-CN')}，答题正确率{' '}
              <span className="font-semibold">{latest.report.overallScore}</span>%）
            </span>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary text-xs" onClick={viewLastReport}>
              查看上次报告
            </button>
            <button type="button" className="btn-ghost text-xs" onClick={() => setStep(3)}>
              重新调整进度并测水平
            </button>
          </div>
        </div>
      )}

      {/* ===== 第 1 步：选择学科 ===== */}
      {step === 1 && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {CURRICULUM_LIST.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => selectSubject(item.id)}
                className={`card overflow-hidden text-left transition-colors ${
                  subjectId === item.id
                    ? 'border-accent ring-2 ring-accent-ring'
                    : 'hover:border-border-strong'
                }`}
              >
                <div className="-mx-5 -mt-5 mb-3 aspect-video w-[calc(100%+2.5rem)] overflow-hidden rounded-t-[inherit]">
                  <img
                    src={SUBJECT_COVERS[item.id]}
                    alt=""
                    aria-hidden="true"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex items-center gap-2 text-text">
                  <BookOpen size={16} className="text-accent" />
                  <span className="font-medium">{item.name}</span>
                  {subjectId === item.id && <CheckCircle2 size={16} className="ml-auto text-accent" />}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-text-muted">{item.description}</p>
                <div className="mt-2 text-xs text-text-subtle">
                  {item.directions
                    ? `${item.directions.length} 个子方向 · 共 ${item.chapters.length} 个章节组`
                    : `${item.chapters.length} 个章节`}
                </div>
              </button>
            ))}
          </div>

          {subjectId === 'english' && (
            <div className="card">
              <h3 className="font-semibold text-text">选择英语子方向</h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {(['cet4', 'cet6', 'ielts'] as EnglishDirection[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => selectDirection(item)}
                    className={`inline-flex items-center gap-2 rounded-md border-[1.5px] px-4 py-3 text-left text-sm transition-colors ${
                      direction === item
                        ? 'border-accent bg-accent-soft text-accent ring-2 ring-accent-ring'
                        : 'border-border bg-white text-text hover:bg-surface-2'
                    }`}
                  >
                    {direction === item && <Check size={14} />}
                    {ENGLISH_DIRECTION_LABELS[item]}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button type="button" className="btn-primary" onClick={() => setStep(2)}>
              下一步 <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* ===== 第 2 步：年级与学习调研 ===== */}
      {step === 2 && (
        <div className="card space-y-5">
          <div>
            <label className="label">
              <GraduationCap size={14} className="mr-1 inline align-text-bottom" /> 学段与年级（必填）
            </label>
            <select
              className="input max-w-xs"
              value={draft.survey.grade}
              onChange={(event) => handleGradeChange(event.target.value as GradeLevel)}
            >
              {GRADE_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.options.map((option) => (
                    <option key={option} value={option}>
                      {GRADE_LABELS[option]}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {activeAccount.isGuest && (
              <p className="mt-1 text-xs text-text-subtle">
                游客模式可自由切换本/研年级，本次选择会用于定向出题与测评报告。
              </p>
            )}
          </div>

          <div>
            <label className="label">
              <Target size={14} className="mr-1 inline align-text-bottom" /> 目标程度
            </label>
            <div className="flex flex-wrap gap-2">
              {(['pass', 'proficient', 'master'] as GoalLevel[]).map((goal) => (
                <button
                  key={goal}
                  type="button"
                  onClick={() => persist({ survey: { ...draft.survey, goal } })}
                  className={`inline-flex items-center gap-1 rounded-full border px-4 py-1.5 text-sm transition-colors ${
                    draft.survey.goal === goal
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-white text-text-muted hover:bg-surface-2'
                  }`}
                >
                  {draft.survey.goal === goal && <Check size={13} />}
                  {GOAL_LABELS[goal]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label">
              <Clock size={14} className="mr-1 inline align-text-bottom" /> 每日可用时长（分钟）
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {MINUTE_OPTIONS.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => persist({ survey: { ...draft.survey, dailyMinutes: minutes } })}
                  className={`rounded-full border px-3.5 py-1 text-sm transition-colors ${
                    draft.survey.dailyMinutes === minutes
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-white text-text-muted hover:bg-surface-2'
                  }`}
                >
                  {minutes} 分钟
                </button>
              ))}
              <input
                type="number"
                min={10}
                max={600}
                className="input w-24"
                value={draft.survey.dailyMinutes}
                onChange={(event) =>
                  persist({
                    survey: {
                      ...draft.survey,
                      dailyMinutes: Math.max(10, Number(event.target.value) || 0),
                    },
                  })
                }
              />
            </div>
          </div>

          <div>
            <label className="label">当前基础或学习痛点（可选，1 句话即可）</label>
            <textarea
              className="input min-h-[72px] resize-y"
              placeholder="例如：换元积分总是找不到凑微分方向，完形填空易错近义词辨析……"
              value={draft.survey.painPoint}
              onChange={(event) =>
                persist({ survey: { ...draft.survey, painPoint: event.target.value } })
              }
            />
          </div>

          <div className="flex justify-between">
            <button type="button" className="btn-secondary" onClick={() => setStep(1)}>
              <ArrowLeft size={15} /> 上一步
            </button>
            <button type="button" className="btn-primary" onClick={() => setStep(3)}>
              下一步 <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* ===== 第 3 步：勾选当前进度 ===== */}
      {step === 3 && (
        <div className="space-y-4">
          <div className="card">
            <h3 className="font-semibold text-text">勾选已学知识点，或一键点“老师今天讲到这里”</h3>
            <p className="mt-1 text-xs text-text-muted">
              精确勾选你已经学过的知识点，摸底题只会在已学范围内出；点某个知识点右侧的“讲到这里”，会自动选中它及课程顺序之前的所有知识点，未学部分留待排课顺延，测评不超纲。
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="chip bg-success-soft text-success">已选 · 纳入测评</span>
              <span className="chip bg-accent-soft text-accent">老师讲到这里</span>
              <span className="chip bg-surface-2 text-text-subtle">未选 · 留待排课</span>
            </div>
          </div>

          <div className="card">
            <div className="sticky top-0 z-10 -mx-5 -mt-5 mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-white/95 px-5 py-3 backdrop-blur">
              <span className="text-sm text-text-muted">
                已选 <span className="font-semibold text-success">{learnedCount}</span> /{' '}
                {totalCount} 个知识点
                {anchorId && currentChapter ? (
                  <>
                    {' '}· 老师讲到：第 {currentChapter.order} 章“{currentChapter.title}”
                  </>
                ) : null}
                {learnedCount === 0 ? '（请先勾选至少一个知识点）' : ''}
              </span>
              <button
                type="button"
                className="btn-primary text-xs"
                disabled={learnedCount === 0 || loading}
                onClick={() => void startQuiz()}
              >
                {loading ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> 正在生成 5 道测评题…
                  </>
                ) : (
                  <>
                    开始测测我的水平（5 题） <ArrowRight size={13} />
                  </>
                )}
              </button>
              <QuotaCostHint provider="deepseek" config={activeAccount.aiConfig.deepseek} />
            </div>

            <div className="space-y-3">
              {chapters.map((chapter) => {
                const chapterIds = chapter.knowledge.map((k) => k.id)
                const selectedInChapter = chapterIds.filter((id) => selectedIds.has(id))
                const allSelected = selectedInChapter.length === chapterIds.length
                return (
                  <div
                    key={chapter.id}
                    className={`rounded-lg border-[1.5px] p-3 ${
                      selectedInChapter.length > 0
                        ? 'border-accent/40 bg-accent-soft/20'
                        : 'border-border'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-text-subtle">
                          第 {chapter.order} 章
                        </span>
                        <span className="text-sm font-medium text-text">{chapter.title}</span>
                        <span className="chip bg-surface-2 text-text-subtle">
                          {selectedInChapter.length}/{chapterIds.length} 已学
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleChapter(chapter.id)}
                        className="text-xs text-accent hover:underline"
                      >
                        {allSelected ? '清空本章' : '全选本章'}
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {chapter.knowledge.map((knowledge) => {
                        const selected = selectedIds.has(knowledge.id)
                        const isAnchor = knowledge.id === anchorId
                        return (
                          <div
                            key={knowledge.id}
                            className={`flex items-center gap-1 rounded-md border-[1.5px] px-2 py-1 text-[11px] transition-colors ${
                              selected
                                ? isAnchor
                                  ? 'border-accent bg-accent text-white'
                                  : 'border-success bg-success-soft text-success'
                                : 'border-border bg-white text-text-muted hover:bg-surface-2'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleKnowledge(knowledge.id)}
                              className="font-medium"
                              title={selected ? '取消已学' : '标记为已学'}
                            >
                              {selected && <CheckCircle2 size={11} className="mr-0.5 inline" />}
                              {knowledge.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => markTeacherStopped(knowledge.id)}
                              className={`rounded px-1 py-0.5 text-[10px] ${
                                isAnchor
                                  ? 'bg-white/20 text-white'
                                  : 'text-text-subtle hover:bg-surface-2'
                              }`}
                              title="老师今天讲到这里：自动选中到此处为止"
                            >
                              讲到这里
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

      {/* 生成中 / 中断 / 失败提示 */}
          {pendingJob?.status === 'running' && (
            <div className="flex items-start gap-2 rounded-md border border-info/30 bg-info-soft px-3 py-2 text-sm text-info">
              <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin" />
              <div>
                <div className="font-medium">正在生成测评题，可以先去其他页面</div>
                <div className="mt-0.5 text-xs opacity-90">
                  生成会在后台继续，完成后回到本页即可继续作答，不会重复消耗额度。
                </div>
              </div>
            </div>
          )}
          {pendingJob?.status === 'interrupted' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
              <span>上次生成测评题因退出程序未完成，可一键重新发起。</span>
              <div className="flex gap-2">
                <button type="button" className="btn-secondary px-2.5 py-1 text-xs" onClick={() => void startQuiz()}>
                  重新生成
                </button>
                <button
                  type="button"
                  className="btn-ghost px-2.5 py-1 text-xs"
                  onClick={() => dismissPendingJob('diagnostic', subjectId, effDirection)}
                >
                  忽略
                </button>
              </div>
            </div>
          )}
          {pendingJob?.status === 'failed' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
              <span>{pendingJob.errorMessage ?? '出题失败，请重试。'}</span>
              <button type="button" className="btn-secondary px-2.5 py-1 text-xs" onClick={() => void startQuiz()}>
                重试
              </button>
            </div>
          )}

          {loadError && (
            <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
              <AlertTriangle size={16} />
              <div>{loadError}</div>
            </div>
          )}

          <div className="flex justify-between">
            <button type="button" className="btn-secondary" onClick={() => setStep(2)}>
              <ArrowLeft size={15} /> 上一步
            </button>
          </div>
        </div>
      )}

      {/* ===== 第 4 步：作答 + 报告 ===== */}
      {step === 4 && (reportResult || quiz) && (
        <div className="space-y-4">
          <div
            className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${
              draft.source === 'demo'
                ? 'bg-warning-soft text-warning'
                : 'bg-success-soft text-success'
            }`}
          >
            {draft.source === 'deepseek' ? (
              <>
                <Sparkles size={15} /> AI 实时出题
              </>
            ) : draft.source === 'public' ? (
              <>
                <Sparkles size={15} />{' '}
                {getPublicQuotaSnapshot().passcodeUnlocked
                  ? '公共免费真 AI 实时出题（通行码已解锁 · 不消耗公共额度）'
                  : '公共免费真 AI 实时出题（本次消耗 1 次免费体验额度）'}
              </>
            ) : (
              <>
                <Sparkles size={15} /> 演示题库模式（配置个人 AI 服务或使用公共体验额度可解锁实时动态出题）
              </>
            )}
          </div>

          {draft.source === 'demo' && draft.fallbackReason && (
            <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <div>
                <div className="font-medium">AI 实时出题未成功，已回退本地示范题库</div>
                <div className="mt-0.5 text-xs opacity-90">{draft.fallbackReason}</div>
                <div className="mt-0.5 text-xs opacity-90">
                  请到设置页的 AI 服务设置中测试连通性，确认接口地址与账户余额后重试。
                </div>
              </div>
            </div>
          )}

          {!reportResult && quiz ? (
            <>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-text">
                  <FileQuestion size={16} className="mr-1 inline align-text-bottom text-accent" />
                  5 道测评题（仅覆盖已学章节）
                </h3>
                <span className="text-sm text-text-muted">
                  已作答 <span className="font-semibold text-text">{answeredCount}</span> / {quiz.length}
                </span>
              </div>

              <div className="space-y-3">
                {quiz.map((question, index) => (
                  <div key={question.id} className="card">
                    <div className="flex items-start gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-base leading-relaxed text-text md:text-lg">
                          <MathText text={question.stem} />
                        </div>
                        <div className="mt-1 text-xs text-text-subtle">
                          关联知识点：{question.knowledgeName ?? question.knowledgeId}
                        </div>
                        <div className="mt-3 grid gap-1.5">
                          {question.options?.map((option, optionIndex) => {
                            const selected = question.answer === String(optionIndex)
                            return (
                              <button
                                key={optionIndex}
                                type="button"
                                onClick={() => selectOption(question.id, optionIndex)}
                                className={`flex items-center gap-2 rounded-md border-[1.5px] px-3 py-2 text-left text-sm transition-colors md:text-base ${
                                  selected
                                    ? 'border-accent bg-accent-soft text-accent ring-2 ring-accent-ring'
                                    : 'border-border bg-white text-text hover:bg-surface-2'
                                }`}
                              >
                                <span
                                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] ${
                                    selected
                                      ? 'border-accent bg-accent text-white'
                                      : 'border-border-strong text-text-subtle'
                                  }`}
                                >
                                  {String.fromCharCode(65 + optionIndex)}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <MathText text={option} />
                                </span>
                                {selected && <Check size={14} className="shrink-0" />}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-between">
                <button type="button" className="btn-secondary" onClick={requestRestart}>
                  <RotateCcw size={15} /> 重新调整进度
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!canSubmit}
                  onClick={submitQuiz}
                >
                  提交并生成测评报告 <ArrowRight size={15} />
                </button>
              </div>
            </>
          ) : (
            reportResult && (
              <>
                <ReportView
                  result={reportResult}
                  onRestart={requestRestart}
                  onOverview={() => navigate('/overview')}
                />
                <div className="card">
                  <h3 className="font-semibold text-text">测评后知识掌握地图</h3>
                  <p className="mt-1 text-xs text-text-muted">
                    摸底结果已写入各知识点掌握度，点击任一节点可查看详情并发起专项练习。
                  </p>
                  <div className="mt-3">
                    <KnowledgeMap
                      compact
                      subjectId={subjectId}
                      direction={effDirection}
                      onPracticeNode={(nodeId) =>
                        navigate(
                          `/quiz?subject=${subjectId}&target=${nodeId}${
                            effDirection ? `&direction=${effDirection}` : ''
                          }`,
                        )
                      }
                    />
                  </div>
                </div>
              </>
            )
          )}
        </div>
      )}

      {step === 4 && !reportResult && !quiz && !loading && (
        <div className="card text-center text-sm text-text-muted">
          暂无题目，请返回上一步重新生成。
        </div>
      )}

      {/* 重新测评二次确认 */}
      {confirmRestart && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-md">
            <div className="flex items-start gap-2">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-warning" />
              <div>
                <h3 className="text-base font-semibold text-text">确认放弃本次测评？</h3>
                <p className="mt-1 text-sm leading-relaxed text-text-muted">
                  当前还有 {quiz ? quiz.filter((question) => question.answer === '').length : 0}{' '}
                  道题未作答，放弃后本次测评草稿会被清理，重新生成会消耗一次 AI 额度。
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setConfirmRestart(false)}>
                继续作答
              </button>
              <button type="button" className="btn-primary" onClick={doRestart}>
                确认放弃
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/* ===================== 测评报告视图 ===================== */

function nodeLevelLabel(node: KnowledgeNode): string {
  const level = node.masteryLevel ?? 'unassessed'
  if (level === 'unassessed' || level === 'evaluating') {
    return level === 'unassessed' ? '已学待测' : '评估中'
  }
  return `${node.masteryScore} 分`
}

function nodeLevelTone(node: KnowledgeNode): string {
  const level = node.masteryLevel ?? 'unassessed'
  if (level === 'mastered') return 'text-success'
  if (level === 'weak') return 'text-danger'
  if (level === 'basic') return 'text-accent'
  return 'text-text-subtle'
}

function ReportView({
  result,
  onRestart,
  onOverview,
}: {
  result: DiagnosticResult
  onRestart: () => void
  onOverview: () => void
}) {
  const { getKnowledgeNodes, getAttempts, markAttemptDisputed, activeAccount } = useApp()
  const [disputeNotice, setDisputeNotice] = useState<string | null>(null)
  const [recheckingId, setRecheckingId] = useState<string | null>(null)
  const [recheckConclusions, setRecheckConclusions] = useState<Record<string, string>>({})
  const { subjectId, direction } = result.survey
  const nodes = getKnowledgeNodes(subjectId, direction)
  const attempts = getAttempts(subjectId, direction)
  const learned = nodes.filter((node) => node.isLearned)
  const sampledIds = new Set(result.questions.map((question) => question.knowledgeId))
  const sampled = learned.filter((node) => sampledIds.has(node.id))
  const pending = learned.filter((node) => !sampledIds.has(node.id))
  const weak = filterWeakNodes(learned)
  const overall = computeOverallMastery(learned)
  const correctCount = result.questions.filter((question) => question.correct).length
  const currentTitle =
    getChapters(subjectId, direction).find((chapter) => chapter.id === result.survey.currentChapterId)
      ?.title ?? '—'

  /** 摸底逐题争议：作答证据 id 与 buildMasteryFromDiagnostic 保持同一生成规则 */
  function attemptIdOf(questionId: string): string {
    return `diag_${result.id}_${questionId}`
  }

  function handleDispute(question: DiagnosticQuestion, reason: DisputeReason, restore = false) {
    const attemptId = attemptIdOf(question.id)
    const outcome = markAttemptDisputed(attemptId, reason, restore)
    setDisputeNotice(
      outcome.updated
        ? restore
          ? '已撤销争议标记，该次作答已恢复计入掌握度。'
          : `已标记为争议题（${DISPUTE_REASON_LABELS[reason]}），该次作答已从掌握度与复习排期中排除。`
        : '未找到对应作答记录，可能该报告来自旧版本数据。',
    )
  }

  async function handleRecheck(question: DiagnosticQuestion) {
    if (recheckingId) return
    setRecheckingId(question.id)
    try {
      const response = await recheckQuizQuestion(
        {
          question: {
            id: question.id,
            type: question.type === 'choice' ? 'choice' : 'subjective',
            difficulty: 'intermediate',
            stem: question.stem,
            options: question.options,
            referenceAnswer: question.referenceAnswer,
            explanation: question.explanation ?? '',
            chapterId: '',
            chapterTitle: '',
            knowledgeId: question.knowledgeId,
            knowledgeName: question.knowledgeName ?? '',
          },
          gradeLabel: GRADE_LABELS[result.survey.grade],
          subjectLabel: SUBJECT_LABELS[subjectId],
        },
        activeAccount.aiConfig.deepseek,
      )
      setRecheckConclusions((prev) => ({
        ...prev,
        [question.id]: `${response.isDemo ? '本地核查' : 'AI 核查'}：${response.conclusion}`,
      }))
    } catch (err) {
      setRecheckConclusions((prev) => ({
        ...prev,
        [question.id]: err instanceof Error ? err.message : '核查失败，请稍后重试。',
      }))
    } finally {
      setRecheckingId(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent-soft text-accent">
            <BarChart3 size={28} />
          </div>
          <div>
            <div className="text-xs text-text-muted">本次答题正确率</div>
            <div className="text-3xl font-bold text-text">
              {result.report.overallScore}
              <span className="text-base font-normal text-text-subtle">%</span>
            </div>
            <div className="text-xs text-text-subtle">
              答对 {correctCount} / {result.questions.length} 题 · 抽测 {sampled.length} 个知识点 · 进度截至：{currentTitle}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={onOverview}>
            查看我的学习情况 <ArrowRight size={14} />
          </button>
          <Link to="/plan" className="btn-primary">
            前往制定专属课表 <CalendarDays size={14} />
          </Link>
        </div>
      </div>

      <div className="card">
        <h3 className="font-semibold text-text">评估总结</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-text-muted">{result.report.summary}</p>
        <p className="mt-2 text-xs leading-relaxed text-text-subtle">
          已形成结论 {overall.assessedCount} 个 · 正在评估 {overall.evaluatingCount} 个 · 已学待测{' '}
          {overall.unassessedCount} 个。测评只抽测 5 个知识点，其余已学知识点会在后续练习中逐步形成结论。
        </p>
      </div>

      {/* 逐题复盘 */}
      <div className="card">
        <h3 className="font-semibold text-text">逐题对错复盘</h3>
        {disputeNotice && <p className="mt-1 text-xs text-text-muted">{disputeNotice}</p>}
        <div className="mt-3 space-y-3">
          {result.questions.map((question, index) => {
            const correctIndex = Number(question.referenceAnswer)
            const disputed =
              attempts.find((item) => item.attemptId === attemptIdOf(question.id))?.disputed === true
            return (
              <div
                key={question.id}
                className={`rounded-md border p-3 ${
                  question.correct
                    ? 'border-success/40 bg-success-soft/30'
                    : 'border-danger/40 bg-danger-soft/30'
                }`}
              >
                <div className="flex items-start gap-2">
                  {question.correct ? (
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" />
                  ) : (
                    <XCircle size={16} className="mt-0.5 shrink-0 text-danger" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm leading-relaxed text-text">
                      <span className="mr-1 font-medium">{index + 1}.</span>
                      <MathText text={question.stem} />
                    </div>
                    {question.options && (
                      <div className="mt-2 space-y-1">
                        {question.options.map((option, optionIndex) => {
                          const isCorrect = optionIndex === correctIndex
                          const isUser = question.answer === String(optionIndex)
                          return (
                            <div
                              key={optionIndex}
                              className={`flex items-center gap-2 rounded px-2 py-1 text-xs ${
                                isCorrect
                                  ? 'bg-success-soft text-success'
                                  : isUser
                                    ? 'bg-danger-soft text-danger'
                                    : 'text-text-muted'
                              }`}
                            >
                              <span className="font-medium">
                                {String.fromCharCode(65 + optionIndex)}.
                              </span>
                              <MathText text={option} />
                              {isCorrect && <span className="ml-auto">正确答案</span>}
                              {isUser && !isCorrect && <span className="ml-auto">你的选择</span>}
                            </div>
                          )
                        })}
                      </div>
                    )}
                    {question.explanation && (
                      <div className="mt-2 rounded bg-white/70 px-2 py-1.5 text-xs leading-relaxed text-text-muted">
                        <span className="font-medium text-text">解析：</span>
                        <MathText text={question.explanation} />
                      </div>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-text-subtle">对本题有疑问 / 纠错：</span>
                      {disputed ? (
                        <>
                          <span className="chip bg-warning-soft text-warning">
                            已标记争议 · 暂不计入掌握度
                          </span>
                          <button
                            type="button"
                            className="rounded border border-border bg-white px-2 py-0.5 text-text-muted hover:bg-surface-2"
                            onClick={() => handleDispute(question, 'question_error', true)}
                          >
                            撤销标记
                          </button>
                        </>
                      ) : (
                        (['question_error', 'answer_error', 'out_of_scope'] as DisputeReason[]).map(
                          (reason) => (
                            <button
                              key={reason}
                              type="button"
                              className="rounded border border-border bg-white px-2 py-0.5 text-text-muted hover:bg-surface-2"
                              onClick={() => handleDispute(question, reason)}
                            >
                              {DISPUTE_REASON_LABELS[reason]}
                            </button>
                          ),
                        )
                      )}
                      <button
                        type="button"
                        className="rounded border border-border bg-white px-2 py-0.5 text-text-muted hover:bg-surface-2 disabled:opacity-40"
                        disabled={recheckingId === question.id}
                        onClick={() => void handleRecheck(question)}
                      >
                        {recheckingId === question.id ? '正在核查…' : '重新核查'}
                      </button>
                    </div>
                    {recheckConclusions[question.id] && (
                      <div className="mt-1.5 rounded bg-white/70 px-2 py-1.5 text-xs leading-relaxed text-text-muted">
                        核查结论：{recheckConclusions[question.id]}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 学习情况 + 薄弱点 */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <h3 className="font-semibold text-text">本次抽测知识点的学习情况</h3>
          <p className="mt-0.5 text-xs text-text-subtle">
            抽测 {sampled.length} 个 · 其余 {pending.length} 个已学知识点为“已学待测”
          </p>
          <div className="mt-3 space-y-1.5">
            {sampled.slice(0, 10).map((node) => (
              <div key={node.id} className="flex items-center gap-2">
                <span className="w-40 truncate text-xs text-text">{node.name}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className={`h-full rounded-full ${
                      node.masteryLevel === 'weak'
                        ? 'bg-danger'
                        : node.masteryLevel === 'mastered'
                          ? 'bg-success'
                          : 'bg-accent'
                    }`}
                    style={{ width: `${Math.max(2, node.masteryScore)}%` }}
                  />
                </div>
                <span className={`w-16 text-right text-xs font-medium ${nodeLevelTone(node)}`}>
                  {nodeLevelLabel(node)}
                </span>
              </div>
            ))}
            {sampled.length === 0 && (
              <p className="text-sm text-text-muted">暂无抽测知识点。</p>
            )}
          </div>
        </div>

        <div className="card">
          <h3 className="font-semibold text-text">需要加强的知识点</h3>
          {weak.length === 0 ? (
            <p className="mt-2 text-sm text-text-muted">
              本次抽测暂未发现需要加强的知识点，继续练习会逐步形成完整判断。
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-border">
              {weak.map((node) => (
                <li key={node.id} className="flex items-center justify-between py-2">
                  <span className="text-sm text-text">{node.name}</span>
                  <span className="text-sm font-medium text-danger">
                    {node.masteryScore} 分 · 需要加强
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-secondary text-xs" onClick={onRestart}>
              <RotateCcw size={13} /> 重新测水平
            </button>
            <button type="button" className="btn-ghost text-xs" onClick={onOverview}>
              查看我的学习情况 <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
