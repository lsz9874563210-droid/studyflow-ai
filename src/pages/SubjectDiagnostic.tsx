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
import { useApp } from '@/store/appContext'
import { generateDiagnosticQuiz } from '@/services/aiClient'
import {
  buildDiagnosticReport,
  buildMasteryFromDiagnostic,
  gradeQuestion,
  type DiagnosticQuizParams,
} from '@/lib/diagnostic'
import { genId } from '@/data/defaults'
import {
  ENGLISH_DIRECTION_LABELS,
  GRADE_LABELS,
  GOAL_LABELS,
  SUBJECT_LABELS,
} from '@/types/study'
import type {
  DiagnosticQuestion,
  DiagnosticResult,
  EnglishDirection,
  GoalLevel,
  GradeLevel,
  SubjectId,
} from '@/types/study'

const STEPS = [
  { n: 1, label: '选择学科' },
  { n: 2, label: '年级调研' },
  { n: 3, label: '勾选进度' },
  { n: 4, label: '摸底报告' },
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
  } = useApp()
  const navigate = useNavigate()

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [subjectId, setSubjectId] = useState<SubjectId>('advanced_math')
  const [direction, setDirection] = useState<EnglishDirection>('cet4')

  const [surveyGrade, setSurveyGrade] = useState<GradeLevel>(activeAccount.grade)
  const [goal, setGoal] = useState<GoalLevel>('proficient')
  const [dailyMinutes, setDailyMinutes] = useState<number>(60)
  const [painPoint, setPainPoint] = useState('')

  const [currentChapterId, setCurrentChapterId] = useState<string | null>(
    () => getProgress('advanced_math')?.currentChapterId ?? null,
  )

  const [quiz, setQuiz] = useState<DiagnosticQuestion[] | null>(null)
  const [quizSource, setQuizSource] = useState<'deepseek' | 'public' | 'demo' | null>(null)
  const [quizFallbackReason, setQuizFallbackReason] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [result, setResult] = useState<DiagnosticResult | null>(null)
  const [showReport, setShowReport] = useState(false)

  /** 英语学科才使用子方向，其他学科统一为 undefined */
  const effDirection = subjectId === 'english' ? direction : undefined

  const chapters = useMemo(() => getChapters(subjectId, effDirection), [subjectId, effDirection])
  const currentChapter = useMemo(
    () => chapters.find((c) => c.id === currentChapterId) ?? null,
    [chapters, currentChapterId],
  )
  const learnedChapters = useMemo(
    () => (currentChapter ? chapters.filter((c) => c.order <= currentChapter.order) : []),
    [chapters, currentChapter],
  )
  const learnedCount = learnedChapters.reduce((s, c) => s + c.knowledge.length, 0)
  const unlearnedCount = chapters.reduce((s, c) => s + c.knowledge.length, 0) - learnedCount

  const latest = getLatestDiagnostic(subjectId, effDirection)

  /** 切换学科时回填该学科已保存的进度；英语学科沿用当前子方向 */
  function selectSubject(id: SubjectId) {
    const dir = id === 'english' ? direction : undefined
    setSubjectId(id)
    setCurrentChapterId(getProgress(id, dir)?.currentChapterId ?? null)
  }

  /** 切换英语子方向时回填对应子方向已保存的进度 */
  function selectDirection(d: EnglishDirection) {
    setDirection(d)
    setCurrentChapterId(getProgress('english', d)?.currentChapterId ?? null)
  }

  function selectChapter(chapterId: string) {
    setCurrentChapterId(chapterId)
    saveProgress({
      subjectId,
      direction: effDirection,
      currentChapterId: chapterId,
      accountId: activeAccount.id,
      updatedAt: new Date().toISOString(),
    })
  }

  /** 个人账号同步账号资料；游客仅在本次调研中修改年级 */
  function handleGradeChange(g: GradeLevel) {
    setSurveyGrade(g)
    if (!activeAccount.isGuest) updateActiveAccount({ grade: g })
  }

  async function startQuiz() {
    if (!currentChapter) return
    setLoading(true)
    setLoadError(null)
    setQuizFallbackReason(null)
    setShowReport(false)
    setResult(null)
    setQuiz(null)
    // 先落盘进度
    saveProgress({
      subjectId,
      direction: effDirection,
      currentChapterId: currentChapter.id,
      accountId: activeAccount.id,
      updatedAt: new Date().toISOString(),
    })

    const params: DiagnosticQuizParams = {
      grade: surveyGrade,
      gradeLabel: GRADE_LABELS[surveyGrade],
      subjectId,
      subjectLabel: SUBJECT_LABELS[subjectId],
      direction: effDirection,
      directionLabel: effDirection ? ENGLISH_DIRECTION_LABELS[effDirection] : undefined,
      currentChapterTitle: currentChapter.title,
      learnedChapters: learnedChapters.map((c) => ({ id: c.id, order: c.order, title: c.title })),
      learnedKnowledge: learnedChapters.flatMap((c) =>
        c.knowledge.map((k) => ({ id: k.id, name: k.name, chapterTitle: c.title })),
      ),
      goal,
      goalLabel: GOAL_LABELS[goal],
      painPoint: painPoint.trim() || undefined,
    }

    try {
      const { questions, source, fallbackReason } = await generateDiagnosticQuiz(
        params,
        activeAccount.aiConfig.deepseek,
      )
      setQuiz(questions)
      setQuizSource(source)
      setQuizFallbackReason(fallbackReason ?? null)
      setStep(4)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '出题失败，请重试。')
    } finally {
      setLoading(false)
    }
  }

  function selectOption(qid: string, idx: number) {
    setQuiz((prev) =>
      prev
        ? prev.map((q) => (q.id === qid ? { ...q, answer: String(idx) } : q))
        : prev,
    )
  }

  function submitQuiz() {
    if (!quiz) return
    const now = new Date().toISOString()
    const graded = quiz.map((q) => ({ ...q, correct: gradeQuestion(q) }))
    const nodes = buildMasteryFromDiagnostic({
      subjectId,
      direction: effDirection,
      currentChapterId,
      questions: graded,
      now,
    })
    const report = buildDiagnosticReport({ questions: graded, nodes, goal })
    const newResult: DiagnosticResult = {
      id: genId('diag'),
      accountId: activeAccount.id,
      survey: {
        grade: surveyGrade,
        subjectId,
        direction: effDirection,
        currentChapterId,
        goal,
        dailyMinutes,
        painPoint: painPoint.trim() || undefined,
      },
      questions: graded,
      report,
      createdAt: now,
    }
    saveDiagnosticResult(newResult, nodes)
    setResult(newResult)
    setShowReport(true)
  }

  function viewLastReport() {
    if (!latest) return
    setQuiz(latest.questions)
    setResult(latest)
    setShowReport(true)
    setStep(4)
  }

  function restart() {
    setQuiz(null)
    setResult(null)
    setShowReport(false)
    setQuizSource(null)
    setStep(3)
  }

  const answeredCount = quiz ? quiz.filter((q) => q.answer !== '').length : 0
  const canSubmit = quiz !== null && answeredCount === quiz.length

  return (
    <div className="space-y-6">
      {/* 4 步进度条 */}
      <div className="card">
        <div className="flex items-center justify-between gap-1">
          {STEPS.map((s, i) => {
            const done = step > s.n
            const active = step === s.n
            return (
              <div key={s.n} className="flex flex-1 items-center">
                <button
                  type="button"
                  onClick={() => !showReport && setStep(s.n)}
                  disabled={showReport}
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
                    {done ? <Check size={14} /> : s.n}
                  </span>
                  <span
                    className={`hidden text-sm sm:inline ${
                      active ? 'font-medium text-text' : done ? 'text-text-muted' : 'text-text-subtle'
                    }`}
                  >
                    {s.label}
                  </span>
                </button>
                {i < STEPS.length - 1 && (
                  <ChevronRight size={14} className="mx-1 shrink-0 text-text-subtle" />
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* 上次摸底入口 */}
      {latest && !showReport && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-accent/40 bg-accent-soft/40">
          <div className="flex items-center gap-2 text-sm text-text">
            <Sparkles size={16} className="text-accent" />
            <span>
              当前学科已有摸底记录（{new Date(latest.createdAt).toLocaleDateString('zh-CN')}，得分{' '}
              <span className="font-semibold">{latest.report.overallScore}</span> 分）
            </span>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary text-xs" onClick={viewLastReport}>
              查看上次报告
            </button>
            <button type="button" className="btn-ghost text-xs" onClick={() => setStep(3)}>
              重新调整进度并摸底
            </button>
          </div>
        </div>
      )}

      {/* ===== 第 1 步：选择学科 ===== */}
      {step === 1 && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {CURRICULUM_LIST.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => selectSubject(s.id)}
                className={`card overflow-hidden text-left transition-colors ${
                  subjectId === s.id ? 'border-accent ring-2 ring-accent-ring' : 'hover:border-border-strong'
                }`}
              >
                <div className="-mx-5 -mt-5 mb-3 aspect-video w-[calc(100%+2.5rem)] overflow-hidden rounded-t-[inherit]">
                  <img
                    src={SUBJECT_COVERS[s.id]}
                    alt=""
                    aria-hidden="true"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex items-center gap-2 text-text">
                  <BookOpen size={16} className="text-accent" />
                  <span className="font-medium">{s.name}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-text-muted">{s.description}</p>
                <div className="mt-2 text-xs text-text-subtle">
                  {s.directions
                    ? `${s.directions.length} 个子方向 · 共 ${s.chapters.length} 个章节组`
                    : `${s.chapters.length} 个章节`}
                </div>
              </button>
            ))}
          </div>

          {subjectId === 'english' && (
            <div className="card">
              <h3 className="font-semibold text-text">选择英语子方向</h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {(['cet4', 'cet6', 'ielts'] as EnglishDirection[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => selectDirection(d)}
                    className={`rounded-md border px-4 py-3 text-left text-sm transition-colors ${
                      direction === d
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-white text-text hover:bg-surface-2'
                    }`}
                  >
                    {ENGLISH_DIRECTION_LABELS[d]}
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
              value={surveyGrade}
              onChange={(e) => handleGradeChange(e.target.value as GradeLevel)}
            >
              {GRADE_GROUPS.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {GRADE_LABELS[opt]}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {activeAccount.isGuest && (
              <p className="mt-1 text-xs text-text-subtle">游客模式可自由切换本/研年级，本次选择会用于定向出题与诊断报告。</p>
            )}
          </div>

          <div>
            <label className="label">
              <Target size={14} className="mr-1 inline align-text-bottom" /> 目标程度
            </label>
            <div className="flex flex-wrap gap-2">
              {(['pass', 'proficient', 'master'] as GoalLevel[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGoal(g)}
                  className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
                    goal === g
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-white text-text-muted hover:bg-surface-2'
                  }`}
                >
                  {GOAL_LABELS[g]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label">
              <Clock size={14} className="mr-1 inline align-text-bottom" /> 每日可用时长（分钟）
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {MINUTE_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDailyMinutes(m)}
                  className={`rounded-full border px-3.5 py-1 text-sm transition-colors ${
                    dailyMinutes === m
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-white text-text-muted hover:bg-surface-2'
                  }`}
                >
                  {m} 分钟
                </button>
              ))}
              <input
                type="number"
                min={10}
                max={600}
                className="input w-24"
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(Math.max(10, Number(e.target.value) || 0))}
              />
            </div>
          </div>

          <div>
            <label className="label">当前基础或学习痛点（可选，1 句话即可）</label>
            <textarea
              className="input min-h-[72px] resize-y"
              placeholder="例如：换元积分总是找不到凑微分方向，完形填空易错近义词辨析……"
              value={painPoint}
              onChange={(e) => setPainPoint(e.target.value)}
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
            <h3 className="font-semibold text-text">
              在总大纲中勾选“当前学到了哪一部分”
            </h3>
            <p className="mt-1 text-xs text-text-muted">
              点击章节作为已学进度终点：该章及之前标记为已学并纳入摸底范围，之后章节留待排课顺延。摸底题严格不会超纲。
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="chip bg-success-soft text-success">已学 · 纳入摸底范围</span>
              <span className="chip bg-surface-2 text-text-subtle">未学 · 留待排课顺延</span>
            </div>
          </div>

          <div className="card">
            <div className="sticky top-0 z-10 -mx-5 -mt-5 mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-white/95 px-5 py-3 backdrop-blur">
              <span className="text-sm text-text-muted">
                {currentChapter ? (
                  <>
                    已选进度：截至第 <span className="font-semibold text-text">{currentChapter.order}</span> 章“{currentChapter.title}” · 共{' '}
                    <span className="font-medium text-success">{learnedCount}</span> 个已学知识点 /{' '}
                    <span className="font-medium text-text-subtle">{unlearnedCount}</span> 个未学知识点
                  </>
                ) : (
                  '请选择当前已学到的章节'
                )}
              </span>
              <button
                type="button"
                className="btn-primary text-xs"
                disabled={!currentChapter || loading}
                onClick={startQuiz}
              >
                {loading ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> 正在生成 5 道摸底题…
                  </>
                ) : (
                  <>
                    开始定向摸底（5 题） <ArrowRight size={13} />
                  </>
                )}
              </button>
            </div>

            <ul className="divide-y divide-border">
              {chapters.map((c) => {
                const isLearned = currentChapter ? c.order <= currentChapter.order : false
                const isCurrent = c.id === currentChapterId
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => selectChapter(c.id)}
                      className={`flex w-full items-start justify-between gap-3 rounded-md px-2 py-2.5 text-left transition-colors hover:bg-surface-2 ${
                        isCurrent ? 'bg-accent-soft/60 ring-1 ring-accent-ring' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-medium text-text-subtle">第 {c.order} 章</span>
                          <span className="text-sm font-medium text-text">{c.title}</span>
                          <span
                            className={`chip ${
                              isLearned ? 'bg-success-soft text-success' : 'bg-surface-2 text-text-subtle'
                            }`}
                          >
                            {isLearned ? '已学' : '未学'}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {c.knowledge.map((k) => (
                            <span
                              key={k.id}
                              className={`rounded px-1.5 py-0.5 text-[11px] ${
                                isLearned
                                  ? 'bg-white text-text-muted ring-1 ring-border'
                                  : 'bg-surface-2 text-text-subtle'
                              }`}
                            >
                              {k.name}
                            </span>
                          ))}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs text-text-subtle">{c.knowledge.length} 个知识点</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>

          {loadError && (
            <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
              <AlertTriangle size={16} />
              <div>
                <div className="font-medium">出题失败</div>
                <div className="mt-0.5 text-xs opacity-90">{loadError}</div>
              </div>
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
      {step === 4 && quiz && (
        <div className="space-y-4">
          {/* 来源标注 */}
          <div
            className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${
              quizSource === 'demo' ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'
            }`}
          >
            {quizSource === 'deepseek' ? (
              <>
                <Sparkles size={15} /> DeepSeek 实时出题
              </>
            ) : quizSource === 'public' ? (
              <>
                <Sparkles size={15} /> 公共免费真 AI 实时出题（本次消耗 1 次免费体验额度）
              </>
            ) : (
              <>
                <Sparkles size={15} /> 演示题库模式（配置 DeepSeek API Key 或使用公共体验额度可解锁实时动态出题）
              </>
            )}
          </div>

          {quizSource === 'demo' && quizFallbackReason && (
            <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <div>
                <div className="font-medium">AI 实时出题未成功，已回退本地示范题库</div>
                <div className="mt-0.5 text-xs opacity-90">{quizFallbackReason}</div>
                <div className="mt-0.5 text-xs opacity-90">
                  请到“设置与模型配置”测试连通性，确认 Base URL、API Key 与账户余额后重试。
                </div>
              </div>
            </div>
          )}

          {!showReport ? (
            <>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-text">
                  <FileQuestion size={16} className="mr-1 inline align-text-bottom text-accent" />
                  5 题定向摸底（仅覆盖已学章节）
                </h3>
                <span className="text-sm text-text-muted">
                  已作答 <span className="font-semibold text-text">{answeredCount}</span> / {quiz.length}
                </span>
              </div>

              <div className="space-y-3">
                {quiz.map((q, i) => (
                  <div key={q.id} className="card">
                    <div className="flex items-start gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm leading-relaxed text-text">
                          <MathText text={q.stem} />
                        </div>
                        <div className="mt-1 text-xs text-text-subtle">
                          关联知识点：{q.knowledgeName ?? q.knowledgeId}
                        </div>
                        <div className="mt-3 grid gap-1.5">
                          {q.options?.map((opt, idx) => {
                            const selected = q.answer === String(idx)
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => selectOption(q.id, idx)}
                                className={`flex items-center gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors ${
                                  selected
                                    ? 'border-accent bg-accent-soft text-accent'
                                    : 'border-border bg-white text-text hover:bg-surface-2'
                                }`}
                              >
                                <span
                                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] ${
                                    selected ? 'border-accent bg-accent text-white' : 'border-border-strong text-text-subtle'
                                  }`}
                                >
                                  {String.fromCharCode(65 + idx)}
                                </span>
                                <span className="min-w-0">
                                  <MathText text={opt} />
                                </span>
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
                <button type="button" className="btn-secondary" onClick={restart}>
                  <RotateCcw size={15} /> 重新调整进度
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!canSubmit}
                  onClick={submitQuiz}
                >
                  提交并生成诊断报告 <ArrowRight size={15} />
                </button>
              </div>
            </>
          ) : (
            result && <ReportView result={result} onRestart={restart} onOverview={() => navigate('/overview')} />
          )}
        </div>
      )}

      {step === 4 && !quiz && !loading && (
        <div className="card text-center text-sm text-text-muted">
          暂无题目，请返回上一步重新生成。
        </div>
      )}
    </div>
  )
}

/* ===================== 诊断报告视图 ===================== */

function ReportView({
  result,
  onRestart,
  onOverview,
}: {
  result: DiagnosticResult
  onRestart: () => void
  onOverview: () => void
}) {
  const { getKnowledgeNodes } = useApp()
  const { subjectId, direction } = result.survey
  const nodes = getKnowledgeNodes(subjectId, direction)
  const learned = nodes.filter((n) => n.isLearned)
  const weak = learned.filter((n) => n.isWeak)
  const correctCount = result.questions.filter((q) => q.correct).length
  const currentTitle =
    getChapters(subjectId, direction).find((c) => c.id === result.survey.currentChapterId)?.title ?? '—'

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent-soft text-accent">
            <BarChart3 size={28} />
          </div>
          <div>
            <div className="text-xs text-text-muted">本次摸底得分</div>
            <div className="text-3xl font-bold text-text">
              {result.report.overallScore}
              <span className="text-base font-normal text-text-subtle"> / 100</span>
            </div>
            <div className="text-xs text-text-subtle">
              答对 {correctCount} / {result.questions.length} 题 · 仅覆盖已学章节（截至：{currentTitle}）
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={onOverview}>
            查看学习概览 <ArrowRight size={14} />
          </button>
          <Link to="/plan" className="btn-primary">
            前往制定专属课表 <CalendarDays size={14} />
          </Link>
        </div>
      </div>

      <div className="card">
        <h3 className="font-semibold text-text">评估总结</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-text-muted">{result.report.summary}</p>
      </div>

      {/* 逐题复盘 */}
      <div className="card">
        <h3 className="font-semibold text-text">逐题对错复盘</h3>
        <div className="mt-3 space-y-3">
          {result.questions.map((q, i) => {
            const correctIdx = Number(q.referenceAnswer)
            return (
              <div
                key={q.id}
                className={`rounded-md border p-3 ${
                  q.correct ? 'border-success/40 bg-success-soft/30' : 'border-danger/40 bg-danger-soft/30'
                }`}
              >
                <div className="flex items-start gap-2">
                  {q.correct ? (
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" />
                  ) : (
                    <XCircle size={16} className="mt-0.5 shrink-0 text-danger" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm leading-relaxed text-text">
                      <span className="mr-1 font-medium">{i + 1}.</span>
                      <MathText text={q.stem} />
                    </div>
                    {q.options && (
                      <div className="mt-2 space-y-1">
                        {q.options.map((opt, idx) => {
                          const isCorrect = idx === correctIdx
                          const isUser = q.answer === String(idx)
                          return (
                            <div
                              key={idx}
                              className={`flex items-center gap-2 rounded px-2 py-1 text-xs ${
                                isCorrect
                                  ? 'bg-success-soft text-success'
                                  : isUser
                                    ? 'bg-danger-soft text-danger'
                                    : 'text-text-muted'
                              }`}
                            >
                              <span className="font-medium">{String.fromCharCode(65 + idx)}.</span>
                              <MathText text={opt} />
                              {isCorrect && <span className="ml-auto">正确答案</span>}
                              {isUser && !isCorrect && <span className="ml-auto">你的选择</span>}
                            </div>
                          )
                        })}
                      </div>
                    )}
                    {q.explanation && (
                      <div className="mt-2 rounded bg-white/70 px-2 py-1.5 text-xs leading-relaxed text-text-muted">
                        <span className="font-medium text-text">解析：</span>
                        <MathText text={q.explanation} />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 掌握度画像 + 薄弱点 */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <h3 className="font-semibold text-text">已学范围掌握度画像</h3>
          <p className="mt-0.5 text-xs text-text-subtle">共 {learned.length} 个已学知识点</p>
          <div className="mt-3 space-y-1.5">
            {learned.slice(0, 10).map((n) => (
              <div key={n.id} className="flex items-center gap-2">
                <span className="w-40 truncate text-xs text-text">{n.name}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className={`h-full rounded-full ${n.isWeak ? 'bg-danger' : 'bg-success'}`}
                    style={{ width: `${n.masteryScore}%` }}
                  />
                </div>
                <span
                  className={`w-9 text-right text-xs font-medium ${
                    n.isWeak ? 'text-danger' : 'text-success'
                  }`}
                >
                  {n.masteryScore}
                </span>
              </div>
            ))}
            {learned.length > 10 && (
              <div className="text-xs text-text-subtle">还有 {learned.length - 10} 个知识点，详见学习概览。</div>
            )}
          </div>
        </div>

        <div className="card">
          <h3 className="font-semibold text-text">识别出的薄弱知识点</h3>
          {weak.length === 0 ? (
            <p className="mt-2 text-sm text-text-muted">暂未发现明显薄弱点，继续保持。</p>
          ) : (
            <ul className="mt-2 divide-y divide-border">
              {weak.map((n) => (
                <li key={n.id} className="flex items-center justify-between py-2">
                  <span className="text-sm text-text">{n.name}</span>
                  <span className="text-sm font-medium text-danger">{n.masteryScore} 分</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-secondary text-xs" onClick={onRestart}>
              <RotateCcw size={13} /> 重新摸底
            </button>
            <button type="button" className="btn-ghost text-xs" onClick={onOverview}>
              查看学习概览 <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
