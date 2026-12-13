import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Sparkles,
} from 'lucide-react'
import { CURRICULUM_LIST, getChapters } from '@/data/curriculum'
import { useApp } from '@/store/appContext'
import { MathText } from '@/components/Math'
import { ENGLISH_DIRECTION_LABELS, GRADE_LABELS, SUBJECT_LABELS } from '@/types/study'
import type { EnglishDirection, SubjectId } from '@/types/study'

function MasteryRing({ score }: { score: number }) {
  const r = 42
  const c = 2 * Math.PI * r
  const offset = c - (score / 100) * c
  return (
    <div className="relative h-28 w-28">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-surface-2)" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.6s ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold text-text">{score}</span>
        <span className="text-[10px] text-text-subtle">掌握度</span>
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
    toggleStudyTask,
  } = useApp()
  const [subject, setSubject] = useState<SubjectId>('advanced_math')
  const [engDirection, setEngDirection] = useState<EnglishDirection>('cet4')

  const effDirection = subject === 'english' ? engDirection : undefined

  const nodes = useMemo(
    () => getKnowledgeNodes(subject, effDirection),
    [getKnowledgeNodes, subject, effDirection],
  )
  const progress = getProgress(subject, effDirection)
  const hasDiagnostic = getLatestDiagnostic(subject, effDirection) !== null

  const learned = useMemo(() => nodes.filter((n) => n.isLearned), [nodes])
  const overall =
    learned.length > 0
      ? Math.round(learned.reduce((s, n) => s + n.masteryScore, 0) / learned.length)
      : 0
  const weakList = useMemo(
    () => [...learned].filter((n) => n.isWeak).sort((a, b) => a.masteryScore - b.masteryScore),
    [learned],
  )
  const currentChapterTitle = useMemo(() => {
    if (!progress?.currentChapterId) return null
    return getChapters(subject, effDirection).find((c) => c.id === progress.currentChapterId)?.title ?? null
  }, [progress, subject, effDirection])

  const isDemo = activeAccount.isGuest && !hasDiagnostic
  const showGuide = !activeAccount.isGuest && learned.length === 0
  const plan = getStudyPlan(subject, effDirection)
  const planCompletedCount = plan?.tasks.filter((task) => task.completed).length ?? 0
  const planPercent = plan?.tasks.length
    ? Math.round((planCompletedCount / plan.tasks.length) * 100)
    : 0
  const nextTasks = plan?.tasks.filter((task) => !task.completed).slice(0, 3) ?? []

  return (
    <div className="space-y-6">
      <section className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-text-muted">
              {activeAccount.isGuest ? (
                <span className="inline-flex items-center gap-1 text-warning">
                  <Sparkles size={13} /> 游客体验模式
                </span>
              ) : (
                `你好，${activeAccount.nickname}`
              )}
            </p>
            <h2 className="mt-1 text-xl font-semibold text-text">
              {activeAccount.isGuest ? '欢迎体验极简 AI 学习助手' : `欢迎回来，${activeAccount.nickname}`}
            </h2>
            <p className="mt-1 text-sm text-text-muted">
              当前身份：{GRADE_LABELS[activeAccount.grade]} · 选定学科后开始摸底诊断，定制你的专属学习闭环。
            </p>
          </div>
        </div>
      </section>

      {/* 学科切换（英语含子方向） */}
      <div className="flex flex-wrap items-center gap-2">
        {CURRICULUM_LIST.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSubject(s.id)}
            className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
              subject === s.id
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-white text-text-muted hover:bg-surface-2'
            }`}
          >
            {s.name}
          </button>
        ))}
      </div>

      {subject === 'english' && (
        <div className="flex flex-wrap gap-2">
          {(['cet4', 'cet6', 'ielts'] as EnglishDirection[]).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setEngDirection(d)}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                engDirection === d
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-white text-text-muted hover:bg-surface-2'
              }`}
            >
              {ENGLISH_DIRECTION_LABELS[d]}
            </button>
          ))}
        </div>
      )}

      {showGuide ? (
        <section className="card text-center">
          <img
            src="./assets/empty-study.jpg"
            alt=""
            aria-hidden="true"
            className="mx-auto mb-3 h-28 w-auto rounded-lg object-cover mix-blend-multiply"
          />
          <h3 className="text-base font-semibold text-text">还没有你的掌握度画像</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-text-muted">
            请到“学科与摸底”完成本/研年级填写与 5 题定向摸底，系统会自动生成你的知识点掌握度画像与专属课表。
          </p>
          <Link to="/subject" className="btn-primary mt-4">
            去摸底诊断 <ArrowRight size={15} />
          </Link>
        </section>
      ) : (
        <>
          <section className="grid gap-4 md:grid-cols-3">
            <div className="card flex items-center gap-4">
              <MasteryRing score={overall} />
              <div>
                <div className="text-sm text-text-muted">
                  {SUBJECT_LABELS[subject]}
                  {effDirection ? ` · ${ENGLISH_DIRECTION_LABELS[effDirection]}` : ''} 整体掌握度
                </div>
                <div className="mt-1 text-2xl font-bold text-text">
                  {overall}
                  <span className="text-base font-normal text-text-subtle">/100</span>
                </div>
                <div className="mt-0.5 text-xs text-text-subtle">
                  {isDemo ? '示例画像（演示数据）' : '仅统计已学知识点均值'}
                </div>
              </div>
            </div>

            <div className="card">
              <div className="flex items-center gap-2 text-text-muted">
                <CheckCircle2 size={16} className="text-success" />
                <span className="text-sm">已学知识点</span>
              </div>
              <div className="mt-2 text-2xl font-bold text-text">{learned.length}</div>
              <div className="mt-1 text-xs text-text-subtle">
                {currentChapterTitle ? `当前进度：${currentChapterTitle}` : isDemo ? '演示数据 · 全量大纲' : '尚未设置学习进度'}
              </div>
            </div>

            <div className="card">
              <div className="flex items-center gap-2 text-text-muted">
                <AlertTriangle size={16} className="text-warning" />
                <span className="text-sm">薄弱知识点</span>
              </div>
              <div className="mt-2 text-2xl font-bold text-text">{weakList.length}</div>
              <div className="mt-1 text-xs text-text-subtle">课表将优先安排复盘</div>
            </div>
          </section>

          <section className="card">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-text">
                {SUBJECT_LABELS[subject]}
                {effDirection ? ` · ${ENGLISH_DIRECTION_LABELS[effDirection]}` : ''} · 薄弱知识点 Top 5
              </h3>
              <Link to="/plan" className="btn-ghost text-xs">
                查看课表 <ArrowRight size={13} />
              </Link>
            </div>
            {weakList.length === 0 ? (
              <p className="mt-3 text-sm text-text-muted">
                {isDemo ? '演示数据中暂无薄弱点，完成真实摸底后将展示你的薄弱知识点。' : '暂未发现明显薄弱点，继续保持。'}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {weakList.slice(0, 5).map((n) => (
                  <li key={n.id} className="flex items-center justify-between py-2">
                    <span className="text-sm text-text">{n.name}</span>
                    <span className="text-sm font-medium text-danger">{n.masteryScore} 分</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <h3 className="font-semibold text-text">公式渲染预览</h3>
            <p className="mt-1 text-xs text-text-muted">摸底题与解析中的 LaTeX 公式将自动渲染，异常公式优雅降级。</p>
            <div className="mt-3 rounded-md bg-surface-2 p-4 text-sm leading-relaxed text-text">
              <MathText text={'示例：洛必达法则 $\\lim_{x\\to 0}\\dfrac{\\sin x}{x}=1$；牛顿—莱布尼茨公式：'} />
              <div className="mt-1">
                <MathText text={'$$\\int_a^b f(x)\\,dx = F(b) - F(a)$$'} />
              </div>
            </div>
          </section>
        </>
      )}

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="inline-flex items-center gap-2 font-semibold text-text">
              <CalendarDays size={17} className="text-accent" /> 当前学习计划与今日打卡
            </h3>
            <p className="mt-1 text-xs text-text-subtle">
              {SUBJECT_LABELS[subject]}{effDirection ? ` · ${ENGLISH_DIRECTION_LABELS[effDirection]}` : ''}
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
              <span>已完成 {planCompletedCount} / {plan.tasks.length} 项任务</span>
              <span className="font-semibold text-accent">{planPercent}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${planPercent}%` }} />
            </div>
            {plan.strategyNote && <p className="mt-3 text-xs leading-relaxed text-text-muted">{plan.strategyNote}</p>}
            <div className="mt-4 border-t border-border pt-3">
              <div className="text-xs font-medium text-text-subtle">下一批待完成任务</div>
              {nextTasks.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {nextTasks.map((task) => (
                    <li key={task.id} className="flex items-center gap-3 rounded-md bg-surface-2 px-3 py-2.5">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={task.completed}
                        aria-label={`完成打卡：${task.title}`}
                        onClick={() => toggleStudyTask(subject, effDirection, task.id)}
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-border-strong bg-white hover:border-accent"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm text-text">第 {task.dayIndex} 天 · {task.title}</div>
                        {task.knowledgeName && <div className="mt-0.5 truncate text-xs text-text-subtle">{task.knowledgeName}</div>}
                      </div>
                      <span className="shrink-0 text-xs text-text-subtle">{task.minutes} 分钟</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 inline-flex items-center gap-1 text-sm text-success">
                  <Check size={14} /> 全部任务已完成，保持当前节奏。
                </p>
              )}
            </div>
          </>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface-2 px-4 py-3">
            <p className="text-sm text-text-muted">还没有当前学科的课表，按你的画像与时间一键生成。</p>
            <Link to="/plan" className="btn-primary text-xs">去定制专属课表</Link>
          </div>
        )}
      </section>
    </div>
  )
}
