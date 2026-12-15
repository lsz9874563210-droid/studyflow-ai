import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Keyboard,
  Lightbulb,
  Loader2,
  Maximize2,
  Minimize2,
  PenLine,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import { MathText } from '@/components/Math'
import { HandwritingPad, type HandwritingPadHandle } from '@/components/HandwritingPad'
import { AiTutorDrawer } from '@/components/AiTutorDrawer'
import { BilibiliRecommend } from '@/components/BilibiliRecommend'
import { FreeReviewBadge, QuotaCostHint, QuotaExhaustedBanner } from '@/components/QuotaHint'
import { CURRICULUM_LIST, getAllKnowledge, getChapters } from '@/data/curriculum'
import { genId } from '@/data/defaults'
import { isVisionForcedDemo, useAiRunSource } from '@/lib/publicQuota'
import { getSampleHandwritingLines } from '@/data/module5Demo'
import type { QuizTarget } from '@/data/module5Demo'
import { getMediaImage, saveMediaImage } from '@/lib/mediaDb'
import type { QuizQuestionDraftState } from '@/lib/storage'
import { subjectKeyOf } from '@/lib/storage'
import {
  generateTargetedFollowUpQuestion,
  gradeHandwritingAnswer,
  gradeTextSubjectiveAnswer,
  recheckQuizQuestion,
  type TargetedFollowUpParams,
} from '@/services/aiClient'
import { buildLearnerProfile } from '@/lib/learnerProfile'
import { ERROR_TYPES, errorTypeLabel, normalizeErrorType } from '@/lib/errorTypes'
import { useApp } from '@/store/appContext'
import {
  DISPUTE_REASON_LABELS,
  ENGLISH_DIRECTION_LABELS,
  GRADE_LABELS,
  HANDWRITING_STEP_LABELS,
  MASTERY_LEVEL_LABELS,
  QUIZ_DIFFICULTY_LABELS,
  QUIZ_MODE_LABELS,
  QUIZ_TYPE_PRESET_LABELS,
  SUBJECT_LABELS,
} from '@/types/study'
import type {
  DisputeReason,
  EnglishDirection,
  ErrorType,
  HandwritingGradeResult,
  KnowledgeNode,
  MasteryLevel,
  MistakeRecord,
  ModelConfig,
  QuizDifficulty,
  QuizHistoryRecord,
  QuizMode,
  QuizQuestion,
  QuizTypePreset,
  SubjectId,
} from '@/types/study'

const DIFFICULTY_SEQUENCE: QuizDifficulty[] = ['basic', 'intermediate', 'challenge']

function optionLabel(index: number): string {
  return String.fromCharCode(65 + index)
}

const LEVEL_STYLE: Record<MasteryLevel, string> = {
  unassessed: 'bg-surface-2 text-text-muted',
  evaluating: 'bg-info-soft text-info',
  weak: 'bg-danger-soft text-danger',
  basic: 'bg-accent-soft text-accent',
  mastered: 'bg-success-soft text-success',
}

function MasteryChip({ node }: { node?: KnowledgeNode }) {
  if (!node) return null
  const level = node.masteryLevel ?? 'unassessed'
  return (
    <span className={`chip ${LEVEL_STYLE[level]}`} title={node.masteryBasis}>
      {MASTERY_LEVEL_LABELS[level]}
      {level === 'evaluating' ? ` · 已测 ${node.evidenceCount ?? 0}/3 次` : ''}
    </span>
  )
}

interface QuestionCardProps {
  question: QuizQuestion
  index: number
  state: QuizQuestionDraftState
  masteryNode?: KnowledgeNode
  restoredImage?: string
  grading: boolean
  sampleLines: string[]
  padRef: (handle: HandwritingPadHandle | null) => void
  onSelectOption: (questionId: string, optionIndex: number) => void
  onCheckChoice: (question: QuizQuestion) => void
  onPatchSubjective: (questionId: string, patch: Partial<QuizQuestionDraftState>) => void
  onGradeSubjective: (question: QuizQuestion) => void
  onToggleHint: (questionId: string) => void
  onSaveMistake: (question: QuizQuestion) => void
  /** 打开 AI 老师引导抽屉；postSubmit=false 为提交前提示/引导，true 为提交后讲解 */
  onOpenTutor: (question: QuizQuestion, postSubmit: boolean) => void
  /** 针对某个错因再练一道 */
  onFollowUp: (question: QuizQuestion, errorType: ErrorType) => void
  /** 该题是否已标记争议（争议题暂不计入掌握度） */
  disputed?: boolean
  disputeReason?: DisputeReason
  onDispute: (question: QuizQuestion, reason: DisputeReason) => void
  onRestoreDispute: (question: QuizQuestion) => void
  onRecheck: (question: QuizQuestion) => void
  rechecking: boolean
  recheckConclusion?: string
  deepseekConfig: ModelConfig
  /** 当前学科与子方向（B 站推荐用） */
  subjectId: SubjectId
  direction?: EnglishDirection
}

