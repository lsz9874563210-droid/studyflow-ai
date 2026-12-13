import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarDays, Check, Sparkles } from 'lucide-react'
import { CURRICULUM_LIST } from '@/data/curriculum'
import { getDemoStudyPlan } from '@/data/demo'
import { useApp } from '@/store/AppContext'
import { GOAL_LABELS, SUBJECT_LABELS } from '@/types/study'
import type { SubjectId } from '@/types/study'
import type { StudyTask } from '@/types/study'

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

export function DailyPlan() {
  const { activeAccount } = useApp()
  const [subject, setSubject] = useState<SubjectId>('advanced_math')
  const plan = useMemo(() => (activeAccount.isGuest ? getDemoStudyPlan(subject) : null), [activeAccount.isGuest, subject])

  return (
    <div className="space-y-6">
      {activeAccount.isGuest && plan ? (
        <>
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-1 text-xs text-warning">
                  <Sparkles size={12} /> 游客体验模式 · 示例课表
                </p>
                <h2 className="mt-1 text-lg font-semibold text-text">{SUBJECT_LABELS[subject]} 学习计划</h2>
              </div>
              <div className="flex gap-2">
                {CURRICULUM_LIST.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSubject(s.id)}
                    className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                      subject === s.id
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-white text-text-muted hover:bg-surface-2'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-md bg-surface-2 py-2">
                <div className="text-lg font-bold text-text">{plan.totalDays}</div>
                <div className="text-xs text-text-subtle">总天数</div>
              </div>
              <div className="rounded-md bg-surface-2 py-2">
                <div className="text-lg font-bold text-text">{plan.dailyMinutes}</div>
                <div className="text-xs text-text-subtle">每日分钟</div>
              </div>
              <div className="rounded-md bg-surface-2 py-2">
                <div className="text-lg font-bold text-text">{GOAL_LABELS[plan.goal]}</div>
                <div className="text-xs text-text-subtle">目标程度</div>
              </div>
            </div>
          </section>

          <div className="space-y-3">
            {Array.from({ length: plan.totalDays }, (_, i) => i + 1).map((day) => {
              const dayTasks = plan.tasks.filter((t) => t.dayIndex === day)
              const done = dayTasks.every((t) => t.completed)
              return (
                <div key={day} className="card">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${done ? 'bg-success-soft text-success' : 'bg-surface-2 text-text-muted'}`}>
                        {done ? <Check size={13} /> : day}
                      </span>
                      <span className="text-sm font-medium text-text">第 {day} 天</span>
                    </div>
                    <span className="text-xs text-text-subtle">
                      {dayTasks.reduce((s, t) => s + t.minutes, 0)} 分钟
                    </span>
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {dayTasks.map((t) => (
                      <li key={t.id} className="flex items-center gap-2 text-sm">
                        <span className={`chip ${TYPE_STYLE[t.type]}`}>{TYPE_LABEL[t.type]}</span>
                        <span className={t.completed ? 'text-text-subtle line-through' : 'text-text'}>{t.title}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        </>
      ) : (
        <section className="card flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
            <CalendarDays size={22} />
          </div>
          <h3 className="mt-3 text-base font-semibold text-text">还没有生成课表</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-text-muted">
            完成摸底诊断后，输入学习天数、每日可用时长与目标程度，系统将结合薄弱点调用 DeepSeek 生成你的专属每日课表。
          </p>
          <Link to="/subject" className="btn-primary mt-4">
            先去摸底 <ArrowRight size={15} />
          </Link>
        </section>
      )}
    </div>
  )
}
