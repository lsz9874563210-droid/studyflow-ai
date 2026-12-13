/**
 * V1.2 模块 C2/C3：AI 老师三层分层引导抽屉。
 * - 三层模式：提示我 / 引导我 / 讲给我听（讲给我听仅在提交后复盘阶段开放）。
 * - 单题限 6 轮，超过后禁用发送，提示独立作答。
 * - 连续 2 次 AI 解析失败 → 切换离线拆解兜底，不再消耗额度。
 * - 提交前使用过“提示我 / 引导我”即联动 usedHint，由父页面按 0.85 独立系数计分。
 */
import { useRef, useState } from 'react'
import { Lightbulb, Route, BookOpen, Send, X, WifiOff, Sparkles } from 'lucide-react'
import { askAiTutor, buildOfflineTutorFallback } from '@/services/aiClient'
import type { AiTutorMessage, AiTutorMode } from '@/services/aiClient'
import { isModelConfigured } from '@/data/defaults'
import { usePublicQuota } from '@/lib/publicQuota'
import type { EnglishDirection, ModelConfig, QuizQuestion, SubjectId } from '@/types/study'
import { MathText } from '@/components/Math'

export interface AiTutorDrawerProps {
  open: boolean
  onClose: () => void
  question: QuizQuestion
  gradeLabel: string
  subjectLabel: string
  subjectId: SubjectId
  direction?: EnglishDirection
  directionLabel?: string
  learnerTags?: string[]
  deepseekConfig: ModelConfig
  /** 演示模式：直接返回高保真演示引导 */
  forceDemo?: boolean
  /** 是否已提交答案：提交后开放“讲给我听”，且不再计入 usedHint */
  postSubmit?: boolean
  /** 提交前使用过提示 / 引导时回调一次，父页面据此设置 usedHint */
  onHintUsed?: () => void
}

const MAX_ROUNDS = 6

const MODE_META: Record<AiTutorMode, { label: string; icon: typeof Lightbulb; desc: string }> = {
  hint: { label: '提示我', icon: Lightbulb, desc: '给一句方向，不透露答案' },
  guided: { label: '引导我', icon: Route, desc: '分步骤引导，先不写完整答案' },
  explain: { label: '讲给我听', icon: BookOpen, desc: '完整讲解思路与标准推导' },
}

