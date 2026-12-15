import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  GraduationCap,
  Loader2,
  Sparkles,
  Target,
} from 'lucide-react'
import { CURRICULUM_LIST, getChapters } from '@/data/curriculum'
import { generateStudyPlan } from '@/services/aiClient'
import { useApp } from '@/store/appContext'
import { buildBilibiliSearchUrl } from '@/lib/bilibili'
import { bilibiliSubjectKeyword } from '@/data/bilibiliCourses'
import { effectiveDailyMinutes, effectiveTotalDays, examCountdownDays, rolloverUnfinishedTasks } from '@/lib/planner'
import type { StudyPlanParams } from '@/lib/planner'
import { getPublicQuotaSnapshot } from '@/lib/publicQuota'
import { resolveLearnedKnowledgeIds } from '@/lib/diagnostic'
import { computeGrowthSummary } from '@/lib/growth'
import { QuotaCostHint, QuotaExhaustedBanner } from '@/components/QuotaHint'
import {
  ENGLISH_DIRECTION_LABELS,
  GOAL_LABELS,
  GRADE_LABELS,
  SUBJECT_LABELS,
} from '@/types/study'
import type {
  EnglishDirection,
  GoalLevel,
  StudyPlan,
  StudyTask,
  SubjectId,
} from '@/types/study'

const TYPE_LABEL: Record<StudyTask['type'], string> = {
  review: '复盘薄弱点',
  new_chapter: '推进新课',
  practice: '专项练习',
}

const TYPE_STYLE: Record<StudyTask['type'], string> = {
  review: 'bg-warning-soft text-warning',
  new_chapter: 'bg-info-soft text-info',
  practice: 'bg-accent-soft text-accent',
}

type PlanFilter = 'all' | 'pending' | 'review' | 'new_chapter'

const FILTER_OPTIONS: { id: PlanFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'pending', label: '仅看未完成' },
  { id: 'review', label: '仅看复盘薄弱点' },
  { id: 'new_chapter', label: '仅看推进新课' },
]

