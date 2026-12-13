import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Sparkles,
  Target,
} from 'lucide-react'
import { CURRICULUM_LIST, getChapters } from '@/data/curriculum'
import { useApp } from '@/store/appContext'
import {
  computeOverallMastery,
  filterReviewDueNodes,
  filterWeakNodes,
} from '@/lib/mastery'
import {
  ENGLISH_DIRECTION_LABELS,
  GRADE_LABELS,
  MASTERY_LEVEL_LABELS,
  SUBJECT_LABELS,
} from '@/types/study'
import type { EnglishDirection, MasteryLevel, SubjectId } from '@/types/study'
import { KnowledgeMap } from '@/components/KnowledgeMap'
import { computeGrowthSummary } from '@/lib/growth'

const SUBJECT_ACCENT: Record<SubjectId, string> = {
  advanced_math: 'var(--color-math)',
  finance: 'var(--color-finance)',
  english: 'var(--color-english)',
}

const LEVEL_STYLE: Record<MasteryLevel, string> = {
  unassessed: 'bg-surface-2 text-text-muted',
  evaluating: 'bg-info-soft text-info',
  weak: 'bg-danger-soft text-danger',
  basic: 'bg-accent-soft text-accent',
  mastered: 'bg-success-soft text-success',
}

function greetingByHour(hour: number): string {
  if (hour < 6) return '夜深了，注意休息'
  if (hour < 11) return '早上好，今天也推进一点吧'
  if (hour < 14) return '中午好，先做一个小任务吧'
  if (hour < 18) return '下午好，今天也推进一点吧'
  return '晚上好，今天也推进一点吧'
}

/** 会话内缓存问候语，避免在渲染期直接读取系统时间 */
let cachedGreeting: string | null = null
function currentGreeting(): string {
  if (cachedGreeting === null) {
    cachedGreeting = greetingByHour(new Date().getHours())
  }
  return cachedGreeting
}

function MasteryRing({ score }: { score: number | null }) {
  const r = 42
  const circumference = 2 * Math.PI * r
  const ratio = score === null ? 0 : score / 100
  return (
    <div className="relative h-28 w-28">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="var(--color-surface-2)"
          strokeWidth="8"
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - ratio * circumference}
          style={{ transition: 'stroke-dashoffset 0.6s ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {score === null ? (
          <>
            <span className="text-sm font-semibold text-text">评估中</span>
            <span className="text-[10px] text-text-muted">尚无结论</span>
          </>
        ) : (
          <>
            <span className="text-2xl font-bold text-text">{score}</span>
            <span className="text-[10px] text-text-muted">掌握度</span>
          </>
        )}
      </div>
    </div>
  )
}