export function AiTutorDrawer({
  open,
  onClose,
  question,
  gradeLabel,
  subjectLabel,
  subjectId,
  direction,
  directionLabel,
  learnerTags,
  deepseekConfig,
  forceDemo,
  postSubmit,
  onHintUsed,
}: AiTutorDrawerProps) {
  const [mode, setMode] = useState<AiTutorMode>(postSubmit ? 'explain' : 'hint')
  const [messages, setMessages] = useState<AiTutorMessage[]>([])
  const [round, setRound] = useState(0)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [offlineMode, setOfflineMode] = useState(false)
  const [showTags, setShowTags] = useState(false)
  const failStreak = useRef(0)
  const hintUsedRef = useRef(false)
  const quota = usePublicQuota()

  const maxed = round >= MAX_ROUNDS
  const personalChannel = isModelConfigured(deepseekConfig)
  const publicChannel =
    !forceDemo &&
    !personalChannel &&
    quota.channels.deepseek &&
    // V1.2.2：通行码解锁后即使剩余次数为 0 也走公共通道，由服务端 bypass 放行
    (quota.passcodeUnlocked || quota.quota.deepseek.remaining > 0)

  async function handleSend(overrideText?: string) {
    if (loading || maxed) return
    setLoading(true)
    setError(null)
    const currentMode = mode
    const userText = (overrideText ?? input).trim()
    const history = messages
    const nextRound = round + 1

    // 立即把学生这一轮的输入（或模式请求）作为 user 消息呈现
    const userContent =
      userText || (currentMode === 'explain' ? '请完整讲给我听' : currentMode === 'guided' ? '请引导我' : '给我一点提示')
    setMessages((prev) => [...prev, { role: 'user', content: userContent }])
    setInput('')

    try {
      let reply
      if (offlineMode) {
        reply = buildOfflineTutorFallback(question, currentMode)
      } else {
        reply = await askAiTutor(
          {
            subjectId,
            subjectLabel,
            direction,
            directionLabel,
            gradeLabel,
            question,
            mode: currentMode,
            round: nextRound,
            maxRounds: MAX_ROUNDS,
            learnerTags,
            answerSoFar: userText || undefined,
            history,
          },
          deepseekConfig,
          forceDemo,
        )
      }
      failStreak.current = 0
      setMessages((prev) => [...prev, { role: 'assistant', content: reply.reply }])
      setRound(nextRound)
      // 提交前使用提示 / 引导即联动 usedHint（只回调一次）
      if (!postSubmit && currentMode !== 'explain' && !hintUsedRef.current) {
        hintUsedRef.current = true
        onHintUsed?.()
      }
    } catch (err) {
      failStreak.current += 1
      const msg = err instanceof Error ? err.message : String(err)
      if (failStreak.current >= 2) {
        // 连续 2 次解析失败：切换离线兜底，给出 3 步拆解
        setOfflineMode(true)
        const fallback = buildOfflineTutorFallback(question, currentMode)
        setMessages((prev) => [...prev, { role: 'assistant', content: fallback.reply }])
        setRound(nextRound)
        if (!postSubmit && currentMode !== 'explain' && !hintUsedRef.current) {
          hintUsedRef.current = true
          onHintUsed?.()
        }
      } else {
        // 第 1 次失败：提示重试，不消耗轮次
        setError(`AI 老师暂时没听懂（${msg}），请再点一次重试。`)
        // 回滚刚才追加的 user 消息，避免对话出现未答复的学生消息
        setMessages((prev) => prev.slice(0, -1))
      }
    } finally {
      setLoading(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-md flex-col bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-border px-5 py-4">
          <div>
            <div className="text-base font-semibold text-text">AI 老师一对一引导</div>
            <div className="mt-0.5 text-xs text-text-muted">
              {offlineMode ? (
                <span className="inline-flex items-center gap-1 text-warning">
                  <WifiOff className="h-3 w-3" /> 已切换离线拆解模式
                </span>
              ) : (
                <>第 {Math.min(round, MAX_ROUNDS)} / {MAX_ROUNDS} 轮</>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-text-muted hover:bg-surface-2"
            aria-label="关闭"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 跨题学习档案特征胶囊 */}
        <div className="border-b border-border px-5 py-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
            <Sparkles size={12} className="shrink-0 text-accent" />
            <span>AI 已参考你的学习档案：</span>
            {learnerTags && learnerTags.length > 0 ? (
              learnerTags.slice(0, 3).map((tag) => (
                <span key={tag} className="chip bg-accent-soft text-accent">
                  {tag}
                </span>
              ))
            ) : (
              <span className="text-text-subtle">完成更多练习后将自动提炼你的学习特征</span>
            )}
            {(learnerTags?.length ?? 0) > 0 && (
              <button
                type="button"
                className="ml-auto text-text-subtle underline underline-offset-2 hover:text-text"
                onClick={() => setShowTags((prev) => !prev)}
              >
                {showTags ? '收起' : '查看全部'}
              </button>
            )}
          </div>
          {showTags && learnerTags && learnerTags.length > 0 && (
            <div className="mt-1.5 rounded-md bg-surface-2 px-2.5 py-2 text-xs leading-relaxed text-text-muted">
              本次已注入：{learnerTags.join('、')}
            </div>
          )}
        </div>

        {/* 模式切换 */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-border px-4 py-3">
          {(['hint', 'guided', 'explain'] as AiTutorMode[]).map((m) => {
            const disabled = m === 'explain' && !postSubmit
            const active = mode === m
            const Icon = MODE_META[m].icon
            return (
              <button
                key={m}
                type="button"
                disabled={disabled}
                onClick={() => setMode(m)}
                title={disabled ? '提交答案后开放完整讲解' : MODE_META[m].desc}
                className={`flex flex-col items-center gap-0.5 rounded-lg border px-2 py-2 text-xs transition ${
                  active
                    ? 'border-text bg-text text-surface'
                    : 'border-border text-text-muted hover:bg-surface-2'
                } ${disabled ? 'cursor-not-allowed opacity-40' : ''}`}
              >
                <Icon className="h-4 w-4" />
                {MODE_META[m].label}
              </button>
            )
          })}
        </div>

        {/* 对话区 */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {messages.length === 0 && (
            <div className="rounded-xl bg-surface-2 px-4 py-3 text-xs leading-relaxed text-text-muted">
              选一种方式开始：
              <br />· <b>提示我</b>：要一句方向，自己想完再写；
              <br />· <b>引导我</b>：分小步走，每步先答再继续；
              <br />· <b>讲给我听</b>：提交后看完整思路。
            </div>
          )}
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'ml-auto bg-text text-surface'
                  : 'bg-surface-2 text-text'
              }`}
            >
              {m.role === 'assistant' ? <MathText text={m.content} /> : m.content}
            </div>
          ))}
          {error && (
            <div className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">
              {error}
            </div>
          )}
        </div>

        {/* 输入区 */}
        <div className="border-t border-border px-4 py-3">
          <div className="mb-2 text-[11px] text-text-subtle">
            {offlineMode
              ? '离线分层引导 · 0 额度消耗'
              : publicChannel
                ? quota.passcodeUnlocked
                  ? '通行码已解锁 · 无限次对话（不消耗公共额度）'
                  : `公共免费通道 · 今日余 ${quota.quota.deepseek.remaining} 次（本次发问消耗 1 次）`
                : personalChannel
                  ? '个人 AI 服务通道 · 不受公共额度限制'
                  : '本地分层引导兜底 · 0 额度消耗'}
          </div>
          {postSubmit && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {[
                { label: '没看懂', text: '我没看懂这道题，请再讲得基础一点。' },
                { label: '换一种讲法', text: '请换一种讲法，用更直白的方式再讲一遍。' },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={maxed || loading}
                  className="rounded-full border border-border bg-white px-2.5 py-1 text-xs text-text-muted transition-colors hover:bg-surface-2 disabled:opacity-40"
                  onClick={() => void handleSend(chip.text)}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              maxed
                ? '已达 6 轮上限，请先独立完成作答'
                : '写下你目前的思路或卡住的地方（可留空）…'
            }
            disabled={maxed || loading}
            rows={2}
            className="w-full resize-none rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-text/40 disabled:opacity-60"
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={maxed || loading}
            className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-text px-4 py-2.5 text-sm font-medium text-surface transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {loading ? '老师思考中…' : offlineMode ? '继续离线引导' : maxed ? '已达本轮上限' : '发送'}
          </button>
        </div>
      </div>
    </div>
  )
}