export function DailyPlan() {
  const {
    activeAccount,
    getProgress,
    getKnowledgeNodes,
    getAttempts,
    getMistakes,
    getLatestDiagnostic,
    getStudyPlan,
    saveStudyPlan,
    patchStudyPlan,
    toggleStudyTask,
  } = useApp()
  const [subject, setSubject] = useState<SubjectId>('advanced_math')
  const [direction, setDirection] = useState<EnglishDirection>('cet4')
  const [totalDays, setTotalDays] = useState(7)
  const [dailyMinutes, setDailyMinutes] = useState(60)
  const [goal, setGoal] = useState<GoalLevel>('proficient')
  const [examDate, setExamDate] = useState('')
  const [fastMode, setFastMode] = useState(false)
  const [weeklyMinutes, setWeeklyMinutes] = useState<
    [number, number, number, number, number, number, number]
  >([60, 60, 60, 60, 60, 30, 30])
  const [showWeekly, setShowWeekly] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [filter, setFilter] = useState<PlanFilter>('all')
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [planFallbackReason, setPlanFallbackReason] = useState<string | null>(null)
  const [generationError, setGenerationError] = useState<string | null>(null)

  const effDirection = subject === 'english' ? direction : undefined
  const chapters = useMemo(() => getChapters(subject, effDirection), [subject, effDirection])
  const progress = getProgress(subject, effDirection)
  const latest = getLatestDiagnostic(subject, effDirection)
  const nodes = getKnowledgeNodes(subject, effDirection)
  const plan = getStudyPlan(subject, effDirection)
  const currentChapterId = progress?.currentChapterId ?? latest?.survey.currentChapterId ?? null
  const currentChapter = chapters.find((chapter) => chapter.id === currentChapterId)
  const weakNodes = nodes
    .filter((node) => node.isLearned && (node.masteryLevel ?? 'unassessed') === 'weak')
    .sort((a, b) => a.masteryScore - b.masteryScore)
  // V1.2：按精确到知识点的已学范围推导未学章节，排课与摸底不超纲
  const learnedIds = useMemo(
    () => new Set(resolveLearnedKnowledgeIds(subject, effDirection, progress ?? null)),
    [subject, effDirection, progress],
  )
  const unlearnedChapters = chapters.filter((chapter) =>
    chapter.knowledge.some((k) => !learnedIds.has(k.id)),
  )
  const displayGrade = latest?.survey.grade ?? activeAccount.grade
  const countdown = plan ? examCountdownDays(plan) : null
  const growth = useMemo(
    () =>
      computeGrowthSummary({
        attempts: getAttempts(subject, effDirection),
        mistakes: getMistakes(subject, effDirection),
        nodes,
        plan,
      }),
    [getAttempts, getMistakes, subject, effDirection, nodes, plan],
  )

  // 未完任务顺延：加载课表时，把今天之前仍未完成的任务自动挪到今天
  useEffect(() => {
    if (!plan) return
    const rolled = rolloverUnfinishedTasks(plan)
    if (rolled !== plan) {
      patchStudyPlan(subject, effDirection, { tasks: rolled.tasks })
    }
  }, [plan, subject, effDirection, patchStudyPlan])

  const completedCount = plan?.tasks.filter((task) => task.completed).length ?? 0
  const totalTaskCount = plan?.tasks.length ?? 0
  const completionPercent = totalTaskCount ? Math.round((completedCount / totalTaskCount) * 100) : 0

  async function handleGenerate() {
    setLoading(true)
    setGenerationError(null)
    setNotice(null)
    setPlanFallbackReason(null)
    // V1.2.2：按星期分配若 7 天全为 0 分钟，拦截并提示，绝不产出空课表
    if (showWeekly && weeklyMinutes.every((m) => m <= 0)) {
      setGenerationError('按星期分配不能 7 天全部为 0 分钟，请至少保留 1 天用于学习。')
      setLoading(false)
      return
    }
    const rawParams: StudyPlanParams = {
      grade: displayGrade,
      gradeLabel: GRADE_LABELS[displayGrade],
      subjectId: subject,
      subjectLabel: SUBJECT_LABELS[subject],
      direction: effDirection,
      directionLabel: effDirection ? ENGLISH_DIRECTION_LABELS[effDirection] : undefined,
      totalDays,
      dailyMinutes,
      goal,
      currentChapterId,
      currentChapterTitle: currentChapter?.title ?? '尚未设置已学进度',
      learnedWeakNodes: weakNodes,
      unlearnedChapters,
      allChapters: chapters,
      examDate: examDate || undefined,
      weeklyMinutes: showWeekly ? weeklyMinutes : undefined,
      fastMode,
      startDate: new Date().toISOString(),
    }
    // V1.2.2：与本地引擎同源的有效总天数 / 基础时长（examDate 倒计时 / 夹取），保证 AI 与本地口径一致
    const params: StudyPlanParams = {
      ...rawParams,
      totalDays: effectiveTotalDays(rawParams),
      dailyMinutes: effectiveDailyMinutes(rawParams),
    }
    try {
      const { plan: nextPlan, fallbackReason } = await generateStudyPlan(
        params,
        activeAccount.aiConfig.deepseek,
        activeAccount.id,
      )
      saveStudyPlan(nextPlan)
      setFormOpen(false)
      setFilter('all')
      setPlanFallbackReason(fallbackReason ?? null)
      setNotice(
        nextPlan.source === 'deepseek'
          ? 'DeepSeek 专属课表已生成。'
          : nextPlan.source === 'public'
            ? getPublicQuotaSnapshot().passcodeUnlocked
              ? '公共免费真 AI 已生成专属课表（通行码已解锁 · 不消耗公共额度）。'
              : '公共免费真 AI 已生成专属课表（本次消耗 1 次免费体验额度）。'
            : '智能动态课表已生成，每天任务时长已按你的投入自动分配。',
      )
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : '课表生成失败，请重试。')
    } finally {
      setLoading(false)
    }
  }

  function handleToggle(task: StudyTask) {
    if (!plan) return
    toggleStudyTask(subject, effDirection, task.id)
    if ((task.type === 'review' || task.type === 'practice') && task.knowledgeId) {
      setNotice(
        task.completed
          ? '已取消打卡。掌握度只由作答证据决定，不会因打卡增减。'
          : '已打卡，学习动作已记录。掌握度会随练习作答自动更新。',
      )
    } else if (task.type === 'new_chapter') {
      setNotice(task.completed ? '已取消新课打卡，已激活的已学状态会保留。' : '新课打卡完成，相关知识点已标记为已学并同步到首页。')
    } else {
      setNotice(task.completed ? '已取消打卡。' : '打卡完成，课表进度已更新。')
    }
  }

  function taskVisible(task: StudyTask): boolean {
    if (filter === 'pending') return !task.completed
    if (filter === 'review') return task.type === 'review'
    if (filter === 'new_chapter') return task.type === 'new_chapter'
    return true
  }

  const visibleDays = plan
    ? Array.from({ length: plan.totalDays }, (_, index) => index + 1).filter((day) =>
        plan.tasks.some((task) => task.dayIndex === day && taskVisible(task)),
      )
    : []

  return (
    <div className="space-y-6">
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1 text-xs text-accent">
              <CalendarDays size={13} /> 动态排课与每日打卡
            </p>
            <h2 className="mt-1 text-lg font-semibold text-text">我的专属每日课表</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {CURRICULUM_LIST.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSubject(item.id)
                  // V1.2.2：切换学科时清空旧课表的生成报错与兜底原因，避免残留误导
                  setGenerationError(null)
                  setPlanFallbackReason(null)
                  setNotice(null)
                  setFilter('all')
                }}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  subject === item.id
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-white text-text-muted hover:bg-surface-2'
                }`}
              >
                {item.name}
              </button>
            ))}
          </div>
        </div>

        {subject === 'english' && (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
            {(['cet4', 'cet6', 'ielts'] as EnglishDirection[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setDirection(item)
                  // V1.2.2：切换英语子方向时清空旧课表的生成报错与兜底原因，避免残留误导
                  setGenerationError(null)
                  setPlanFallbackReason(null)
                  setNotice(null)
                  setFilter('all')
                }}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  direction === item
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-white text-text-muted hover:bg-surface-2'
                }`}
              >
                {ENGLISH_DIRECTION_LABELS[item]}
              </button>
            ))}
          </div>
        )}

        <div className="mt-4">
          <QuotaExhaustedBanner provider="deepseek" config={activeAccount.aiConfig.deepseek} />
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryItem icon={<GraduationCap size={15} />} label="学段年级" value={GRADE_LABELS[displayGrade]} />
          <SummaryItem
            icon={<BookOpen size={15} />}
            label="当前进度"
            value={currentChapter ? `已学至：第 ${currentChapter.order} 章 ${currentChapter.title}` : '尚未测水平'}
          />
          <SummaryItem icon={<AlertTriangle size={15} />} label="已识别薄弱点" value={`${weakNodes.length} 个`} />
          <SummaryItem icon={<Target size={15} />} label="剩余未学章节" value={`${unlearnedChapters.length} 章`} />
        </div>

        {!latest && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-2 px-3 py-2 text-xs text-text-muted">
            <span>尚未完成水平测评，可先一键生成入门课表，或先测测我的水平以精准针对薄弱点排课。</span>
            <Link to="/subject" className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
              去测测我的水平 <ArrowRight size={12} />
            </Link>
          </div>
        )}
      </section>

      {notice && (
        <div role="status" className="rounded-md border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">
          {notice}
        </div>
      )}

      {plan && plan.source === 'demo' && planFallbackReason && (
        <div className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <div>
            <div className="font-medium">AI 排课未成功，已回退本地智能排课</div>
            <div className="mt-0.5 text-xs opacity-90">{planFallbackReason}</div>
            <div className="mt-0.5 text-xs opacity-90">
              请到“AI 服务设置”测试连通性，确认 AI 服务可用与账户余额后重新生成；也可直接使用下方本地智能课表。
            </div>
          </div>
        </div>
      )}

      {plan && (
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`chip ${plan.source === 'demo' ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'}`}>
                <Sparkles size={12} />{' '}
                {plan.source === 'deepseek'
                  ? 'DeepSeek 实时定制'
                  : plan.source === 'public'
                    ? '公共免费真 AI 定制'
                    : '智能演示排课'}
              </span>
              <span className="text-xs text-text-subtle">
                生成于 {new Date(plan.createdAt).toLocaleDateString('zh-CN')}
              </span>
            </div>
            <button type="button" className="btn-secondary text-xs" onClick={() => setFormOpen((open) => !open)}>
              {formOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              {formOpen ? '收起排课参数' : '调整参数重新排课'}
            </button>
          </div>
        </section>
      )}

      {(!plan || formOpen) && (
        <section className="card space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="font-semibold text-text">定制排课参数</h3>
              <p className="mt-1 text-xs text-text-muted">系统会结合你的学习情况，在修补薄弱点与推进新章节之间动态分配任务。</p>
            </div>
            {!plan && (
              <img
                src="./assets/empty-study.jpg"
                alt=""
                aria-hidden="true"
                className="hidden h-20 w-auto shrink-0 rounded-lg object-cover mix-blend-multiply sm:block"
              />
            )}
          </div>

          <ParameterGroup label="学习总天数（3～30 天）">
            <div className="flex flex-wrap items-center gap-2">
              {[7, 14, 21, 30].map((days) => (
                <ChoiceButton key={days} active={totalDays === days} onClick={() => setTotalDays(days)}>
                  {days} 天
                </ChoiceButton>
              ))}
              <input
                aria-label="自定义学习总天数"
                type="number"
                min={3}
                max={30}
                className="input w-24"
                value={totalDays}
                onChange={(event) => setTotalDays(Math.min(30, Math.max(3, Number(event.target.value) || 3)))}
              />
            </div>
          </ParameterGroup>

          <ParameterGroup label="每日投入时长（20～240 分钟）">
            <div className="flex flex-wrap items-center gap-2">
              {[30, 60, 90, 120].map((minutes) => (
                <ChoiceButton key={minutes} active={dailyMinutes === minutes} onClick={() => setDailyMinutes(minutes)}>
                  {minutes} 分钟
                </ChoiceButton>
              ))}
              <input
                aria-label="自定义每日投入时长"
                type="number"
                min={20}
                max={240}
                className="input w-24"
                value={dailyMinutes}
                onChange={(event) => setDailyMinutes(Math.min(240, Math.max(20, Number(event.target.value) || 20)))}
              />
            </div>
          </ParameterGroup>

          <ParameterGroup label="目标掌握程度">
            <div className="grid gap-2 sm:grid-cols-3">
              {(['pass', 'proficient', 'master'] as GoalLevel[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setGoal(item)}
                  className={`rounded-md border px-4 py-3 text-left text-sm transition-colors ${
                    goal === item
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-white text-text hover:bg-surface-2'
                  }`}
                >
                  <Target size={15} className="mb-1" />
                  {GOAL_LABELS[item]}
                </button>
              ))}
            </div>
          </ParameterGroup>

          <ParameterGroup label="考试倒计时（可选）">
            <div className="flex flex-wrap items-center gap-3">
              <input
                aria-label="考试日期"
                type="date"
                className="input w-auto"
                value={examDate}
                onChange={(event) => setExamDate(event.target.value)}
              />
              <label className="inline-flex items-center gap-2 text-sm text-text-muted">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-accent"
                  checked={fastMode}
                  onChange={(event) => setFastMode(event.target.checked)}
                />
                15 分钟快刷模式（每天只安排 15 分钟轻量任务）
              </label>
            </div>
            {examDate && (
              <p className="mt-1 text-xs text-text-subtle">
                将按今天到考试日的天数自动设定总天数，生成带倒计时的课表。
              </p>
            )}
          </ParameterGroup>

          <ParameterGroup label="按星期分配每日时长（可选）">
            <label className="inline-flex items-center gap-2 text-sm text-text-muted">
              <input
                type="checkbox"
                className="h-4 w-4 accent-accent"
                checked={showWeekly}
                onChange={(event) => setShowWeekly(event.target.checked)}
              />
              启用按星期分配（不启用则统一使用上方每日时长，填 0 表示当天休息）
            </label>
            {showWeekly && (
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                {['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((label, index) => (
                  <label key={label} className="flex flex-col gap-1 text-xs text-text-muted">
                    {label}
                    <input
                      type="number"
                      min={0}
                      max={240}
                      className="input"
                      value={weeklyMinutes[index]}
                      onChange={(event) =>
                        setWeeklyMinutes((prev) => {
                          const next = [...prev] as [
                            number,
                            number,
                            number,
                            number,
                            number,
                            number,
                            number,
                          ]
                          next[index] = Math.min(240, Math.max(0, Number(event.target.value) || 0))
                          return next
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            )}
          </ParameterGroup>

          {generationError && <p className="text-sm text-danger">{generationError}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn-primary w-full sm:w-auto" disabled={loading} onClick={handleGenerate}>
              {loading ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              {loading ? '正在生成专属课表…' : plan ? '按新参数重新生成课表' : '生成专属每日课表'}
            </button>
            <QuotaCostHint provider="deepseek" config={activeAccount.aiConfig.deepseek} />
          </div>
        </section>
      )}

      {plan && (
        <section className="card">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {countdown !== null && (
              <div className="flex items-center gap-2">
                <CalendarDays size={16} className="text-accent" />
                <span className="text-sm text-text-muted">
                  距考试还有{' '}
                  <span className={`text-lg font-semibold ${countdown <= 3 ? 'text-danger' : 'text-text'}`}>
                    {countdown}
                  </span>{' '}
                  天
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-muted">
              <span>
                本周答对 <b className="text-text">{growth.weekCorrect}</b> 题
              </span>
              <span>
                本周新掌握 <b className="text-text">{growth.newlyMastered}</b> 个知识点
              </span>
              <span>
                连续打卡 <b className="text-text">{growth.streakDays}</b> 天
              </span>
            </div>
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
      )}

      {plan && (
        <PlanBoard
          plan={plan}
          subjectId={subject}
          direction={effDirection}
          completedCount={completedCount}
          completionPercent={completionPercent}
          filter={filter}
          visibleDays={visibleDays}
          onFilterChange={setFilter}
          taskVisible={taskVisible}
          onToggle={handleToggle}
        />
      )}
    </div>
  )
}

function SummaryItem({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-md bg-surface-2 px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-xs text-text-subtle">
        {icon} {label}
      </div>
      <div className="mt-1 text-sm font-medium text-text">{value}</div>
    </div>
  )
}

function ParameterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  )
}

function ChoiceButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
        active ? 'border-accent bg-accent-soft text-accent' : 'border-border bg-white text-text-muted hover:bg-surface-2'
      }`}
    >
      {children}
    </button>
  )
}

function PlanBoard({
  plan,
  subjectId,
  direction,
  completedCount,
  completionPercent,
  filter,
  visibleDays,
  onFilterChange,
  taskVisible,
  onToggle,
}: {
  plan: StudyPlan
  subjectId: SubjectId
  direction?: EnglishDirection
  completedCount: number
  completionPercent: number
  filter: PlanFilter
  visibleDays: number[]
  onFilterChange: (filter: PlanFilter) => void
  taskVisible: (task: StudyTask) => boolean
  onToggle: (task: StudyTask) => void
}) {
  return (
    <>
      <section className="card">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-semibold text-text">课表总进度</h3>
            <p className="mt-1 text-xs text-text-subtle">
              {plan.totalDays} 天 · 每日 {plan.dailyMinutes} 分钟 · {GOAL_LABELS[plan.goal]}
            </p>
          </div>
          <div className="text-sm text-text-muted">
            已完成 <span className="font-semibold text-text">{completedCount}</span> / {plan.tasks.length} 项
            <span className="ml-2 font-semibold text-accent">{completionPercent}%</span>
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${completionPercent}%` }} />
        </div>
        {plan.strategyNote && <p className="mt-3 text-sm leading-relaxed text-text-muted">{plan.strategyNote}</p>}
      </section>

      <div className="flex flex-wrap gap-2">
        {FILTER_OPTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onFilterChange(item.id)}
            className={`rounded-full border px-3 py-1 text-xs transition-colors ${
              filter === item.id
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-white text-text-muted hover:bg-surface-2'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {visibleDays.map((day) => {
          const allDayTasks = plan.tasks.filter((task) => task.dayIndex === day)
          const dayTasks = allDayTasks.filter(taskVisible)
          const dayDone = allDayTasks.length > 0 && allDayTasks.every((task) => task.completed)
          return (
            <section key={day} className="card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs ${dayDone ? 'bg-success-soft text-success' : 'bg-surface-2 text-text-muted'}`}>
                    {dayDone ? <Check size={14} /> : day}
                  </span>
                  <h3 className="text-sm font-semibold text-text">第 {day} 天</h3>
                  {dayDone && <span className="chip bg-success-soft text-success">已完成</span>}
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-text-subtle">
                  <Clock size={12} /> {allDayTasks.reduce((sum, task) => sum + task.minutes, 0)} 分钟
                </span>
              </div>
              <ul className="mt-4 space-y-3">
                {dayTasks.map((task) => (
                  <li key={task.id} className="flex items-start gap-3 rounded-md border border-border p-3">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={task.completed}
                      aria-label={`${task.completed ? '取消' : '完成'}打卡：${task.title}`}
                      onClick={() => onToggle(task)}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                        task.completed ? 'border-success bg-success text-white' : 'border-border-strong bg-white hover:border-accent'
                      }`}
                    >
                      {task.completed && <Check size={13} />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`chip ${TYPE_STYLE[task.type]}`}>{TYPE_LABEL[task.type]}</span>
                        <span className="text-xs text-text-subtle">{task.minutes} 分钟</span>
                      </div>
                      <div className={`mt-1.5 text-sm font-medium ${task.completed ? 'text-text-subtle line-through' : 'text-text'}`}>
                        {task.title}
                      </div>
                      {(task.knowledgeName || task.chapterTitle) && (
                        <div className="mt-1 text-xs text-text-subtle">
                          {task.knowledgeName ? `知识点：${task.knowledgeName}` : `章节：${task.chapterTitle}`}
                        </div>
                      )}
                      {task.description && <p className={`mt-1 text-xs leading-relaxed ${task.completed ? 'text-text-subtle' : 'text-text-muted'}`}>{task.description}</p>}
                      {(task.type === 'review' || task.type === 'new_chapter') && (
                        <a
                          href={buildBilibiliSearchUrl(
                            `${bilibiliSubjectKeyword(subjectId, direction)} ${task.knowledgeName ?? task.chapterTitle ?? task.title}`,
                          )}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                        >
                          <ExternalLink size={11} /> 看 B 站网课 ↗
                        </a>
                      )}
                    </div>
                    {task.completed && <CheckCircle2 size={17} className="shrink-0 text-success" />}
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
        {visibleDays.length === 0 && (
          <section className="card text-center text-sm text-text-muted">当前筛选条件下暂无任务。</section>
        )}
      </div>
    </>
  )
}
