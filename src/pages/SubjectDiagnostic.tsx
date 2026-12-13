import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, BookOpen } from 'lucide-react'
import { CURRICULUM_LIST, getChapters } from '@/data/curriculum'
import { ComingSoon } from '@/components/ComingSoon'
import { SUBJECT_LABELS } from '@/types/study'
import type { EnglishDirection, SubjectId } from '@/types/study'
import { ENGLISH_DIRECTION_LABELS } from '@/types/study'

export function SubjectDiagnostic() {
  const [subject, setSubject] = useState<SubjectId>('advanced_math')
  const navigate = useNavigate()
  const chapters = getChapters(subject)

  return (
    <div className="space-y-6">
      <ComingSoon
        module="模块 2 · 学科与摸底诊断"
        title="选定学科 → 填写年级 → 点选当前进度 → 定向摸底"
        description="本阶段仅展示三大内置学科的教学大纲预览。下阶段将支持：强制选择本科/研究生年级、在大纲中点选当前已学到的章节，并调用 DeepSeek 针对已学范围生成 5 道含公式的摸底题，提交后自动写入各知识点掌握度。"
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {CURRICULUM_LIST.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSubject(s.id)}
            className={`card text-left transition-colors ${
              subject === s.id ? 'border-accent ring-2 ring-accent-ring' : 'hover:border-border-strong'
            }`}
          >
            <div className="flex items-center gap-2 text-text">
              <BookOpen size={16} className="text-accent" />
              <span className="font-medium">{s.name}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-text-muted">{s.description}</p>
            <div className="mt-2 text-xs text-text-subtle">
              {s.directions ? `${s.chapters.length} 个章节组（含 ${s.directions.length} 个子方向）` : `${s.chapters.length} 个章节`}
            </div>
          </button>
        ))}
      </div>

      <div className="card">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-text">{SUBJECT_LABELS[subject]} · 大纲预览</h3>
          <button type="button" className="btn-ghost text-xs" onClick={() => navigate('/settings')}>
            先去配置模型 <ArrowRight size={13} />
          </button>
        </div>
        <ul className="mt-3 divide-y divide-border">
          {chapters.map((c) => (
            <li key={c.id} className="flex items-baseline justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <span className="mr-2 text-xs font-medium text-text-subtle">第 {c.order} 章</span>
                <span className="text-sm text-text">{c.title}</span>
                {c.direction && (
                  <span className="ml-2 text-xs text-text-muted">
                    · {ENGLISH_DIRECTION_LABELS[c.direction as EnglishDirection]}
                  </span>
                )}
              </div>
              <span className="shrink-0 text-xs text-text-subtle">{c.knowledge.length} 个知识点</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
