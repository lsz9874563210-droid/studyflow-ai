import katex from 'katex'
import { Fragment } from 'react'

interface MathProps {
  /** 含 $...$ 行内公式 / $$...$$ 块级公式的文本 */
  text: string
  className?: string
}

/** 渲染单个公式片段，失败时降级为纯文本（不白屏） */
function renderTex(tex: string, displayMode: boolean): React.ReactNode {
  try {
    const html = katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: false,
      output: 'html',
    })
    // eslint-disable-next-line react/no-danger -- KaTeX 输出为可信数学标记
    return <span dangerouslySetInnerHTML={{ __html: html }} />
  } catch {
    return (
      <span className="rounded bg-surface-2 px-1 font-mono text-[0.9em] text-text-muted">
        {displayMode ? `$$${tex}$$` : `$${tex}$`}
      </span>
    )
  }
}

/** 将文本中的 $...$ 与 $$...$$ 渲染为公式，其余按纯文本展示 */
export function MathText({ text, className }: MathProps) {
  const nodes: React.ReactNode[] = []
  let rest = text
  let key = 0

  // 先处理块级 $$...$$
  const blockRe = /\$\$([\s\S]+?)\$\$/g
  let lastIndex = 0
  const blockSegments: { type: 'text' | 'block'; value: string }[] = []
  let m: RegExpExecArray | null
  while ((m = blockRe.exec(rest)) !== null) {
    if (m.index > lastIndex) {
      blockSegments.push({ type: 'text', value: rest.slice(lastIndex, m.index) })
    }
    blockSegments.push({ type: 'block', value: m[1] })
    lastIndex = blockRe.lastIndex
  }
  if (lastIndex < rest.length) {
    blockSegments.push({ type: 'text', value: rest.slice(lastIndex) })
  }

  // 对每段纯文本再处理行内 $...$
  const inlineRe = /\$([^\n$]+?)\$/g
  for (const seg of blockSegments) {
    if (seg.type === 'block') {
      nodes.push(
        <div className="my-1" key={`b-${key++}`}>
          {renderTex(seg.value, true)}
        </div>,
      )
      continue
    }
    let last = 0
    let im: RegExpExecArray | null
    const inlineNodes: React.ReactNode[] = []
    let ik = 0
    while ((im = inlineRe.exec(seg.value)) !== null) {
      if (im.index > last) inlineNodes.push(seg.value.slice(last, im.index))
      inlineNodes.push(<Fragment key={`i-${ik++}`}>{renderTex(im[1], false)}</Fragment>)
      last = inlineRe.lastIndex
    }
    if (last < seg.value.length) inlineNodes.push(seg.value.slice(last))
    nodes.push(<Fragment key={`t-${key++}`}>{inlineNodes}</Fragment>)
  }

  return <span className={className}>{nodes}</span>
}
