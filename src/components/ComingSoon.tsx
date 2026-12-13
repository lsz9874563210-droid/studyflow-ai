import type { ReactNode } from 'react'

interface ComingSoonProps {
  module: string
  title: string
  description: string
  children?: ReactNode
}

/** 后续阶段模块的占位卡片：保持极简、明确告知进度 */
export function ComingSoon({ module, title, description, children }: ComingSoonProps) {
  return (
    <div className="card">
      <div className="mb-1 inline-block rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-text-muted">
        {module}
      </div>
      <h2 className="mt-2 text-lg font-semibold text-text">{title}</h2>
      <p className="mt-1 max-w-2xl text-sm leading-relaxed text-text-muted">{description}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  )
}