function QuestionCard({
  question,
  index,
  state,
  masteryNode,
  restoredImage,
  grading,
  sampleLines,
  padRef,
  onSelectOption,
  onCheckChoice,
  onPatchSubjective,
  onGradeSubjective,
  onToggleHint,
  onSaveMistake,
  onOpenTutor,
  onFollowUp,
  disputed,
  disputeReason,
  onDispute,
  onRestoreDispute,
  onRecheck,
  rechecking,
  recheckConclusion,
  deepseekConfig,
  subjectId,
  direction,
}: QuestionCardProps) {
  const grade = state.grade
  const aiErrorType =
    question.type === 'subjective' ? normalizeErrorType(grade?.errorType) : undefined
  const [pickedErrorType, setPickedErrorType] = useState<ErrorType | undefined>(aiErrorType)
  const [disputeOpen, setDisputeOpen] = useState(false)
  const effectiveErrorType = pickedErrorType ?? aiErrorType ?? ERROR_TYPES[0]
  const isWrong =
    question.type === 'choice'
      ? Boolean(state.graded && !state.correct)
      : Boolean(grade && !grade.isCorrect)
  const graded = question.type === 'choice' ? Boolean(state.graded) : Boolean(grade)
  return (
    <section id={`quiz-q-${index}`} className="card space-y-4 scroll-mt-20">
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip bg-accent-soft text-accent">第 {index + 1} 题</span>
        <span className="chip bg-surface-2 text-text-muted">
          {QUIZ_DIFFICULTY_LABELS[question.difficulty]}
        </span>
        <span className="chip bg-surface-2 text-text-muted">
          {question.type === 'choice' ? '单项选择' : '主观推导'}
        </span>
        <span className="text-xs text-text-muted">
          {question.chapterTitle} · {question.knowledgeName}
        </span>
        <MasteryChip node={masteryNode} />
      </div>

      <div className="text-lg leading-relaxed text-text md:text-xl">
        <MathText text={question.stem} />
      </div>

      {question.type === 'choice' ? (
        <>
          <div className="space-y-2">
            {(question.options ?? []).map((option, optionIndex) => {
              const isChosen = state.selected === optionIndex
              const isCorrectOption = optionIndex === Number(question.referenceAnswer)
              let style = 'border-border bg-white text-text hover:bg-surface-2'
              if (!state.graded && isChosen) {
                style = 'border-accent bg-accent-soft text-accent ring-2 ring-accent-ring'
              }
              if (state.graded && isCorrectOption) {
                style = 'border-success bg-success-soft text-success ring-2 ring-success/30'
              }
              if (state.graded && isChosen && !isCorrectOption) {
                style = 'border-danger bg-danger-soft text-danger ring-2 ring-danger/30'
              }
              return (
                <button
                  key={optionIndex}
                  type="button"
                  disabled={state.graded}
                  onClick={() => onSelectOption(question.id, optionIndex)}
                  className={`flex w-full items-start gap-2 rounded-md border-[1.5px] px-3 py-2.5 text-left text-sm transition-colors disabled:cursor-default md:text-base ${style}`}
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-xs font-semibold">
                    {optionLabel(optionIndex)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <MathText text={option} />
                  </span>
                  {isChosen && <Check size={15} className="mt-0.5 shrink-0" />}
                </button>
              )
            })}
          </div>

          {!state.graded ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-primary"
                onClick={() => onCheckChoice(question)}
              >
                <Check size={15} /> 提交并核对答案
              </button>
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs"
                onClick={() => onOpenTutor(question, false)}
              >
                <Lightbulb size={13} /> 提示我 / 引导我
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`chip ${
                    state.correct ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'
                  }`}
                >
                  {state.correct ? '回答正确' : '回答错误'}
                </span>
                {masteryNode && (
                  <span className="text-xs text-text-muted">
                    这道题对应的知识点：{masteryNode.masteryBasis}
                  </span>
                )}
                {!state.correct && (
                  <button
                    type="button"
                    className="btn-secondary px-2.5 py-1 text-xs"
                    disabled={state.savedMistake}
                    onClick={() => onSaveMistake(question)}
                  >
                    <BookmarkPlus size={13} />
                    {state.savedMistake ? '已收入错题本' : '收入错题本'}
                  </button>
                )}
              </div>
              <div className="rounded-md bg-surface-2 p-3 text-sm leading-relaxed text-text-muted">
                <div className="mb-1 text-xs font-medium text-text-muted">
                  解析（正确答案 {optionLabel(Number(question.referenceAnswer))}）
                </div>
                <MathText text={question.explanation} />
              </div>
              {!state.correct && (
                <BilibiliRecommend
                  compact
                  limit={1}
                  subjectId={subjectId}
                  direction={direction}
                  knowledgeName={question.knowledgeName}
                  chapterTitle={question.chapterTitle}
                  errorType={effectiveErrorType}
                />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn-secondary px-3 py-1.5 text-xs"
                  onClick={() => onOpenTutor(question, true)}
                >
                  <BookOpen size={13} /> 讲给我听（AI 老师完整讲解）
                </button>
                {!state.correct && (
                  <>
                    <label className="inline-flex items-center gap-1 text-xs text-text-muted">
                      错因：
                      <select
                        className="rounded-md border border-border bg-white px-1.5 py-1 text-xs"
                        value={effectiveErrorType}
                        onChange={(e) => setPickedErrorType(e.target.value as ErrorType)}
                      >
                        {ERROR_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {errorTypeLabel(t)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="btn-secondary px-3 py-1.5 text-xs"
                      onClick={() => onFollowUp(question, effectiveErrorType)}
                    >
                      <RefreshCw size={13} /> 针对这个错误再练一道
                    </button>
                    <QuotaCostHint
                      provider="deepseek"
                      config={deepseekConfig}
                    />
                  </>
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-border bg-white p-0.5">
              <button
                type="button"
                onClick={() => onPatchSubjective(question.id, { answerMode: 'handwriting' })}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs transition-colors ${
                  (state.answerMode ?? 'handwriting') === 'handwriting'
                    ? 'bg-accent-soft text-accent'
                    : 'text-text-muted hover:bg-surface-2'
                }`}
              >
                <PenLine size={13} /> 手写画板（推荐）
              </button>
              <button
                type="button"
                onClick={() => onPatchSubjective(question.id, { answerMode: 'keyboard' })}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs transition-colors ${
                  state.answerMode === 'keyboard'
                    ? 'bg-accent-soft text-accent'
                    : 'text-text-muted hover:bg-surface-2'
                }`}
              >
                <Keyboard size={13} /> 键盘作答
              </button>
            </div>
            {question.hint && (
              <button
                type="button"
                onClick={() => onToggleHint(question.id)}
                className="inline-flex items-center gap-1 text-xs text-accent"
              >
                {state.hintUsed ? '已查看解题提示' : '查看解题提示'}
                {state.hintUsed ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            )}
            {!grade && (
              <button
                type="button"
                onClick={() => onOpenTutor(question, false)}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-white px-2 py-1 text-xs text-text-muted hover:bg-surface-2"
              >
                <Lightbulb size={12} /> 提示我 / 引导我
              </button>
            )}
          </div>

          {question.hint && state.hintUsed && (
            <p className="rounded-md bg-accent-soft/60 px-3 py-2 text-xs leading-relaxed text-text-muted">
              <MathText text={question.hint} />
              <span className="mt-1 block text-text-subtle">
                查看提示后答对会按“提示后答对”计算，掌握度提升幅度略低。
              </span>
            </p>
          )}

          {(state.answerMode ?? 'handwriting') === 'handwriting' ? (
            grade ? (
              restoredImage ? (
                <div className="space-y-1.5">
                  <div className="text-xs text-text-muted">你的手写作答（已保存）</div>
                  <img
                    src={restoredImage}
                    alt="手写作答"
                    className="max-h-72 w-auto rounded-md border border-border bg-white"
                  />
                </div>
              ) : null
            ) : (
              <HandwritingPad
                key={question.id}
                ref={padRef}
                sampleLines={sampleLines}
                initialImage={restoredImage}
              />
            )
          ) : (
            <textarea
              className="input min-h-[140px] resize-y font-mono text-xs leading-relaxed"
              placeholder="在这里输入你的推导过程或答案要点……"
              value={state.text ?? ''}
              disabled={Boolean(grade)}
              onChange={(event) => onPatchSubjective(question.id, { text: event.target.value })}
            />
          )}

          {!grade && (
            <button
              type="button"
              className="btn-primary"
              disabled={grading}
              onClick={() => onGradeSubjective(question)}
            >
              {grading ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              {grading
                ? '正在逐行批改…'
                : (state.answerMode ?? 'handwriting') === 'handwriting'
                  ? '导出手写图并提交逐行批改'
                  : '提交文本作答并逐条批改'}
            </button>
          )}

          {grade && (
            <div className="space-y-3 rounded-lg border border-border bg-surface-2/40 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`chip ${
                    grade.isDemo ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'
                  }`}
                >
                  <Sparkles size={12} />
                  {grade.isDemo
                    ? '演示批改（示例数据）'
                    : grade.isPublic
                      ? 'AI 图片识别批改（公共体验）'
                      : 'AI 图片识别批改'}
                </span>
                <span
                  className={`chip ${
                    grade.score >= 60 ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'
                  }`}
                >
                  {grade.score} / 100
                </span>
                <MasteryChip node={masteryNode} />
              </div>

              <div>
                <div className="mb-1.5 text-xs font-medium text-text-muted">逐行步骤批改</div>
                <ol className="space-y-2">
                  {grade.recognizedSteps.map((step, stepIndex) => (
                    <li
                      key={`${stepIndex}-${step.step}`}
                      className="flex gap-2 rounded-md border border-border bg-white p-2.5"
                    >
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white ${
                          step.status === 'correct'
                            ? 'bg-success'
                            : step.status === 'error'
                              ? 'bg-danger'
                              : 'bg-warning'
                        }`}
                        aria-label={HANDWRITING_STEP_LABELS[step.status]}
                      >
                        {step.status === 'correct' ? (
                          <Check size={12} />
                        ) : step.status === 'error' ? (
                          <X size={12} />
                        ) : (
                          <AlertTriangle size={11} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm leading-relaxed text-text">
                          <MathText text={step.step} />
                        </div>
                        <div
                          className={`mt-1 text-xs ${
                            step.status === 'correct'
                              ? 'text-success'
                              : step.status === 'error'
                                ? 'text-danger'
                                : 'text-warning'
                          }`}
                        >
                          {HANDWRITING_STEP_LABELS[step.status]} · {step.comment}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              <div>
                <div className="mb-1 text-xs font-medium text-text-muted">整体错因总结</div>
                <div className="text-sm leading-relaxed text-text">
                  <MathText text={grade.errorSummary} />
                </div>
              </div>

              <div>
                <div className="mb-1 text-xs font-medium text-text-muted">标准推导过程</div>
                <div className="text-sm leading-relaxed text-text-muted">
                  <MathText text={grade.standardSolution} />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn-secondary px-3 py-1.5 text-xs"
                  onClick={() => onOpenTutor(question, true)}
                >
                  <BookOpen size={13} /> 讲给我听（AI 老师完整讲解）
                </button>
                {isWrong && (
                  <>
                    <label className="inline-flex items-center gap-1 text-xs text-text-muted">
                      错因（可手改确认）：
                      <select
                        className="rounded-md border border-border bg-white px-1.5 py-1 text-xs"
                        value={effectiveErrorType}
                        onChange={(e) => setPickedErrorType(e.target.value as ErrorType)}
                      >
                        {ERROR_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {errorTypeLabel(t)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="btn-secondary px-3 py-1.5 text-xs"
                      onClick={() => onFollowUp(question, effectiveErrorType)}
                    >
                      <RefreshCw size={13} /> 针对这个错误再练一道
                    </button>
                    <QuotaCostHint
                      provider="deepseek"
                      config={deepseekConfig}
                    />
                  </>
                )}
              </div>

              {isWrong && (
                <BilibiliRecommend
                  compact
                  limit={1}
                  subjectId={subjectId}
                  direction={direction}
                  knowledgeName={question.knowledgeName}
                  chapterTitle={question.chapterTitle}
                  errorType={effectiveErrorType}
                />
              )}

              {grade.isDemo && (
                <p className="text-xs leading-relaxed text-text-subtle">
                  当前使用演示批改（示例数据），在设置页填入 AI 图片识别服务 Key 后会自动切换为真实批改。
                </p>
              )}

              {grade.fallbackReason && (
                <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                  <div>
                    <div className="font-medium">实时批改未成功，已回退演示批改</div>
                    <div className="mt-0.5 text-xs opacity-90">{grade.fallbackReason}</div>
                    <div className="mt-0.5 text-xs opacity-90">
                      请到设置页确认已启用个人 AI 服务、未勾选强制演示模式，并测试连通性。
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={state.savedMistake}
                  onClick={() => onSaveMistake(question)}
                >
                  <BookmarkPlus size={15} />
                  {state.savedMistake ? '已收入错题本' : '将本次手写稿与逐行批改收入错题本'}
                </button>
                {state.savedMistake && (
                  <Link
                    to="/mistakes"
                    className="self-center text-xs text-accent underline-offset-2 hover:underline"
                  >
                    前往“错题与课堂”查看原图与批改详情
                  </Link>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {graded && (
        <div className="rounded-md border border-border bg-surface-2/40 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="inline-flex items-center gap-1 text-text-muted transition-colors hover:text-text"
              onClick={() => setDisputeOpen((prev) => !prev)}
            >
              <AlertTriangle size={12} /> 对本题有疑问 / 纠错
              {disputeOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
            {disputed && (
              <span className="chip bg-warning-soft text-warning">已标记争议 · 暂不计入掌握度</span>
            )}
          </div>

          {disputed && (
            <div className="mt-2 rounded bg-warning-soft px-2.5 py-2 leading-relaxed text-warning">
              已标记为争议题
              {disputeReason ? `（${DISPUTE_REASON_LABELS[disputeReason]}）` : ''}
              ：本次作答已从掌握度统计中排除，学习档案与复习排期已重算。
              <button
                type="button"
                className="ml-2 underline underline-offset-2"
                onClick={() => onRestoreDispute(question)}
              >
                撤销标记
              </button>
            </div>
          )}

          {disputeOpen && (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {(['question_error', 'answer_error', 'out_of_scope'] as DisputeReason[]).map(
                  (reason) => (
                    <button
                      key={reason}
                      type="button"
                      disabled={disputed}
                      className="rounded-md border border-border bg-white px-2 py-1 text-text-muted transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40"
                      onClick={() => onDispute(question, reason)}
                    >
                      {DISPUTE_REASON_LABELS[reason]}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  className="rounded-md border border-border bg-white px-2 py-1 text-text-muted transition-colors hover:bg-surface-2"
                  onClick={() => onOpenTutor(question, true)}
                >
                  解析看不懂 · 换种讲法
                </button>
                <button
                  type="button"
                  className="rounded-md border border-border bg-white px-2 py-1 text-text-muted transition-colors hover:bg-surface-2 disabled:opacity-40"
                  disabled={rechecking}
                  onClick={() => onRecheck(question)}
                >
                  {rechecking ? '正在核查…' : '重新核查'}
                </button>
              </div>
              <p className="text-text-subtle">
                标记争议后该题暂不计入掌握度，撤销后自动恢复；重新核查会复核题干、选项、答案与解析是否一致。
              </p>
              {recheckConclusion && (
                <div className="rounded bg-white px-2.5 py-2 leading-relaxed text-text-muted">
                  核查结论：{recheckConclusion}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

export function QuizMe() {
  const {
    activeAccount,
    getKnowledgeNodes,
    getAttempts,
    markAttemptDisputed,
    getMistakes,
    getLatestDiagnostic,
    recordAttempt,
    addMistakeRecord,
    quizDrafts,
    getQuizDraft,
    saveQuizDraft,
    clearQuizDraft,
    getPendingJob,
    dismissPendingJob,
    startAdaptiveQuiz,
    getQuizHistory,
    addQuizHistory,
    deleteQuizHistory,
    quizFocusMode,
    setQuizFocusMode,
  } = useApp()

  const latestDraft = useMemo(() => {
    return (
      Object.values(quizDrafts)
        .filter((item) => item.accountId === activeAccount.id)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null
    )
  }, [quizDrafts, activeAccount.id])

  const [subject, setSubject] = useState<SubjectId>(() => latestDraft?.subjectId ?? 'advanced_math')
  const [direction, setDirection] = useState<EnglishDirection>(
    () => latestDraft?.direction ?? 'cet4',
  )
  const [mode, setMode] = useState<QuizMode>(() => latestDraft?.config.mode ?? 'weak_points')
  const [difficulty, setDifficulty] = useState<QuizDifficulty>(
    () => latestDraft?.config.difficulty ?? 'intermediate',
  )
  const [typePreset, setTypePreset] = useState<QuizTypePreset>(
    () => latestDraft?.config.typePreset ?? 'mixed',
  )
  const [chapterId, setChapterId] = useState(() => latestDraft?.config.chapterId ?? '')
  const [configOpen, setConfigOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmAction, setConfirmAction] = useState<'generate' | 'discard' | null>(null)
  const [gradingIds, setGradingIds] = useState<Record<string, boolean>>({})
  const [restoredImages, setRestoredImages] = useState<Record<string, string>>({})
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyView, setHistoryView] = useState<QuizHistoryRecord | null>(null)
  const [paperMode, setPaperMode] = useState<'white' | 'paper'>('white')
  const padRefs = useRef<Record<string, HandwritingPadHandle | null>>({})
  const [searchParams, setSearchParams] = useSearchParams()
  const [tutor, setTutor] = useState<{ question: QuizQuestion; postSubmit: boolean } | null>(null)
  const [tutorSession, setTutorSession] = useState(0)
  const [followUpLoading, setFollowUpLoading] = useState(false)
  const [recheckIds, setRecheckIds] = useState<Record<string, boolean>>({})
  const [recheckResults, setRecheckResults] = useState<Record<string, string>>({})
  const autoLaunchRef = useRef<string | null>(null)

  const effDirection = subject === 'english' ? direction : undefined
  const chapters = useMemo(() => getChapters(subject, effDirection), [subject, effDirection])
  const knowledgeNodes = getKnowledgeNodes(subject, effDirection)
  const draft = getQuizDraft(subject, effDirection)
  const pendingJob = getPendingJob('quiz', subject, effDirection)
  const generating = pendingJob?.status === 'running'
  const historyList = getQuizHistory(subject, effDirection)
  const learnerTags = useMemo(() => {
    return buildLearnerProfile({
      attempts: getAttempts(subject, effDirection),
      mistakes: getMistakes(subject, effDirection),
      nodes: knowledgeNodes,
    }).learnerTags
  }, [getAttempts, getMistakes, subject, effDirection, knowledgeNodes])

  const displayGrade =
    getLatestDiagnostic(subject, effDirection)?.survey.grade ?? activeAccount.grade
  const aiSource = useAiRunSource(activeAccount.aiConfig)
  const deepseekReady = aiSource.textMode !== 'demo'
  const activeChapterId = chapterId || chapters[0]?.id || ''

  const questions = draft?.questions ?? []
  const states = draft?.states ?? {}

  /* 恢复草稿中的手写图（用于显��已保存手写稿，或继续在画板上编辑） */
  useEffect(() => {
    if (!draft) return
    const missing = Object.entries(draft.states).filter(
      ([questionId, state]) => state.mediaKey && !restoredImages[questionId],
    )
    if (missing.length === 0) return
    let cancelled = false
    void Promise.all(
      missing.map(async ([questionId, state]) => {
        const url = await getMediaImage(state.mediaKey as string)
        return [questionId, url] as const
      }),
    ).then((entries) => {
      if (cancelled) return
      setRestoredImages((prev) => {
        const next = { ...prev }
        let changed = false
        for (const [questionId, url] of entries) {
          if (url && !next[questionId]) {
            next[questionId] = url
            changed = true
          }
        }
        return changed ? next : prev
      })
    })
    return () => {
      cancelled = true
    }
  }, [draft, restoredImages])

  /* 恢复未完成练习时自动定位回上次停留的题目 */
  const restoredScrollRef = useRef(false)
  useEffect(() => {
    if (restoredScrollRef.current || !draft || draft.questions.length === 0) return
    restoredScrollRef.current = true
    const index = draft.currentIndex
    requestAnimationFrame(() => {
      document.getElementById(`quiz-q-${index}`)?.scrollIntoView({ block: 'start' })
    })
  }, [draft])

  /* 专注模式：Esc 退出，离开页面自动复位 */
  useEffect(() => {
    if (!quizFocusMode) return
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setQuizFocusMode(false)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [quizFocusMode, setQuizFocusMode])

  useEffect(() => {
    return () => setQuizFocusMode(false)
  }, [setQuizFocusMode])

  const weakNodes = useMemo(() => {
    const learned = knowledgeNodes.filter((node) => node.isLearned)
    return learned
      .filter((node) => node.masteryLevel === 'weak' || node.masteryScore < 60)
      .slice()
      .sort((a, b) => a.masteryScore - b.masteryScore)
  }, [knowledgeNodes])

  const targetNodes = useMemo<KnowledgeNode[]>(() => {
    if (mode === 'chapter') {
      const chapter = chapters.find((item) => item.id === activeChapterId)
      return chapter ? chapter.knowledge : []
    }
    if (weakNodes.length > 0) return weakNodes.slice(0, 8)
    const learned = knowledgeNodes.filter((node) => node.isLearned)
    if (learned.length > 0) {
      return learned.slice().sort((a, b) => a.masteryScore - b.masteryScore).slice(0, 8)
    }
    return getAllKnowledge(subject, effDirection).slice(0, 6)
  }, [mode, chapters, activeChapterId, weakNodes, knowledgeNodes, subject, effDirection])

  const sampleLines = useMemo(
    () => getSampleHandwritingLines(subject, effDirection),
    [subject, effDirection],
  )

  const gradedCount = questions.filter((question) =>
    question.type === 'choice'
      ? Boolean(states[question.id]?.graded)
      : Boolean(states[question.id]?.grade),
  ).length
  const allDone = questions.length > 0 && gradedCount === questions.length
  const unansweredCount = questions.length - gradedCount
  const correctCount = questions.filter((question) =>
    question.type === 'choice'
      ? states[question.id]?.correct
      : states[question.id]?.grade?.isCorrect,
  ).length
  const currentIndex = Math.min(
    Math.max(0, draft?.currentIndex ?? 0),
    Math.max(0, questions.length - 1),
  )

  /* 全部完成即自动归档进历史练习（每份草稿只归档一次） */
  useEffect(() => {
    if (!draft || draft.archived || !allDone) return
    const record: QuizHistoryRecord = {
      id: genId('quizhist'),
      subjectId: subject,
      direction: effDirection,
      title: `${SUBJECT_LABELS[subject]}${
        effDirection ? ` · ${ENGLISH_DIRECTION_LABELS[effDirection]}` : ''
      } · ${QUIZ_MODE_LABELS[draft.config.mode]}`,
      difficulty: draft.config.difficulty,
      mode: draft.config.mode,
      questions: draft.questions,
      userAnswers: Object.fromEntries(
        draft.questions.map((question) => {
          const state = draft.states[question.id] ?? {}
          return [
            question.id,
            {
              selected: state.selected,
              text: state.text,
              correct:
                question.type === 'choice'
                  ? Boolean(state.correct)
                  : Boolean(state.grade?.isCorrect),
              score: state.grade?.score,
              grade: state.grade,
            },
          ]
        }),
      ),
      correctCount,
      totalCount: draft.questions.length,
      completedAt: new Date().toISOString(),
    }
    addQuizHistory(record)
    saveQuizDraft({ ...draft, archived: true, updatedAt: new Date().toISOString() })
  }, [
    allDone,
    draft,
    subject,
    effDirection,
    correctCount,
    addQuizHistory,
    saveQuizDraft,
  ])

  function resetLocalNotice() {
    setNotice(null)
    setError(null)
  }

  /** 切换学科时回填该学科草稿里的出题配置（事件驱动，避免 effect 中同步 setState） */
  function applyDraftConfig(targetSubject: SubjectId, targetDirection?: EnglishDirection) {
    const existing =
      quizDrafts[`${activeAccount.id}::${subjectKeyOf(targetSubject, targetDirection)}`] ?? null
    if (!existing) {
      setChapterId('')
      return
    }
    setMode(existing.config.mode)
    setDifficulty(existing.config.difficulty)
    setTypePreset(existing.config.typePreset)
    setChapterId(existing.config.chapterId)
  }

  function selectSubject(id: SubjectId) {
    if (id === subject) return
    const nextDirection = id === 'english' ? direction : undefined
    setSubject(id)
    applyDraftConfig(id, nextDirection)
    resetLocalNotice()
    setConfigOpen(false)
    setQuizFocusMode(false)
  }

  function selectDirection(value: EnglishDirection) {
    if (value === direction) return
    setDirection(value)
    applyDraftConfig('english', value)
    resetLocalNotice()
    setConfigOpen(false)
    setQuizFocusMode(false)
  }

  function buildTargetsFor(nextMode: QuizMode, nextChapterId: string): QuizTarget[] {
    const chapterNodes =
      nextMode === 'chapter'
        ? chapters.find((item) => item.id === nextChapterId)?.knowledge ?? []
        : []
    const source = nextMode === 'chapter' ? chapterNodes : targetNodes
    return source.map((node) => ({
      id: node.id,
      name: node.name,
      chapterId: node.chapterId,
      chapterTitle: chapters.find((chapter) => chapter.id === node.chapterId)?.title ?? '',
    }))
  }

  async function runGenerate() {
    const nextTargets = buildTargetsFor(mode, activeChapterId)
    if (nextTargets.length === 0) {
      setError('当前范围内没有可用知识点，请先完成一次水平测评，或切换为按章节出题。')
      return
    }
    setConfigOpen(false)
    resetLocalNotice()
    await startAdaptiveQuiz({
      params: {
        gradeLabel: GRADE_LABELS[displayGrade],
        subjectId: subject,
        subjectLabel: SUBJECT_LABELS[subject],
        direction: effDirection,
        directionLabel: effDirection ? ENGLISH_DIRECTION_LABELS[effDirection] : undefined,
        mode,
        difficulty,
        typePreset,
        targets: nextTargets,
      },
      chapterId: mode === 'chapter' ? activeChapterId : '',
    })
  }

  function requestGenerate() {
    if (questions.length > 0 && unansweredCount > 0) {
      setConfirmAction('generate')
      return
    }
    void runGenerate()
  }

  function requestDiscard() {
    if (questions.length === 0) return
    setConfirmAction('discard')
  }

  async function confirmAndAct() {
    const action = confirmAction
    setConfirmAction(null)
    if (!action) return
    await clearQuizDraft(subject, effDirection)
    setGradingIds({})
    setRestoredImages({})
    padRefs.current = {}
    resetLocalNotice()
    if (action === 'generate') await runGenerate()
  }

  function patchSubjective(questionId: string, patch: Partial<QuizQuestionDraftState>) {
    if (!draft) return
    const current = draft.states[questionId] ?? {}
    saveQuizDraft({
      ...draft,
      states: { ...draft.states, [questionId]: { ...current, ...patch } },
      updatedAt: new Date().toISOString(),
    })
  }

  function selectOption(question: QuizQuestion, optionIndex: number) {
    const current = states[question.id]
    if (current?.graded) return
    patchSubjective(question.id, { selected: optionIndex })
  }

  function checkChoice(question: QuizQuestion) {
    if (!draft) return
    const state = draft.states[question.id]
    if (state?.graded) return
    if (state?.selected === undefined) {
      setError('请先选择一个选项再提交。')
      return
    }
    const correct = String(state.selected) === question.referenceAnswer
    const attemptId = draft.attemptIds[question.id] ?? genId('attempt')
    saveQuizDraft({
      ...draft,
      attemptIds: { ...draft.attemptIds, [question.id]: attemptId },
      states: {
        ...draft.states,
        [question.id]: { ...state, graded: true, correct },
      },
      updatedAt: new Date().toISOString(),
    })
    recordAttempt({
      attemptId,
      subjectId: subject,
      direction: effDirection,
      knowledgeId: question.knowledgeId,
      difficulty: question.difficulty,
      correct,
      usedHint: state.hintUsed === true,
      source: 'quiz',
      questionId: question.id,
      createdAt: new Date().toISOString(),
    })
    setError(null)
  }

  async function gradeSubjective(question: QuizQuestion) {
    if (!draft) return
    const state = draft.states[question.id] ?? {}
    if (state.grade || gradingIds[question.id]) return
    setError(null)

    if ((state.answerMode ?? 'handwriting') === 'handwriting') {
      const pad = padRefs.current[question.id]
      if (!pad || !pad.hasInk()) {
        setError('请先在画板书写，或点击“填入示例手写推导”快速体验逐行批改。')
        return
      }
    } else if (!(state.text ?? '').trim()) {
      setError('请先输入你的作答内容。')
      return
    }

    setGradingIds((prev) => ({ ...prev, [question.id]: true }))
    try {
      let grade: HandwritingGradeResult
      let imageDataUrl: string | undefined
      if ((state.answerMode ?? 'handwriting') === 'handwriting') {
        const pad = padRefs.current[question.id]
        imageDataUrl = pad?.exportPngDataUrl() ?? ''
        if (!imageDataUrl) {
          setError('画板导出失败，请重新书写后再试。')
          return
        }
        grade = await gradeHandwritingAnswer(
          {
            question,
            imageDataUrl,
            gradeLabel: GRADE_LABELS[displayGrade],
            subjectLabel: SUBJECT_LABELS[subject],
            subjectId: subject,
            direction: effDirection,
          },
          activeAccount.aiConfig.qwenVision,
          isVisionForcedDemo(activeAccount.aiConfig),
        )
      } else {
        grade = await gradeTextSubjectiveAnswer(
          {
            question,
            answer: state.text ?? '',
            gradeLabel: GRADE_LABELS[displayGrade],
            subjectLabel: SUBJECT_LABELS[subject],
            subjectId: subject,
            direction: effDirection,
          },
          activeAccount.aiConfig.deepseek,
        )
      }

      let mediaKey = state.mediaKey
      if (imageDataUrl) {
        mediaKey = genId('quizimg')
        await saveMediaImage(mediaKey, activeAccount.id, imageDataUrl)
        setRestoredImages((prev) => ({ ...prev, [question.id]: imageDataUrl as string }))
      }

      const attemptId = draft.attemptIds[question.id] ?? genId('attempt')
      saveQuizDraft({
        ...draft,
        attemptIds: { ...draft.attemptIds, [question.id]: attemptId },
        states: {
          ...draft.states,
          [question.id]: { ...state, grade, mediaKey },
        },
        updatedAt: new Date().toISOString(),
      })
      recordAttempt({
        attemptId,
        subjectId: subject,
        direction: effDirection,
        knowledgeId: question.knowledgeId,
        difficulty: question.difficulty,
        correct: grade.isCorrect,
        usedHint: state.hintUsed === true,
        errorType: !grade.isCorrect ? normalizeErrorType(grade.errorType) ?? undefined : undefined,
        source: 'quiz',
        questionId: question.id,
        createdAt: new Date().toISOString(),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : '批改失败，请稍后重试。')
    } finally {
      setGradingIds((prev) => ({ ...prev, [question.id]: false }))
    }
  }

  function toggleHint(questionId: string) {
    const current = states[questionId] ?? {}
    patchSubjective(questionId, { hintUsed: !current.hintUsed })
  }

  /** 标记争议：立即排除该次作答并联动重算掌握度 / 薄弱点 / 复习排期 */
  function markDispute(question: QuizQuestion, reason: DisputeReason) {
    const attemptId = draft?.attemptIds[question.id]
    if (!attemptId) {
      setError('未找到本题的作答记录，请刷新页面或到历史练习中处理。')
      return
    }
    const result = markAttemptDisputed(attemptId, reason)
    if (!result.updated) {
      setError('标记争议失败：未找到对应作答记录，请稍后重试。')
      return
    }
    patchSubjective(question.id, { disputed: true, disputeReason: reason })
    setError(null)
    setNotice(
      `已标记为争议题（${DISPUTE_REASON_LABELS[reason]}），该次作答已从掌握度统计中排除，学习档案与复习排期已重算。`,
    )
  }

  function restoreDispute(question: QuizQuestion) {
    const attemptId = draft?.attemptIds[question.id]
    if (!attemptId) return
    markAttemptDisputed(attemptId, 'question_error', true)
    patchSubjective(question.id, { disputed: undefined, disputeReason: undefined })
    setNotice('已撤销争议标记，该次作答已恢复计入掌握度。')
  }

  async function recheck(question: QuizQuestion) {
    if (recheckIds[question.id]) return
    setRecheckIds((prev) => ({ ...prev, [question.id]: true }))
    try {
      const result = await recheckQuizQuestion(
        {
          question,
          gradeLabel: GRADE_LABELS[displayGrade],
          subjectLabel: SUBJECT_LABELS[subject],
        },
        activeAccount.aiConfig.deepseek,
      )
      setRecheckResults((prev) => ({
        ...prev,
        [question.id]: `${result.isDemo ? '本地核查' : 'AI 核查'}：${result.conclusion}`,
      }))
    } catch (err) {
      setRecheckResults((prev) => ({
        ...prev,
        [question.id]: err instanceof Error ? err.message : '核查失败，请稍后重试。',
      }))
    } finally {
      setRecheckIds((prev) => ({ ...prev, [question.id]: false }))
    }
  }

  /** 历史练习中定位某题的作答证据（优先精确 questionId，其次同知识点同结果） */
  function findAttemptForQuestion(
    questionId: string,
    knowledgeId: string,
    correct?: boolean,
  ): { attemptId: string; disputed: boolean } | null {
    const attempts = getAttempts(subject, effDirection)
    const exact = attempts.find((item) => item.questionId === questionId)
    const fallback =
      exact ??
      attempts
        .filter(
          (item) =>
            item.knowledgeId === knowledgeId &&
            (correct === undefined || item.correct === correct),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    if (!fallback) return null
    return { attemptId: fallback.attemptId, disputed: fallback.disputed === true }
  }

  async function saveMistake(question: QuizQuestion) {
    if (!draft) return
    const state = draft.states[question.id] ?? {}
    if (state.savedMistake) return
    const record: MistakeRecord = {
      id: genId('mistake'),
      accountId: activeAccount.id,
      subjectId: subject,
      direction: effDirection,
      recognizedLatex: question.stem,
      errorDiagnosis:
        question.type === 'choice'
          ? `选择题作答错误：正确答案为 ${optionLabel(
              Number(question.referenceAnswer),
            )}。\n${question.explanation}`
          : (state.grade?.errorSummary ?? question.explanation),
      standardSolution: state.grade?.standardSolution ?? question.explanation,
      knowledgeIds: [question.knowledgeId],
      errorType: state.grade ? normalizeErrorType(state.grade.errorType) ?? undefined : undefined,
      errorTypeConfirmed: false,
      isDemo: true,
      reviewStatus: 'pending',
      createdAt: new Date().toISOString(),
    }
    await addMistakeRecord(
      record,
      question.type === 'subjective' ? restoredImages[question.id] : undefined,
      { skipPenalty: true },
    )
    patchSubjective(question.id, { savedMistake: true })
    setNotice('已收入错题本，可前往“错题与课堂”查看原图与复盘。')
  }

  function goToIndex(index: number) {
    if (!draft) return
    const clamped = Math.max(0, Math.min(questions.length - 1, index))
    saveQuizDraft({ ...draft, currentIndex: clamped, updatedAt: new Date().toISOString() })
    requestAnimationFrame(() => {
      document
        .getElementById(`quiz-q-${clamped}`)
        ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    })
  }

  /** 在课程大纲中定位某个知识点（用于 URL 带参的专项练习 / 变式再练） */
  function findKnowledgeTarget(
    subj: SubjectId,
    dir: EnglishDirection | undefined,
    knowledgeId: string,
  ): QuizTarget | null {
    for (const chapter of getChapters(subj, dir)) {
      const node = chapter.knowledge.find((k) => k.id === knowledgeId)
      if (node) {
        return {
          id: node.id,
          name: node.name,
          chapterId: chapter.id,
          chapterTitle: chapter.title,
        }
      }
    }
    return null
  }

  /** 发起一次指定知识点的练习：followUp=true 时只出 1 道针对错因的变式题（0~1 次额度） */
  async function launchTargetedQuiz(opts: {
    subjectId: SubjectId
    direction?: EnglishDirection
    targetIds: string[]
    followUp?: boolean
    errorType?: ErrorType
    originalStem?: string
  }) {
    const { subjectId: subj, direction: dir, targetIds, followUp, errorType, originalStem } = opts
    const targets = targetIds
      .map((id) => findKnowledgeTarget(subj, dir, id))
      .filter((t): t is QuizTarget => Boolean(t))
    if (targets.length === 0) {
      setError('未找到指定知识点，无法发起专项练习。')
      return
    }
    const target = targets[0]
    // 同步页面学科 / 方向到本次练习（放在普通函数中，避免在 effect 内同步 setState）
    if (subj !== subject) setSubject(subj)
    if (subj === 'english' && dir && dir !== direction) setDirection(dir)
    const grade = getLatestDiagnostic(subj, dir)?.survey.grade ?? activeAccount.grade
    const gradeLabel = GRADE_LABELS[grade]
    resetLocalNotice()
    setConfigOpen(false)
    if (followUp) {
      setFollowUpLoading(true)
      try {
        const params: TargetedFollowUpParams = {
          gradeLabel,
          subjectId: subj,
          subjectLabel: SUBJECT_LABELS[subj],
          direction: dir,
          directionLabel: dir ? ENGLISH_DIRECTION_LABELS[dir] : undefined,
          node: target,
          errorType: errorType ?? ERROR_TYPES[0],
          originalStem: originalStem ?? '针对该知识点与错因的变式练习',
          difficulty: 'intermediate',
        }
        const result = await generateTargetedFollowUpQuestion(params, activeAccount.aiConfig.deepseek)
        if (!result.question) {
          setError('未生成可用的变式题，请稍后重试。')
          return
        }
        saveQuizDraft({
          accountId: activeAccount.id,
          subjectId: subj,
          direction: dir,
          config: {
            mode: 'chapter',
            difficulty: 'intermediate',
            typePreset: 'subjective',
            chapterId: target.chapterId,
          },
          questions: [result.question],
          currentIndex: 0,
          states: {},
          attemptIds: {},
          source: result.source,
          notice:
            result.source === 'demo'
              ? '本次使用演示题库生成针对该错因的变式题，完成后掌握度会立即联动。'
              : '已生成 1 道针对该错因的变式题。',
          updatedAt: new Date().toISOString(),
        })
        setGradingIds({})
        setRestoredImages({})
        padRefs.current = {}
      } catch (err) {
        setError(err instanceof Error ? err.message : '生成变式题失败，请稍后重试。')
      } finally {
        setFollowUpLoading(false)
      }
    } else {
      await startAdaptiveQuiz({
        params: {
          gradeLabel,
          subjectId: subj,
          subjectLabel: SUBJECT_LABELS[subj],
          direction: dir,
          directionLabel: dir ? ENGLISH_DIRECTION_LABELS[dir] : undefined,
          mode: 'chapter',
          difficulty: 'intermediate',
          typePreset: 'mixed',
          targets,
        },
        chapterId: target.chapterId,
      })
    }
  }

  /** 从知识地图 / 错题本 / 课堂讲义带参进入时，自动切换学科并发起专项练习或变式再练 */
  useEffect(() => {
    const subj = searchParams.get('subject') as SubjectId | null
    const targetIds = [
      ...(searchParams.get('targets')?.split(',').map((s) => s.trim()).filter(Boolean) ?? []),
      ...(searchParams.get('target') ? [searchParams.get('target') as string] : []),
    ]
    if (!subj || targetIds.length === 0) return
    const key = [
      subj,
      searchParams.get('direction') ?? '',
      targetIds.join(','),
      searchParams.get('followup') ?? '0',
      searchParams.get('errorType') ?? '',
    ].join('|')
    if (autoLaunchRef.current === key) return
    autoLaunchRef.current = key
    const dir =
      subj === 'english'
        ? (searchParams.get('direction') as EnglishDirection | null) ?? 'cet4'
        : undefined
    void launchTargetedQuiz({
      subjectId: subj,
      direction: dir,
      targetIds,
      followUp: searchParams.get('followup') === '1',
      errorType: (searchParams.get('errorType') as ErrorType | null) ?? undefined,
    })
    setSearchParams({}, { replace: true })
    // 仅在带参进入时触发；launchTargetedQuiz 内部已做幂等与学科切换，无需列入依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  function openTutor(question: QuizQuestion, postSubmit: boolean) {
    setTutorSession((session) => session + 1)
    setTutor({ question, postSubmit })
  }
  function closeTutor() {
    setTutor(null)
  }

  async function followUp(question: QuizQuestion, errorType: ErrorType) {
    if (followUpLoading) return
    setQuizFocusMode(false)
    await launchTargetedQuiz({
      subjectId: subject,
      direction: effDirection,
      targetIds: [question.knowledgeId],
      followUp: true,
      errorType,
      originalStem: question.stem,
    })
  }

  const displayNotice = notice ?? draft?.notice ?? null
  const showFocus = quizFocusMode && questions.length > 0
  const visibleQuestions = showFocus ? questions.slice(currentIndex, currentIndex + 1) : questions
  const paperBackground = paperMode === 'paper' ? '#FAF8F3' : '#FFFFFF'

  const renderQuestion = (question: QuizQuestion, index: number) => (
    <QuestionCard
      key={question.id}
      question={question}
      index={index}
      state={states[question.id] ?? {}}
      masteryNode={knowledgeNodes.find((node) => node.id === question.knowledgeId)}
      restoredImage={restoredImages[question.id]}
      grading={Boolean(gradingIds[question.id])}
      sampleLines={sampleLines}
      padRef={(handle) => {
        padRefs.current[question.id] = handle
      }}
      onSelectOption={(questionId, optionIndex) => {
        const target = questions.find((item) => item.id === questionId)
        if (target) selectOption(target, optionIndex)
      }}
      onCheckChoice={checkChoice}
      onPatchSubjective={patchSubjective}
      onGradeSubjective={(target) => void gradeSubjective(target)}
      onToggleHint={toggleHint}
      onSaveMistake={(target) => void saveMistake(target)}
      onOpenTutor={(target, postSubmit) => openTutor(target, postSubmit)}
      onFollowUp={(target, errorType) => void followUp(target, errorType)}
      disputed={states[question.id]?.disputed === true}
      disputeReason={states[question.id]?.disputeReason}
      onDispute={markDispute}
      onRestoreDispute={restoreDispute}
      onRecheck={(target) => void recheck(target)}
      rechecking={Boolean(recheckIds[question.id])}
      recheckConclusion={recheckResults[question.id]}
      deepseekConfig={activeAccount.aiConfig.deepseek}
      subjectId={subject}
      direction={effDirection}
    />
  )

  return (
    <div
      className={showFocus ? 'min-h-screen space-y-4 p-4 md:p-6' : 'space-y-6'}
      style={showFocus ? { backgroundColor: paperBackground } : undefined}
    >
      {/* 专注答题顶栏 */}
      {showFocus && (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-white/95 px-3 py-2 backdrop-blur">
          <span className="text-sm font-medium text-text">
            第 {currentIndex + 1} / {questions.length} 题
          </span>
          <div className="h-2 min-w-[80px] flex-1 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
            />
          </div>
          <button
            type="button"
            className="btn-secondary px-2.5 py-1 text-xs"
            onClick={() => setPaperMode((prev) => (prev === 'white' ? 'paper' : 'white'))}
          >
            {paperMode === 'white' ? '暖米白护眼纸底' : '纯白纸底'}
          </button>
          <button
            type="button"
            className="btn-ghost px-2.5 py-1 text-xs"
            onClick={() => setQuizFocusMode(false)}
          >
            <Minimize2 size={14} /> 退出专注（Esc）
          </button>
        </div>
      )}

      {/* 公共免费额度透明提示 */}
      {!showFocus && (
        <QuotaExhaustedBanner provider="deepseek" config={activeAccount.aiConfig.deepseek} />
      )}
      {!showFocus && draft?.source === 'reuse' && (
        <div className="flex flex-wrap items-center gap-2">
          <FreeReviewBadge label="复用历史题 · 不消耗 AI 额度" />
          <span className="text-xs text-text-muted">
            本次为间隔复习的历史题重做，完成后掌握度照常联动。
          </span>
        </div>
      )}

      {/* 顶部：学科与子方向 */}
      {!showFocus && (
        <section className="card">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1 text-xs text-accent">
                <Target size={13} /> 考考我
              </p>
              <h2 className="mt-1 text-xl font-semibold text-text md:text-2xl">
                专练我的薄弱点 · 手写逐行批改
              </h2>
              <p className="mt-1 text-sm text-text-muted">
                按薄弱点或章节出题，选择题即时核对，主观推导可在平板上手写后逐行批改。
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {CURRICULUM_LIST.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectSubject(item.id)}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors ${
                    subject === item.id
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-white text-text-muted hover:bg-surface-2'
                  }`}
                >
                  {subject === item.id && <Check size={12} />}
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
                  onClick={() => selectDirection(item)}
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
        </section>
      )}

      {/* 出题配置：有题目时自动折叠为一行信息条 */}
      {!showFocus && (questions.length === 0 || configOpen) ? (
        <section className="card space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-text">
            <Wand2 size={15} className="text-accent" /> 出题配置
            <span className="chip bg-surface-2 text-text-muted">目标知识点 {targetNodes.length} 个</span>
          </div>

          <div>
            <div className="label">出题模式</div>
            <div className="flex flex-wrap gap-2">
              {(['weak_points', 'chapter'] as QuizMode[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setMode(item)
                    setError(null)
                  }}
                  className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs transition-colors ${
                    mode === item
                      ? 'border-accent bg-accent-soft text-accent ring-2 ring-accent-ring'
                      : 'border-border bg-white text-text-muted hover:bg-surface-2'
                  }`}
                >
                  {mode === item && <Check size={12} />}
                  {QUIZ_MODE_LABELS[item]}
                </button>
              ))}
            </div>
            {mode === 'weak_points' && (
              <p className="mt-1.5 text-xs text-text-muted">
                {weakNodes.length > 0
                  ? `当前识别到 ${weakNodes.length} 个需要加强的知识点，将优先出题。`
                  : '暂未识别到需要加强的知识点，将基于已学知识点出题。'}
              </p>
            )}
          </div>

          {mode === 'chapter' && (
            <div>
              <label className="label" htmlFor="quiz-chapter">
                指定章节
              </label>
              <select
                id="quiz-chapter"
                className="input"
                value={activeChapterId}
                onChange={(event) => setChapterId(event.target.value)}
              >
                {chapters.map((chapter) => (
                  <option key={chapter.id} value={chapter.id}>
                    第 {chapter.order} 章 {chapter.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <div className="label">难度档位</div>
            <div className="flex flex-wrap gap-2">
              {DIFFICULTY_SEQUENCE.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setDifficulty(item)}
                  className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs transition-colors ${
                    difficulty === item
                      ? 'border-accent bg-accent-soft text-accent ring-2 ring-accent-ring'
                      : 'border-border bg-white text-text-muted hover:bg-surface-2'
                  }`}
                >
                  {difficulty === item && <Check size={12} />}
                  {QUIZ_DIFFICULTY_LABELS[item]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="label">题型组合</div>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {(['mixed', 'subjective', 'choice'] as QuizTypePreset[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setTypePreset(item)}
                  className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-left text-xs transition-colors ${
                    typePreset === item
                      ? 'border-accent bg-accent-soft text-accent ring-2 ring-accent-ring'
                      : 'border-border bg-white text-text-muted hover:bg-surface-2'
                  }`}
                >
                  {typePreset === item && <Check size={12} />}
                  {QUIZ_TYPE_PRESET_LABELS[item]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-primary"
              disabled={generating}
              onClick={requestGenerate}
            >
              {generating ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />}
              {generating ? '正在生成题目…' : questions.length > 0 ? '重新出题' : '开始出题'}
            </button>
            <QuotaCostHint provider="deepseek" config={activeAccount.aiConfig.deepseek} />
            {questions.length > 0 && (
              <button type="button" className="btn-ghost text-xs" onClick={() => setConfigOpen(false)}>
                收起配置
              </button>
            )}
            {draft?.source && (
              <span
                className={`chip ${
                  draft.source === 'demo'
                    ? 'bg-warning-soft text-warning'
                    : draft.source === 'reuse'
                      ? 'bg-info-soft text-info'
                      : 'bg-success-soft text-success'
                }`}
              >
                <Sparkles size={12} />
                {draft.source === 'deepseek'
                  ? 'AI 实时出题'
                  : draft.source === 'public'
                    ? '公共免费真 AI 出题'
                    : draft.source === 'reuse'
                      ? '复用历史题（0 额度）'
                      : '演示题库模式'}
              </span>
            )}
            {draft?.source === 'demo' && (
              <span className="text-xs text-text-subtle">
                配置个人 AI 服务可解锁实时自适应出题
              </span>
            )}
          </div>
        </section>
      ) : null}

      {!showFocus && questions.length > 0 && !configOpen && (
        <section className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface px-4 py-2.5 text-xs text-text-muted">
          <span className="font-medium text-text">
            {SUBJECT_LABELS[subject]}
            {effDirection ? ` · ${ENGLISH_DIRECTION_LABELS[effDirection]}` : ''}
          </span>
          <span>{QUIZ_MODE_LABELS[mode]}</span>
          <span>{QUIZ_DIFFICULTY_LABELS[difficulty]}</span>
          <span>
            已完成 {gradedCount} / {questions.length} 题
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className="btn-secondary px-2.5 py-1 text-xs" onClick={() => setConfigOpen(true)}>
              调整配置
            </button>
            <button
              type="button"
              className="btn-secondary px-2.5 py-1 text-xs"
              disabled={generating || allDone}
              onClick={requestGenerate}
            >
              <RefreshCw size={12} /> 重新出题
            </button>
            <button
              type="button"
              className="btn-secondary px-2.5 py-1 text-xs"
              onClick={() => setQuizFocusMode(true)}
            >
              <Maximize2 size={12} /> 进入专注答题
            </button>
          </div>
        </section>
      )}

      {/* 进行中 / 中断 / 失败的生成任务 */}
      {pendingJob?.status === 'running' && (
        <div className="flex items-start gap-2 rounded-md border border-info/30 bg-info-soft px-4 py-3 text-sm text-info">
          <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin" />
          <div>
            <div className="font-medium">正在为你生成题目，可以先去其他页面</div>
            <div className="mt-0.5 text-xs opacity-90">
              生成过程在后台继续运行，完成后回到本页即可看到完整题组，不会重复消耗额度。
            </div>
          </div>
        </div>
      )}
      {pendingJob?.status === 'interrupted' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          <div>
            <div className="font-medium">上次生成题目因退出程序未完成</div>
            <div className="mt-0.5 text-xs opacity-90">
              {pendingJob.paramsSummary} · 可一键重新发起。
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-secondary px-2.5 py-1 text-xs"
              onClick={() => void runGenerate()}
            >
              重新生成
            </button>
            <button
              type="button"
              className="btn-ghost px-2.5 py-1 text-xs"
              onClick={() => dismissPendingJob('quiz', subject, effDirection)}
            >
              忽略
            </button>
          </div>
        </div>
      )}
      {pendingJob?.status === 'failed' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
          <div>
            <div className="font-medium">本次出题未成功</div>
            <div className="mt-0.5 text-xs opacity-90">
              {pendingJob.errorMessage ?? '请稍后重试。'}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-secondary px-2.5 py-1 text-xs"
              onClick={() => void runGenerate()}
            >
              重试
            </button>
            <button
              type="button"
              className="btn-ghost px-2.5 py-1 text-xs"
              onClick={() => dismissPendingJob('quiz', subject, effDirection)}
            >
              关闭
            </button>
          </div>
        </div>
      )}

      {displayNotice && (
        <div
          role="status"
          className="rounded-md border border-success/30 bg-success-soft px-4 py-3 text-sm text-success"
        >
          {displayNotice}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 题目列表 */}
      {visibleQuestions.map((question) => renderQuestion(question, questions.indexOf(question)))}

      {questions.length === 0 && !generating && (
        <section className="card">
          <p className="rounded-md bg-surface-2 px-4 py-8 text-center text-sm text-text-muted">
            选择学科与出题配置后，点击“开始出题”即可生成自适应练习。
          </p>
        </section>
      )}

      {/* 本轮总结 */}
      {allDone && !showFocus && (
        <section className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-text">本轮练习总结</h3>
              <p className="mt-0.5 text-xs text-text-muted">
                共 {questions.length} 题，已全部完成批改，并已归档到“历史练习”可随时回看。
              </p>
            </div>
            <span className="chip bg-accent-soft text-accent">
              正确率 {Math.round((correctCount / Math.max(1, questions.length)) * 100)}%
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-border bg-surface-2/50 p-3">
              <div className="text-xs text-text-muted">答对题数</div>
              <div className="mt-1 text-lg font-semibold text-text">
                {correctCount} / {questions.length}
              </div>
            </div>
            <div className="rounded-md border border-border bg-surface-2/50 p-3">
              <div className="text-xs text-text-muted">下一步建议</div>
              <div className="mt-1 text-sm text-text">
                回首页查看“我的学习情况”，优先巩固需要加强的知识点。
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary"
              disabled={generating}
              onClick={requestGenerate}
            >
              <RefreshCw size={15} /> 再来一组（巩固薄弱点）
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={generating || difficulty === 'challenge'}
              onClick={() => {
                const nextIndex = Math.min(
                  DIFFICULTY_SEQUENCE.indexOf(difficulty) + 1,
                  DIFFICULTY_SEQUENCE.length - 1,
                )
                setDifficulty(DIFFICULTY_SEQUENCE[nextIndex])
                setConfirmAction(null)
                void (async () => {
                  const nextTargets = buildTargetsFor(mode, activeChapterId)
                  await startAdaptiveQuiz({
                    params: {
                      gradeLabel: GRADE_LABELS[displayGrade],
                      subjectId: subject,
                      subjectLabel: SUBJECT_LABELS[subject],
                      direction: effDirection,
                      directionLabel: effDirection
                        ? ENGLISH_DIRECTION_LABELS[effDirection]
                        : undefined,
                      mode,
                      difficulty: DIFFICULTY_SEQUENCE[nextIndex],
                      typePreset,
                      targets: nextTargets,
                    },
                    chapterId: mode === 'chapter' ? activeChapterId : '',
                  })
                })()
              }}
            >
              <TrendingUp size={15} /> 提升难度挑战
            </button>
            <button type="button" className="btn-ghost" onClick={requestDiscard}>
              <Trash2 size={15} /> 结束本次练习
            </button>
            {draft?.source === 'demo' && !deepseekReady && (
              <span className="self-center text-xs text-text-subtle">
                配置个人 AI 服务后可获得更贴合你的实时题目
              </span>
            )}
          </div>
        </section>
      )}

      {/* 专注模式底部固定操作栏 */}
      {showFocus && (
        <div
          className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-border px-4 py-3"
          style={{ backgroundColor: paperBackground }}
        >
          <button
            type="button"
            className="btn-secondary"
            disabled={currentIndex === 0}
            onClick={() => goToIndex(currentIndex - 1)}
          >
            <ArrowLeft size={15} /> 上一题
          </button>
          <span className="text-xs text-text-muted">
            {QUIZ_MODE_LABELS[mode]} · {QUIZ_DIFFICULTY_LABELS[difficulty]}
          </span>
          {!states[questions[currentIndex]?.id ?? '']?.graded &&
          !states[questions[currentIndex]?.id ?? '']?.grade ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                const question = questions[currentIndex]
                if (!question) return
                if (question.type === 'choice') {
                  checkChoice(question)
                } else {
                  void gradeSubjective(question)
                }
              }}
            >
              <Check size={15} /> 提交 / 查看解析
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              disabled={currentIndex >= questions.length - 1}
              onClick={() => goToIndex(currentIndex + 1)}
            >
              下一题 <ArrowRight size={15} />
            </button>
          )}
        </div>
      )}

      {/* 历史练习回看 */}
      {!showFocus && (
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-2 font-semibold text-text">
              <Clock size={16} className="text-accent" /> 历史练习（离线免费回看）
            </h3>
            <div className="flex items-center gap-2">
              <FreeReviewBadge />
              <span className="text-xs text-text-subtle">共 {historyList.length} 组</span>
              <button
                type="button"
                className="btn-ghost text-xs"
                onClick={() => {
                  setHistoryOpen((prev) => !prev)
                  setHistoryView(null)
                }}
              >
                {historyOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                {historyOpen ? '收起' : '展开'}
              </button>
            </div>
          </div>

          {historyOpen && (
            <div className="mt-3">
              {historyView ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-medium text-text">{historyView.title}</div>
                    <button
                      type="button"
                      className="btn-secondary px-2.5 py-1 text-xs"
                      onClick={() => setHistoryView(null)}
                    >
                      返回列表
                    </button>
                  </div>
                  <p className="text-xs text-text-muted">
                    {new Date(historyView.completedAt).toLocaleString('zh-CN')} · 答对{' '}
                    {historyView.correctCount} / {historyView.totalCount} 题
                  </p>
                  <div className="space-y-3">
                    {historyView.questions.map((question, index) => {
                      const answer = historyView.userAnswers[question.id]
                      if (!answer) return null
                      const attemptRef = findAttemptForQuestion(
                        question.id,
                        question.knowledgeId,
                        answer.correct,
                      )
                      return (
                        <div key={question.id} className="rounded-md border border-border p-3">
                          <div className="text-sm leading-relaxed text-text">
                            <span className="mr-1 font-medium">{index + 1}.</span>
                            <MathText text={question.stem} />
                          </div>
                          <div className="mt-2 text-xs">
                            <span className={answer.correct ? 'text-success' : 'text-danger'}>
                              {answer.correct ? '回答正确' : '回答错误'}
                            </span>
                            {question.type === 'choice' && answer.selected !== undefined && (
                              <span className="ml-2 text-text-muted">
                                你的选择：{optionLabel(answer.selected)} · 正确答案：
                                {optionLabel(Number(question.referenceAnswer))}
                              </span>
                            )}
                            {question.type === 'subjective' && answer.text && (
                              <div className="mt-1 text-text-muted">你的作答：{answer.text}</div>
                            )}
                          </div>
                          <div className="mt-2 rounded bg-surface-2 px-2 py-1.5 text-xs leading-relaxed text-text-muted">
                            <span className="font-medium text-text">解析：</span>
                            <MathText text={question.explanation} />
                          </div>
                          {attemptRef && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                              <span className="text-text-subtle">纠错：</span>
                              {attemptRef.disputed ? (
                                <>
                                  <span className="chip bg-warning-soft text-warning">
                                    已标记争议 · 暂不计入掌握度
                                  </span>
                                  <button
                                    type="button"
                                    className="rounded-md border border-border bg-white px-2 py-1 text-text-muted hover:bg-surface-2"
                                    onClick={() => {
                                      markAttemptDisputed(
                                        attemptRef.attemptId,
                                        'question_error',
                                        true,
                                      )
                                      setNotice('已撤销争议标记，该次作答已恢复计入掌握度。')
                                    }}
                                  >
                                    撤销标记
                                  </button>
                                </>
                              ) : (
                                (['question_error', 'answer_error', 'out_of_scope'] as DisputeReason[]).map(
                                  (reason) => (
                                    <button
                                      key={reason}
                                      type="button"
                                      className="rounded-md border border-border bg-white px-2 py-1 text-text-muted hover:bg-surface-2"
                                      onClick={() => {
                                        markAttemptDisputed(attemptRef.attemptId, reason)
                                        setNotice(
                                          `已标记为争议题（${DISPUTE_REASON_LABELS[reason]}），该次作答已从掌握度统计中排除。`,
                                        )
                                      }}
                                    >
                                      {DISPUTE_REASON_LABELS[reason]}
                                    </button>
                                  ),
                                )
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : historyList.length === 0 ? (
                <p className="rounded-md bg-surface-2 px-4 py-6 text-center text-sm text-text-muted">
                  还没有历史练习记录，完成一组题目后会自动归档到这里，随时免费回看。
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {historyList.map((record) => (
                    <li key={record.id} className="flex items-center gap-3 py-2.5">
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => setHistoryView(record)}
                      >
                        <div className="truncate text-sm font-medium text-text">{record.title}</div>
                        <div className="mt-0.5 text-xs text-text-muted">
                          {new Date(record.completedAt).toLocaleString('zh-CN')} · 答对{' '}
                          {record.correctCount} / {record.totalCount} 题 ·{' '}
                          {QUIZ_DIFFICULTY_LABELS[record.difficulty]}
                        </div>
                      </button>
                      <button
                        type="button"
                        className="btn-ghost p-1.5 text-danger"
                        aria-label="删除该历史练习"
                        onClick={() => deleteQuizHistory(record.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      {/* 放弃 / 重新出题二次确认 */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-md">
            <div className="flex items-start gap-2">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-warning" />
              <div>
                <h3 className="text-base font-semibold text-text">
                  {confirmAction === 'generate' ? '重新出题会清空当前未完成题目' : '确认放弃本次练习？'}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-text-muted">
                  当前还有 {unansweredCount} 道题未完成
                  {confirmAction === 'generate'
                    ? '，重新出题会清空本次草稿与手写图，并可能消耗一次 AI 出题额度。'
                    : '，放弃后本次草稿与手写图会被清理（已收入错题本的内容会保留）。'}
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmAction(null)}
              >
                继续答题
              </button>
              <button type="button" className="btn-primary" onClick={() => void confirmAndAct()}>
                {confirmAction === 'generate' ? '确认重新出题' : '确认放弃'}
              </button>
            </div>
          </div>
        </div>
      )}

      {followUpLoading && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/20">
          <div className="flex items-center gap-2 rounded-lg bg-white px-4 py-3 text-sm text-text shadow-md">
            <Loader2 size={16} className="animate-spin" /> 正在生成针对该错因的变式题…
          </div>
        </div>
      )}

      {tutor && (
        <AiTutorDrawer
          key={`${tutor.question.id}:${tutor.postSubmit ? 'post' : 'pre'}:${tutorSession}`}
          open
          onClose={closeTutor}
          question={tutor.question}
          gradeLabel={GRADE_LABELS[displayGrade]}
          subjectLabel={SUBJECT_LABELS[subject]}
          subjectId={subject}
          direction={effDirection}
          directionLabel={effDirection ? ENGLISH_DIRECTION_LABELS[effDirection] : undefined}
          learnerTags={learnerTags}
          deepseekConfig={activeAccount.aiConfig.deepseek}
          forceDemo={aiSource.textMode === 'demo'}
          postSubmit={tutor.postSubmit}
          onHintUsed={() => patchSubjective(tutor.question.id, { hintUsed: true })}
        />
      )}
    </div>
  )
}