export function Overview() {
  const {
    activeAccount,
    getKnowledgeNodes,
    getProgress,
    getLatestDiagnostic,
    getStudyPlan,
    getAttempts,
    getMistakes,
    toggleStudyTask,
    quizDrafts,
    diagnosticDrafts,
    setActiveAccount,
  } = useApp()
  const [subject, setSubject] = useState<SubjectId>('advanced_math')
  const [engDirection, setEngDirection] = useState<EnglishDirection>('cet4')
  const navigate = useNavigate()

  const effDirection = subject === 'english' ? engDirection : undefined
  const nodes = useMemo(
    () => getKnowledgeNodes(subject, effDirection),
    [getKnowledgeNodes, subject, effDirection],
  )
  const progress = getProgress(subject, effDirection)
  const hasDiagnostic = getLatestDiagnostic(subject, effDirection) !== null

  const learned = useMemo(() => nodes.filter((node) => node.isLearned), [nodes])
  const overall = computeOverallMastery(learned)
  const weakList = useMemo(
    () =>
      filterWeakNodes(learned)
        .slice()
        .sort((a, b) => a.masteryScore - b.masteryScore),
    [learned],
  )
  const dueList = useMemo(() => filterReviewDueNodes(learned), [learned])
  const growth = useMemo(
    () =>
      computeGrowthSummary({
        attempts: getAttempts(subject, effDirection),
        mistakes: getMistakes(subject, effDirection),
        nodes,
        plan: getStudyPlan(subject, effDirection),
      }),
    [getAttempts, getMistakes, getStudyPlan, subject, effDirection, nodes],
  )

  const currentChapterTitle = useMemo(() => {
    if (!progress?.currentChapterId) return null
    return (
      getChapters(subject, effDirection).find((chapter) => chapter.id === progress.currentChapterId)
        ?.title ?? null
    )
  }, [progress, subject, effDirection])

  const plan = getStudyPlan(subject, effDirection)
  const planCompletedCount = plan?.tasks.filter((task) => task.completed).length ?? 0
  const planPercent = plan?.tasks.length
    ? Math.round((planCompletedCount / plan.tasks.length) * 100)
    : 0

  /** 当前学科今日（第一个未完成的计划日）待办 */
  const todayTasks = useMemo(() => {
    if (!plan) return []
    const pendingDays = plan.tasks.filter((task) => !task.completed).map((task) => task.dayIndex)
    if (pendingDays.length === 0) return []
    const day = Math.min(...pendingDays)
    return plan.tasks.filter((task) => task.dayIndex === day)
  }, [plan])
  const todayDoneMinutes = todayTasks
    .filter((task) => task.completed)
    .reduce((sum, task) => sum + task.minutes, 0)
  const todayTotalMinutes = todayTasks.reduce((sum, task) => sum + task.minutes, 0)

  /** 未完成的练习草稿（任何学科，取最近一次） */
  const unfinishedQuiz = useMemo(() => {
    const list = Object.values(quizDrafts)
      .filter(
        (draft) =>
          draft.accountId === activeAccount.id && !draft.archived && draft.questions.length > 0,
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return (
      list.find((draft) =>
        draft.questions.some((question) =>
          question.type === 'choice'
            ? !draft.states[question.id]?.graded
            : !draft.states[question.id]?.grade,
        ),
      ) ?? null
    )
  }, [quizDrafts, activeAccount.id])

  /** 未完成的测水平草稿 */
  const unfinishedDiagnostic = useMemo(() => {
    const list = Object.values(diagnosticDrafts)
      .filter(
        (draft) =>
          draft.accountId === activeAccount.id &&
          Boolean(draft.questions && draft.questions.length > 0),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return (
      list.find((draft) => (draft.questions ?? []).some((question) => question.answer === '')) ??
      null
    )
  }, [diagnosticDrafts, activeAccount.id])

  const unfinishedQuizProgress = unfinishedQuiz
    ? {
        subjectLabel: SUBJECT_LABELS[unfinishedQuiz.subjectId],
        done: unfinishedQuiz.questions.filter((question) =>
          question.type === 'choice'
            ? unfinishedQuiz.states[question.id]?.graded
            : unfinishedQuiz.states[question.id]?.grade,
        ).length,
        total: unfinishedQuiz.questions.length,
        updatedAt: unfinishedQuiz.updatedAt,
      }
    : null
  const unfinishedDiagProgress = unfinishedDiagnostic
    ? {
        subjectLabel: SUBJECT_LABELS[unfinishedDiagnostic.subjectId],
        done: (unfinishedDiagnostic.questions ?? []).filter(
          (question) => question.answer !== '',
        ).length,
        total: (unfinishedDiagnostic.questions ?? []).length,
        updatedAt: unfinishedDiagnostic.updatedAt,
      }
    : null

  const resumeTarget =
    unfinishedQuizProgress &&
    (!unfinishedDiagProgress ||
      unfinishedQuizProgress.updatedAt >= unfinishedDiagProgress.updatedAt)
      ? { kind: 'quiz' as const, ...unfinishedQuizProgress }
      : unfinishedDiagProgress
        ? { kind: 'diagnostic' as const, ...unfinishedDiagProgress }
        : null

  const isDemo = activeAccount.isGuest && !hasDiagnostic
  const isBlank = learned.length === 0 && !plan && !resumeTarget && !hasDiagnostic
  const allPlanDone = Boolean(plan && plan.tasks.length > 0 && planCompletedCount === plan.tasks.length)

  const greeting = currentGreeting()

  return (
    <div className="space-y-6">
      {/* 问候与身份 */}
      <section className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-text-muted">
              {greeting}
              {activeAccount.isGuest ? ' · 游客体验模式' : `，${activeAccount.nickname}`}
            </p>
            <h2 className="mt-1 text-2xl font-semibold text-text md:text-[28px]">
              我的学习情况
            </h2>
            <p className="mt-1 text-sm text-text-muted">
              当前学段：{GRADE_LABELS[activeAccount.grade]}
              {currentChapterTitle ? ` · 已学至：${currentChapterTitle}` : ''}
            </p>
          </div>
          {activeAccount.isGuest && (
            <span className="chip bg-warning-soft text-warning">
              <Sparkles size={12} /> 游客体验模式
            </span>
          )}
        </div>
      </section>

      {isBlank && !activeAccount.isGuest && (
        <section className="card flex flex-wrap items-center justify-between gap-3 border-accent/30 bg-accent-soft/30">
          <div className="min-w-0 flex-1">
            <h3 className="inline-flex items-center gap-2 font-semibold text-text">
              <Sparkles size={16} className="text-accent" /> 先看看 7 天示例学习档案
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-text-muted">
              用一个大一学生连续学习 7 天的完整记录，1 分钟看懂五态掌握地图、错题、课堂总结与课表；示例数据与你的个人账号完全隔离，随时可切回从零开始。
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary shrink-0"
            onClick={() => setActiveAccount('guest')}
          >
            体验 7 天示例学习档案 <ArrowRight size={14} />
          </button>
        </section>
      )}

      {/* 第一屏动态主任务卡 */}
      <section className="card space-y-4 border-accent/30">
        {resumeTarget ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-accent">继续上次的进度</p>
                <h3 className="mt-1 text-lg font-semibold text-text md:text-xl">
                  {resumeTarget.subjectLabel} ·{' '}
                  {resumeTarget.kind === 'quiz' ? '练习还没做完' : '测评还没做完'}
                </h3>
                <p className="mt-1 text-sm text-text-muted">
                  已完成 {resumeTarget.done} / {resumeTarget.total} 题，接着做就能保留已有作答。
                </p>
              </div>
              <div className="h-2 w-full max-w-[220px] overflow-hidden rounded-full bg-surface-2">
                <div
                  className="h-full rounded-full bg-accent transition-all"
                  style={{
                    width: `${Math.round((resumeTarget.done / Math.max(1, resumeTarget.total)) * 100)}%`,
                  }}
                />
              </div>
            </div>
            <Link
              to={resumeTarget.kind === 'quiz' ? '/quiz' : '/subject'}
              className="btn-primary"
            >
              {resumeTarget.kind === 'quiz' ? '继续上次练习' : '继续未完测评'} <ArrowRight size={15} />
            </Link>
          </>
        ) : plan && todayTasks.length > 0 ? (
          <>
            <div>
              <p className="text-xs font-medium text-accent">今日学习</p>
              <h3 className="mt-1 text-lg font-semibold text-text md:text-xl">
                {SUBJECT_LABELS[subject]} · 今天还有 {todayTasks.filter((task) => !task.completed).length} 项待办
              </h3>
              <p className="mt-1 inline-flex items-center gap-1 text-sm text-text-muted">
                <Clock size={14} /> 已完成 {todayDoneMinutes} / {todayTotalMinutes} 分钟
              </p>
            </div>
            <ul className="space-y-2">
              {todayTasks.slice(0, 4).map((task) => (
                <li
                  key={task.id}
                  className="flex items-center gap-3 rounded-md bg-surface-2 px-3 py-2.5"
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: SUBJECT_ACCENT[subject] }}
                  />
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={task.completed}
                    aria-label={`完成打卡：${task.title}`}
                    onClick={() => toggleStudyTask(subject, effDirection, task.id)}
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                      task.completed
                        ? 'border-success bg-success text-white'
                        : 'border-border-strong bg-white hover:border-accent'
                    }`}
                  >
                    {task.completed && <Check size={13} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate text-sm ${
                        task.completed ? 'text-text-subtle line-through' : 'text-text'
                      }`}
                    >
                      第 {task.dayIndex} 天 · {task.title}
                    </div>
                    {task.knowledgeName && (
                      <div className="mt-0.5 truncate text-xs text-text-muted">
                        {task.knowledgeName}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 text-xs text-text-muted">{task.minutes} 分钟</span>
                </li>
              ))}
            </ul>
            {dueList.length > 0 && (
              <div className="flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>
                  {dueList[0].name} 已有 {dueList[0].daysSincePractice ?? 0}{' '}
                  天未复习，建议进行 3 分钟快测（共 {dueList.length} 个知识点到期）。
                </span>
              </div>
            )}
            <Link to="/plan" className="btn-primary">
              开始今日学习 <ArrowRight size={15} />
            </Link>
          </>
        ) : allPlanDone ? (
          <>
            <div>
              <p className="text-xs font-medium text-success">今日计划已完成</p>
              <h3 className="mt-1 text-lg font-semibold text-text md:text-xl">
                今天完成了 {planCompletedCount} 项任务，累计 {plan?.tasks.reduce((sum, task) => sum + task.minutes, 0) ?? 0} 分钟
              </h3>
              <p className="mt-1 text-sm text-text-muted">
                {dueList.length > 0
                  ? `还有 ${dueList.length} 个知识点到期复习，可顺手做一组快测。`
                  : '保持当前节奏即可，明天会继续按计划推进。'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/quiz" className="btn-primary">
                自由巩固练习 <ArrowRight size={15} />
              </Link>
              <Link to="/plan" className="btn-secondary">
                查看完整课表
              </Link>
            </div>
          </>
        ) : dueList.length > 0 ? (
          <>
            <div>
              <p className="text-xs font-medium text-warning">到期复习</p>
              <h3 className="mt-1 text-lg font-semibold text-text md:text-xl">
                有 {dueList.length} 个知识点该复习了
              </h3>
              <p className="mt-1 text-sm text-text-muted">
                到期最久的是“{dueList[0].name}”，已有 {dueList[0].daysSincePractice ?? 0} 天未复习。
                做一组 3 分钟快测就能确认是否还记得。
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/quiz" className="btn-primary">
                开始 3 分钟快测 <ArrowRight size={15} />
              </Link>
              <Link to="/plan" className="btn-secondary">
                去排每日课表
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-accent">从这里开始</p>
                <h3 className="mt-1 text-lg font-semibold text-text md:text-xl">
                  三步建立你的专属学习闭环
                </h3>
                <ol className="mt-2 space-y-1 text-sm text-text-muted">
                  <li>1. 选择学科，填写本/研年级与已学进度；</li>
                  <li>2. 做 5 道测评题，形成你的学习情况；</li>
                  <li>3. 生成专属每日课表，按天打卡推进。</li>
                </ol>
                <p className="mt-2 text-xs text-text-subtle">
                  右上角可随时切换到游客示范账号快速预览完整效果。
                </p>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {CURRICULUM_LIST.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubject(item.id)}
                  className={`flex items-center gap-2 rounded-md border-[1.5px] px-3 py-2.5 text-left text-sm transition-colors ${
                    subject === item.id
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-white text-text hover:bg-surface-2'
                  }`}
                >
                  <BookOpenCheck size={15} style={{ color: SUBJECT_ACCENT[item.id] }} />
                  {item.name}
                  {subject === item.id && <Check size={14} className="ml-auto" />}
                </button>
              ))}
            </div>
            <Link to="/subject" className="btn-primary">
              开始第一次水平测评 <ArrowRight size={15} />
            </Link>
          </>
        )}
      </section>

      {/* 学科切换 */}
      <div className="flex flex-wrap items-center gap-2">
        {CURRICULUM_LIST.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSubject(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
              subject === item.id
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-white text-text-muted hover:bg-surface-2'
            }`}
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: SUBJECT_ACCENT[item.id] }}
            />
            {item.name}
          </button>
        ))}
      </div>

      {subject === 'english' && (
        <div className="flex flex-wrap gap-2">
          {(['cet4', 'cet6', 'ielts'] as EnglishDirection[]).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setEngDirection(item)}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                engDirection === item
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-white text-text-muted hover:bg-surface-2'
              }`}
            >
              {ENGLISH_DIRECTION_LABELS[item]}
            </button>
          ))}
        </div>
      )}

      {isBlank ? null : learned.length === 0 ? (
        <section className="card text-center">
          <img
            src="./assets/empty-study.jpg"
            alt=""
            aria-hidden="true"
            className="mx-auto mb-3 h-28 w-auto rounded-lg object-cover mix-blend-multiply"
          />
          <h3 className="text-base font-semibold text-text">
            {isDemo ? '游客示范数据加载中' : '还没有你的学习情况'}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-text-muted">
            请到“选学科测水平”完成本/研年级填写与 5 题测评，系统会自动生成你的学习情况与专属课表。
          </p>
          <Link to="/subject" className="btn-primary mt-4">
            去测测我的水平 <ArrowRight size={15} />
          </Link>
        </section>
      ) : (
        <>
          <section className="grid gap-4 md:grid-cols-3">
            <div className="card flex items-center gap-4">
              <MasteryRing score={overall.average} />
              <div>
                <div className="text-sm text-text-muted">
                  {SUBJECT_LABELS[subject]}
                  {effDirection ? ` · ${ENGLISH_DIRECTION_LABELS[effDirection]}` : ''} 整体掌握度
                </div>
                <div className="mt-1 text-2xl font-bold text-text">
                  {overall.average === null ? (
                    <span className="text-base font-semibold">
                      评估中（已测 {overall.evaluatingCount} 个知识点）
                    </span>
                  ) : (
                    <>
                      {overall.average}
                      <span className="text-base font-normal text-text-muted">/100</span>
                    </>
                  )}
                </div>
                <div className="mt-0.5 text-xs text-text-muted">
                  {isDemo
                    ? '示例数据（演示用）'
                    : `仅统计已形成结论的 ${overall.assessedCount} 个知识点`}
                </div>
              </div>
            </div>

            <div className="card">
              <div className="flex items-center gap-2 text-text-muted">
                <CheckCircle2 size={16} className="text-success" />
                <span className="text-sm">已学知识点</span>
              </div>
              <div className="mt-2 text-2xl font-bold text-text">{learned.length}</div>
              <div className="mt-1 text-xs text-text-muted">
                已形成结论 {overall.assessedCount} · 评估中 {overall.evaluatingCount} · 已学待测{' '}
                {overall.unassessedCount}
              </div>
            </div>

            <div className="card">
              <div className="flex items-center gap-2 text-text-muted">
                <AlertTriangle size={16} className="text-warning" />
                <span className="text-sm">需要加强的知识点</span>
              </div>
              <div className="mt-2 text-2xl font-bold text-text">{weakList.length}</div>
              <div className="mt-1 text-xs text-text-muted">
                {dueList.length > 0 ? `${dueList.length} 个知识点到期复习` : '课表会优先安排复盘'}
              </div>
            </div>
          </section>

          <section className="card">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-text">
                {SUBJECT_LABELS[subject]}
                {effDirection ? ` · ${ENGLISH_DIRECTION_LABELS[effDirection]}` : ''} · 需要加强 Top 5
              </h3>
              <Link to="/quiz" className="btn-ghost text-xs">
                专练薄弱点 <ArrowRight size={13} />
              </Link>
            </div>
            {weakList.length === 0 ? (
              <p className="mt-3 text-sm text-text-muted">
                {isDemo
                  ? '示例数据中暂无需要加强的知识点，完成真实测评后会展示你的情况。'
                  : '暂未发现需要加强的知识点，继续保持。'}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {weakList.slice(0, 5).map((node) => (
                  <li key={node.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm text-text">{node.name}</div>
                      {node.masteryBasis && (
                        <div className="mt-0.5 text-xs text-text-muted">{node.masteryBasis}</div>
                      )}
                    </div>
                    <span className={`chip ${LEVEL_STYLE[node.masteryLevel ?? 'weak']}`}>
                      {MASTERY_LEVEL_LABELS[node.masteryLevel ?? 'weak']} · {node.masteryScore} 分
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <h3 className="font-semibold text-text">最近成长</h3>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-muted">
              <span>
                本周答对 <b className="text-text">{growth.weekCorrect}</b> 题
              </span>
              <span>
                新掌握 <b className="text-text">{growth.newlyMastered}</b> 个知识点
              </span>
              <span>
                连续打卡 <b className="text-text">{growth.streakDays}</b> 天
              </span>
            </div>
            {growth.highlights.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {growth.highlights.map((highlight) => (
                  <span key={highlight} className="chip bg-success-soft text-success">
                    {highlight}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-text">个人知识掌握地图</h3>
              <Link to="/subject" className="btn-ghost text-xs">
                调整已学进度 <ArrowRight size={13} />
              </Link>
            </div>
            <p className="mt-1 text-xs text-text-muted">
              点击任一知识点查看详情与掌握度证据，可一键发起专项练习。未学知识点灰显，不纳入测评与排课。
            </p>
            <div className="mt-3">
              <KnowledgeMap
                subjectId={subject}
                direction={effDirection}
                onPracticeNode={(nodeId) =>
                  navigate(
                    `/quiz?subject=${subject}&target=${nodeId}${
                      effDirection ? `&direction=${effDirection}` : ''
                    }`,
                  )
                }
              />
            </div>
          </section>

          {dueList.length > 0 && (
            <section className="card">
              <h3 className="inline-flex items-center gap-2 font-semibold text-text">
                <Clock size={16} className="text-warning" /> 到期复习提醒
              </h3>
              <ul className="mt-3 space-y-2">
                {dueList.slice(0, 4).map((node) => (
                  <li
                    key={node.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-warning-soft px-3 py-2 text-xs text-warning"
                  >
                    <span className="font-medium">{node.name}</span>
                    <span>
                      已有 {node.daysSincePractice ?? 0} 天未复习 ·{' '}
                      {node.reviewUrgency === 'urgent' ? '建议立即复习' : '建议尽快复习'}
                    </span>
                  </li>
                ))}
              </ul>
              <Link to="/quiz" className="btn-secondary mt-3 text-xs">
                进行 3 分钟快测 <ArrowRight size={13} />
              </Link>
            </section>
          )}
        </>
      )}

      {/* 课表进度 */}
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="inline-flex items-center gap-2 font-semibold text-text">
              <CalendarDays size={17} className="text-accent" /> 当前学习计划
            </h3>
            <p className="mt-1 text-xs text-text-muted">
              {SUBJECT_LABELS[subject]}
              {effDirection ? ` · ${ENGLISH_DIRECTION_LABELS[effDirection]}` : ''}
            </p>
          </div>
          {plan && (
            <Link to="/plan" className="btn-ghost text-xs">
              查看完整课表 <ArrowRight size={13} />
            </Link>
          )}
        </div>

        {plan ? (
          <>
            <div className="mt-4 flex items-center justify-between text-sm text-text-muted">
              <span>
                已完成 {planCompletedCount} / {plan.tasks.length} 项任务
              </span>
              <span className="font-semibold text-accent">{planPercent}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${planPercent}%` }}
              />
            </div>
            {plan.strategyNote && (
              <p className="mt-3 text-xs leading-relaxed text-text-muted">{plan.strategyNote}</p>
            )}
            {todayTasks.length === 0 && (
              <p className="mt-3 inline-flex items-center gap-1 text-sm text-success">
                <Check size={14} /> 全部任务已完成，保持当前节奏。
              </p>
            )}
          </>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface-2 px-4 py-3">
            <p className="text-sm text-text-muted">
              还没有当前学科的课表，按你的学习情况与时间一键生成。
            </p>
            <Link to="/plan" className="btn-primary text-xs">
              去定制专属课表
            </Link>
          </div>
        )}
      </section>

      {!plan && learned.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-accent-soft px-4 py-3 text-sm text-accent">
          <span className="inline-flex items-center gap-2">
            <Target size={15} /> 想要更贴合薄弱点的安排？按天数与每日时长生成动态课表。
          </span>
          <Link to="/plan" className="btn-secondary text-xs">
            生成课表
          </Link>
        </div>
      )}
    </div>
  )
}
