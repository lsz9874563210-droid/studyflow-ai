/**
 * 原生 HTML5 Canvas + Pointer Events 平板触屏笔防误触手写画板。
 * 零外部绘图库依赖：
 *  - 高分屏 DPR 缩放 + ResizeObserver 矢量笔画重绘，横竖屏切换不丢笔迹；
 *  - 触屏笔压感调粗细、防手掌误触（仅笔/鼠标）、二次贝塞尔平滑；
 *  - 钢笔三档粗细 / 三色墨水 / 橡皮擦 / 撤销重做 / 三种底纸 / 画布加高；
 *  - 一键填入示例手写推导、导出纯白高对比 PNG（自动去掉底纸网格，提高视觉模型识字率）。
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  Download,
  Eraser,
  Maximize2,
  Minimize2,
  PenLine,
  Redo2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react'

export interface HandwritingPadHandle {
  /** 导出纯白背景 + 高对比笔迹的 PNG DataURL */
  exportPngDataUrl: () => string
  /** 画板是否有内容（笔迹或示例推导） */
  hasInk: () => boolean
  /** 清空笔迹与示例 */
  clear: () => void
}

export interface HandwritingPadProps {
  /** 按学科生成的一键示例手写推导文本 */
  sampleLines: string[]
  /** 从草稿恢复的已保存手写图（DataURL），作为底层笔迹参与导出 */
  initialImage?: string
}

interface Point {
  x: number
  y: number
  pressure: number
}

interface Stroke {
  color: string
  width: number
  isEraser: boolean
  usePressure: boolean
  points: Point[]
}

type PaperKind = 'blank' | 'lined' | 'grid'
type ToolKind = 'pen' | 'eraser'

const INK_COLORS = [
  { value: '#0f172a', label: '深黑' },
  { value: '#1d4ed8', label: '深蓝' },
  { value: '#dc2626', label: '批注红' },
]

const PEN_WIDTHS = [
  { value: 2, label: '细' },
  { value: 3.5, label: '中' },
  { value: 5.5, label: '粗' },
]

const HAND_FONT = '"Kaiti SC", "STKaiti", "KaiTi", "Microsoft YaHei", cursive'
const PAPER_BACKGROUND: Record<PaperKind, string | undefined> = {
  blank: undefined,
  lined:
    'repeating-linear-gradient(to bottom, transparent 0, transparent 31px, #e2e8f0 31px, #e2e8f0 32px)',
  grid:
    'repeating-linear-gradient(to right, #e2e8f0 0, #e2e8f0 1px, transparent 1px, transparent 32px), repeating-linear-gradient(to bottom, #e2e8f0 0, #e2e8f0 1px, transparent 1px, transparent 32px)',
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, pressure: (a.pressure + b.pressure) / 2 }
}

function strokeWidthAt(stroke: Stroke, point: Point): number {
  if (stroke.isEraser) return 18
  if (!stroke.usePressure) return stroke.width
  const pressure = Math.max(0.08, Math.min(1, point.pressure || 0.5))
  return stroke.width * (0.55 + 0.9 * pressure)
}

/** 在指定上下文绘制单条笔画（不含底纸） */
function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  const points = stroke.points
  if (points.length === 0) return
  ctx.save()
  ctx.globalCompositeOperation = stroke.isEraser ? 'destination-out' : 'source-over'
  ctx.strokeStyle = stroke.color
  ctx.fillStyle = stroke.color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (points.length === 1) {
    ctx.beginPath()
    ctx.arc(points[0].x, points[0].y, strokeWidthAt(stroke, points[0]) / 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }

  let previousMid = points[0]
  for (let index = 1; index < points.length; index++) {
    const current = points[index]
    const nextMid =
      index === points.length - 1 ? current : midpoint(current, points[index + 1])
    ctx.beginPath()
    ctx.moveTo(previousMid.x, previousMid.y)
    ctx.quadraticCurveTo(current.x, current.y, nextMid.x, nextMid.y)
    ctx.lineWidth = strokeWidthAt(stroke, current)
    ctx.stroke()
    previousMid = nextMid
  }
  ctx.restore()
}

/** 绘制示例手写推导（自动按画布宽度缩放字号，避免溢出） */
function drawSample(ctx: CanvasRenderingContext2D, width: number, lines: string[]): void {
  if (lines.length === 0) return
  ctx.save()
  ctx.fillStyle = '#1d4ed8'
  const maxWidth = Math.max(60, width - 56)
  let y = 54
  for (const text of lines) {
    let size = 23
    ctx.font = `italic ${size}px ${HAND_FONT}`
    const measured = ctx.measureText(text).width
    if (measured > maxWidth) {
      size = Math.max(12, Math.floor((size * maxWidth) / measured))
      ctx.font = `italic ${size}px ${HAND_FONT}`
    }
    ctx.save()
    ctx.translate(28, y)
    ctx.rotate(-0.008)
    ctx.fillText(text, 0, 0)
    ctx.restore()
    y += 38
  }
  ctx.restore()
}

function drawScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strokes: Stroke[],
  sample: string[],
  extra?: Stroke | null,
  restored?: HTMLImageElement | null,
): void {
  ctx.clearRect(0, 0, width, height)
  if (restored) {
    ctx.drawImage(restored, 0, 0, width, height)
  }
  drawSample(ctx, width, sample)
  for (const stroke of strokes) drawStroke(ctx, stroke)
  if (extra) drawStroke(ctx, extra)
}

export const HandwritingPad = forwardRef<HandwritingPadHandle, HandwritingPadProps>(
  function HandwritingPad({ sampleLines, initialImage }, ref) {
    const wrapperRef = useRef<HTMLDivElement>(null)
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const sizeRef = useRef({ width: 0, height: 0 })
    const padRef = useRef<{ strokes: Stroke[]; redo: Stroke[] }>({ strokes: [], redo: [] })
    const sampleRef = useRef<string[]>([])
    const currentStrokeRef = useRef<Stroke | null>(null)
    const drawingRef = useRef(false)
    const pointerIdRef = useRef<number | null>(null)
    /** 从草稿恢复的手写图，作为底层位图参与显示与导出 */
    const restoredRef = useRef<HTMLImageElement | null>(null)

    const [pad, setPad] = useState<{ strokes: Stroke[]; redo: Stroke[] }>({
      strokes: [],
      redo: [],
    })
    const [sample, setSample] = useState<string[]>([])
    const [cssWidth, setCssWidth] = useState(0)
    const [expanded, setExpanded] = useState(false)
    const [tool, setTool] = useState<ToolKind>('pen')
    const [color, setColor] = useState(INK_COLORS[0].value)
    const [penWidth, setPenWidth] = useState(PEN_WIDTHS[1].value)
    const [paper, setPaper] = useState<PaperKind>('lined')
    // 默认允许手指 / 鼠标直接书写；首次检测到真实触屏笔时自动开启防误触
    const [penOnly, setPenOnly] = useState(false)
    const [penDetected, setPenDetected] = useState(false)

    const height = expanded ? 520 : 320

    useEffect(() => {
      padRef.current = pad
    }, [pad])

    useEffect(() => {
      sampleRef.current = sample
    }, [sample])

    const redraw = useCallback(() => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const dpr = window.devicePixelRatio || 1
      const { width, height: canvasHeight } = sizeRef.current
      if (width <= 0) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      drawScene(
        ctx,
        width,
        canvasHeight,
        padRef.current.strokes,
        sampleRef.current,
        currentStrokeRef.current,
        restoredRef.current,
      )
    }, [])

    /* 恢复草稿中的手写图（作为底层位图，继续可编辑） */
    useEffect(() => {
      if (!initialImage) {
        restoredRef.current = null
        redraw()
        return
      }
      let cancelled = false
      const image = new Image()
      image.onload = () => {
        if (cancelled) return
        restoredRef.current = image
        redraw()
      }
      image.src = initialImage
      return () => {
        cancelled = true
      }
    }, [initialImage, redraw])

    /* 画布尺寸与 DPR 缩放 */
    useEffect(() => {
      const canvas = canvasRef.current
      if (!canvas || cssWidth <= 0) return
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.round(cssWidth * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.height = `${height}px`
      sizeRef.current = { width: cssWidth, height }
      redraw()
    }, [cssWidth, height, redraw])

    /* 容器宽度变化：等比缩放已有笔迹，绝不丢失 */
    useEffect(() => {
      const element = wrapperRef.current
      if (!element) return
      const observer = new ResizeObserver((entries) => {
        const nextWidth = entries[0]?.contentRect.width ?? 0
        if (nextWidth <= 0) return
        const previousWidth = sizeRef.current.width
        if (previousWidth > 0 && Math.abs(nextWidth - previousWidth) > 1) {
          const ratio = nextWidth / previousWidth
          const scaleStroke = (stroke: Stroke): Stroke => ({
            ...stroke,
            points: stroke.points.map((point) => ({
              ...point,
              x: point.x * ratio,
              y: point.y * ratio,
            })),
          })
          setPad((prev) => ({
            strokes: prev.strokes.map(scaleStroke),
            redo: prev.redo.map(scaleStroke),
          }))
        }
        setCssWidth(nextWidth)
      })
      observer.observe(element)
      return () => observer.disconnect()
    }, [])

    /* 状态变化后重绘 */
    useEffect(() => {
      redraw()
    }, [pad, sample, redraw])

    const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>): Point => {
      const canvas = canvasRef.current
      if (!canvas) return { x: 0, y: 0, pressure: 0.5 }
      const rect = canvas.getBoundingClientRect()
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
        pressure: event.pointerType === 'pen' ? event.pressure || 0.5 : 0.5,
      }
    }

    const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
      event.preventDefault()
      if (penOnly && event.pointerType === 'touch') return
      if (event.pointerType === 'pen' && !penDetected) {
        setPenDetected(true)
        setPenOnly(true)
      }
      const canvas = canvasRef.current
      if (!canvas) return
      canvas.setPointerCapture(event.pointerId)
      drawingRef.current = true
      pointerIdRef.current = event.pointerId
      currentStrokeRef.current = {
        color,
        width: penWidth,
        isEraser: tool === 'eraser',
        usePressure: event.pointerType === 'pen',
        points: [pointFromEvent(event)],
      }
      redraw()
    }

    const appendPoints = (event: ReactPointerEvent<HTMLCanvasElement>) => {
      const current = currentStrokeRef.current
      if (!current) return
      const native = event.nativeEvent as PointerEvent & {
        getCoalescedEvents?: () => PointerEvent[]
      }
      const coalesced =
        typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : []
      if (coalesced.length > 0) {
        const canvas = canvasRef.current
        if (!canvas) return
        const rect = canvas.getBoundingClientRect()
        for (const item of coalesced) {
          current.points.push({
            x: item.clientX - rect.left,
            y: item.clientY - rect.top,
            pressure: item.pointerType === 'pen' ? item.pressure || 0.5 : 0.5,
          })
        }
      } else {
        current.points.push(pointFromEvent(event))
      }
      redraw()
    }

    const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
      if (!drawingRef.current || pointerIdRef.current !== event.pointerId) return
      if (penOnly && event.pointerType === 'touch') return
      event.preventDefault()
      appendPoints(event)
    }

    const finishStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
      if (!drawingRef.current || pointerIdRef.current !== event.pointerId) return
      drawingRef.current = false
      pointerIdRef.current = null
      const stroke = currentStrokeRef.current
      currentStrokeRef.current = null
      if (stroke && stroke.points.length > 0) {
        setPad((prev) => ({ strokes: [...prev.strokes, stroke], redo: [] }))
      } else {
        redraw()
      }
    }

    const handlePointerCancel = (event: ReactPointerEvent<HTMLCanvasElement>) => {
      if (!drawingRef.current || pointerIdRef.current !== event.pointerId) return
      drawingRef.current = false
      pointerIdRef.current = null
      currentStrokeRef.current = null
      redraw()
    }

    const undo = () => {
      setPad((prev) => {
        if (prev.strokes.length === 0) return prev
        const last = prev.strokes[prev.strokes.length - 1]
        return { strokes: prev.strokes.slice(0, -1), redo: [...prev.redo, last] }
      })
    }

    const redo = () => {
      setPad((prev) => {
        if (prev.redo.length === 0) return prev
        const last = prev.redo[prev.redo.length - 1]
        return { strokes: [...prev.strokes, last], redo: prev.redo.slice(0, -1) }
      })
    }

    const clearAll = () => {
      setPad({ strokes: [], redo: [] })
      setSample([])
      restoredRef.current = null
      currentStrokeRef.current = null
    }

    const fillSample = () => {
      setSample(sampleLines)
    }

    const exportPngDataUrl = useCallback((): string => {
      const width = sizeRef.current.width || 800
      const canvasHeight = sizeRef.current.height || height
      // 导出宽度封顶 1024px：既保证手写笔迹清晰，又控制视觉模型识图的 Token 成本
      const scale = Math.min(2, 1024 / width)
      const inkLayer = document.createElement('canvas')
      inkLayer.width = Math.round(width * scale)
      inkLayer.height = Math.round(canvasHeight * scale)
      const inkCtx = inkLayer.getContext('2d')
      if (!inkCtx) return ''
      inkCtx.scale(scale, scale)
      drawScene(
        inkCtx,
        width,
        canvasHeight,
        padRef.current.strokes,
        sampleRef.current,
        null,
        restoredRef.current,
      )

      const output = document.createElement('canvas')
      output.width = inkLayer.width
      output.height = inkLayer.height
      const outputCtx = output.getContext('2d')
      if (!outputCtx) return inkLayer.toDataURL('image/png')
      outputCtx.fillStyle = '#ffffff'
      outputCtx.fillRect(0, 0, output.width, output.height)
      outputCtx.drawImage(inkLayer, 0, 0)
      return output.toDataURL('image/png')
    }, [height])

    const savePng = () => {
      const dataUrl = exportPngDataUrl()
      if (!dataUrl) return
      const link = document.createElement('a')
      link.href = dataUrl
      link.download = `手写作答_${Date.now()}.png`
      link.click()
    }

    useImperativeHandle(ref, () => ({
      exportPngDataUrl,
      hasInk: () =>
        padRef.current.strokes.length > 0 ||
        sampleRef.current.length > 0 ||
        restoredRef.current !== null,
      clear: clearAll,
    }))

    return (
      <div className="space-y-2">
        {/* 工具栏 */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface p-2">
          <div className="flex items-center gap-1 rounded-md bg-white p-0.5">
            <button
              type="button"
              onClick={() => setTool('pen')}
              aria-label="钢笔"
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs transition-colors ${
                tool === 'pen' ? 'bg-accent-soft text-accent' : 'text-text-muted hover:bg-surface-2'
              }`}
            >
              <PenLine size={13} /> 钢笔
            </button>
            <button
              type="button"
              onClick={() => setTool('eraser')}
              aria-label="橡皮擦"
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs transition-colors ${
                tool === 'eraser'
                  ? 'bg-accent-soft text-accent'
                  : 'text-text-muted hover:bg-surface-2'
              }`}
            >
              <Eraser size={13} /> 橡皮
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-md bg-white p-0.5">
            {PEN_WIDTHS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setPenWidth(item.value)
                  setTool('pen')
                }}
                className={`rounded px-2 py-1 text-xs transition-colors ${
                  penWidth === item.value && tool === 'pen'
                    ? 'bg-accent-soft text-accent'
                    : 'text-text-muted hover:bg-surface-2'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 rounded-md bg-white px-2 py-1">
            {INK_COLORS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setColor(item.value)
                  setTool('pen')
                }}
                aria-label={`墨水颜色：${item.label}`}
                className={`h-4 w-4 rounded-full border-2 transition-transform ${
                  color === item.value ? 'scale-110 border-accent' : 'border-transparent'
                }`}
                style={{ backgroundColor: item.value }}
              />
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-md bg-white p-0.5">
            {(
              [
                { id: 'blank', label: '纯白' },
                { id: 'lined', label: '横线' },
                { id: 'grid', label: '方格' },
              ] as { id: PaperKind; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPaper(item.id)}
                className={`rounded px-2 py-1 text-xs transition-colors ${
                  paper === item.id
                    ? 'bg-accent-soft text-accent'
                    : 'text-text-muted hover:bg-surface-2'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setPenOnly((prev) => !prev)}
              aria-pressed={penOnly}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors ${
                penOnly
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-white text-text-muted hover:bg-surface-2'
              }`}
            >
              <ShieldCheck size={13} /> 防手掌误触（仅笔/鼠标）
            </button>
            <button
              type="button"
              onClick={undo}
              aria-label="撤销"
              className="btn-ghost p-1.5"
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              onClick={redo}
              aria-label="重做"
              className="btn-ghost p-1.5"
            >
              <Redo2 size={15} />
            </button>
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-label={expanded ? '还原画布高度' : '放大画布高度'}
              className="btn-ghost p-1.5"
            >
              {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button
              type="button"
              onClick={clearAll}
              aria-label="清空画布"
              className="btn-ghost p-1.5 text-danger"
            >
              <Trash2 size={15} />
            </button>
            <button
              type="button"
              onClick={fillSample}
              className="btn-secondary px-2 py-1 text-xs"
            >
              <Sparkles size={13} /> 填入示例手写推导
            </button>
            <button type="button" onClick={savePng} className="btn-secondary px-2 py-1 text-xs">
              <Download size={13} /> 保存 PNG
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-text-subtle">
          <span>底纸：{paper === 'blank' ? '纯白' : paper === 'lined' ? '横线笔记纸' : '数学方格'}</span>
          <span>·</span>
          <span>{tool === 'pen' ? `钢笔 ${penWidth}px` : '橡皮擦'}</span>
          {penDetected && penOnly && (
            <span className="chip bg-success-soft text-success">
              已识别触屏笔 · 防误触已开启
            </span>
          )}
          {penOnly && (
            <span className="text-text-subtle">手指触控会被忽略，鼠标仍可正常书写</span>
          )}
        </div>

        {/* 画布 */}
        <div
          ref={wrapperRef}
          className="relative overflow-hidden rounded-lg border border-border bg-white"
          style={{ backgroundImage: PAPER_BACKGROUND[paper] }}
        >
          <canvas
            ref={canvasRef}
            className="block w-full cursor-crosshair"
            style={{ touchAction: 'none' }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={handlePointerCancel}
            onPointerLeave={finishStroke}
          />
          {pad.strokes.length === 0 && sample.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <p className="text-sm text-text-subtle">
                在此处书写推导过程，或点击“填入示例手写推导”快速体验
              </p>
            </div>
          )}
        </div>
      </div>
    )
  },
)
