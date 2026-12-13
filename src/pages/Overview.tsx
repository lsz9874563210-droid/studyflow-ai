import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react'
import { CURRICULUM_LIST } from '@/data/curriculum'
import { getDemoMastery, getOverallMastery } from '@/data/demo'
import { useApp } from '@/store/AppContext'
import { MathText } from '@/components/Math'
import { GRADE_LABELS, SUBJECT_LABELS } from '@/types/study'
import type { SubjectId } from '@/types/study'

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
  const { activeAccount } = useApp()
  const [subject, setSubject] = useState<SubjectId>('advanced_math')

  const nodes = useMemo(() => (activeAccount.isGuest ? getDemoMastery(subject) : []), [activeAccount.isGuest, subject])
  const overall = getOverallMastery(nodes)
  const weakCount = nodes.filter((n) => n.isWeak).length
  const learnedCount = nodes.filter((n) => n.isLearned).length

  return (
    <div className="space-y-6">
      <section className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-text-muted">
              {activeAccount.isGuest ? (
                <span className="inline-flex items-center gap-1 text-warning">
                  <Sparkles size={13} /> 游客体验模式 · 演示数据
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

      {activeAccount.isGuest ? (
        <>
          <div className="flex flex-wrap gap-2">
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

          <section className="grid gap-4 md:grid-cols-3">
            <div className="card flex items-center gap-4">
              <MasteryRing score={overall} />
              <div>
                <div className="text-sm text-text-muted">{SUBJECT_LABELS[subject]} 整体掌握度</div>
                <div className="mt-1 text-2xl font-bold text-text">{overall}<span className="text-base font-normal text-text-subtle">/100</span></div>
                <div className="mt-0.5 text-xs text-text-subtle">示例画像（演示数据）</div>
              </div>
            </div>

            <div className="card">
              <div className="flex items-center gap-2 text-text-muted">
                <CheckCircle2 size={16} className="text-success" />
                <span className="text-sm">已学知识点</span>
              </div>
              <div className="mt-2 text-2xl font-bold text-text">{learnedCount}</div>
              <div className="mt-1 text-xs text-text-subtle">来自内置大纲勾选进度</div>
            </div>

            <div className="card">
              <div className="flex items-center gap-2 text-text-muted">
                <AlertTriangle size={16} className="text-warning" />
                <span className="text-sm">薄弱知识点</span>
              </div>
              <div className="mt-2 text-2xl font-bold text-text">{weakCount}</div>
              <div className="mt-1 text-xs text-text-subtle">课表将优先安排复盘</div>
            </div>
          </section>

          <section className="card">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-text">{SUBJECT_LABELS[subject]} · 薄弱知识点 Top 5</h3>
              <Link to="/plan" className="btn-ghost text-xs">
                查看示例课表 <ArrowRight size={13} />
              </Link>
            </div>
            <ul className="mt-3 divide-y divide-border">
              {nodes
                .filter((n) => n.isWeak)
                .slice(0, 5)
                .map((n) => (
                  <li key={n.id} className="flex items-center justify-between py-2">
                    <span className="text-sm text-text">{n.name}</span>
                    <span className="text-sm font-medium text-danger">{n.masteryScore} 分</span>
                  </li>
                ))}
            </ul>
          </section>

          <section className="card">
            <h3 className="font-semibold text-text">公式渲染预览</h3>
            <p className="mt-1 text-xs text-text-muted">摸底题与解析中的 LaTeX 公式将自动渲染，异常公式优雅降级。</p>
            <div className="mt-3 rounded-md bg-surface-2 p-4 text-sm leading-relaxed text-text">
              <MathText text="示例：洛必达法则 $\\lim_{x\\to 0}\\dfrac{\\sin x}{x}=1$；牛顿—莱布尼茨公式：" />
              <div className="mt-1">
                <MathText text="$$\\int_a^b f(x)\\,dx = F(b) - F(a)$$" />
              </div>
            </div>
          </section>
        </>
      ) : (
        <section className="card text-center">
          <h3 className="text-base font-semibold text-text">还没有你的掌握度画像</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-text-muted">
            请到「学科与摸底」完成本/研年级填写与 5 题定向摸底，系统会自动生成你的知识点掌握度画像与专属课表。
          </p>
          <Link to="/subject" className="btn-primary mt-4">
            去摸底诊断 <ArrowRight size={15} />
          </Link>
        </section>
      )}
    </div>
  )
}
