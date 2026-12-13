import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Keyboard,
  Loader2,
  PenLine,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
  Wand2,
  X,
} from 'lucide-react'
import { MathText } from '@/components/Math'
import {
  HandwritingPad,
  type HandwritingPadHandle,
} from '@/components/HandwritingPad'
import { CURRICULUM_LIST, getAllKnowledge, getChapters } from '@/data/curriculum'
import { genId } from '@/data/defaults'
import { isVisionForcedDemo, useAiRunSource } from '@/lib/publicQuota'
import { getSampleHandwritingLines } from '@/data/module5Demo'
import type { QuizTarget } from '@/data/module5Demo'
import {
  generateAdaptiveQuiz,
  gradeHandwritingAnswer,
  gradeTextSubjectiveAnswer,
} from '@/services/aiClient'
import { useApp } from '@/store/appContext'
import {
  ENGLISH_DIRECTION_LABELS,
  GRADE_LABELS,
  HANDWRITING_STEP_LABELS,
  QUIZ_DIFFICULTY_LABELS,
  QUIZ_MODE_LABELS,
  QUIZ_TYPE_PRESET_LABELS,
  SUBJECT_LABELS,
} from '@/types/study'
import type {
  EnglishDirection,
  HandwritingGradeResult,
  KnowledgeNode,
  MistakeRecord,
  QuizDifficulty,
  QuizMode,
  QuizQuestion,
  QuizTypePreset,
  SubjectId,
} from '@/types/study'

interface ChoiceState {
  selected?: number
  graded: boolean
  correct: boolean
  delta: number
  saved: boolean
}

interface SubjectiveState {
  answerMode: 'handwriting' | 'keyboard'
  text: string
  grade: HandwritingGradeResult | null
  grading: boolean
  delta: number
  saved: boolean
  imageDataUrl?: string
}

const DIFFICULTY_SEQUENCE: QuizDifficulty[] = ['basic', 'intermediate', 'challenge']

const DEFAULT_SUBJECTIVE: SubjectiveState = {
  answerMode: 'handwriting',
  text: '',
  grade: null,
  grading: false,
  delta: 0,
  saved: false,
}

function optionLabel(index: number): string {
  return String.fromCharCode(65 + index)
}

function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta} 分`
  if (delta < 0) return `${delta} 分`
  return '±0 分'
}

export function QuizMe() {
  const {
    activeAccount,
    getKnowledgeNodes,
    getLatestDiagnostic,
    applyQuizOutcome,
    addMistakeRecord,
  } = useApp()

  const [subject, setSubject] = useState<SubjectId>('advanced_math')
  const [direction, setDirection] = useState<EnglishDirection>('cet4')

  const [mode, setMode] = useState<QuizMode>('weak_points')
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('intermediate')
  const [typePreset, setTypePreset] = useState<QuizTypePreset>('mixed')
  const [chapterId, setChapterId] = useState('')
  const [configOpen, setConfigOpen] = useState(true)

  const [generating, setGenerating] = useState(false)
  const [quizSource, setQuizSource] = useState<'deepseek' | 'public' | 'demo' | null>(null)
  const [questions, setQuestions] = useState<QuizQuestion[]>([])
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [choices, setChoices] = useState<Record<string, ChoiceState>>({})
  const [subjectives, setSubjectives] = useState<Record<string, SubjectiveState>>({})
  const padRefs = useRef<Record<string, HandwritingPadHandle | null>>({})

  const effDirection = subject === 'english' ? direction : undefined
  const chapters = useMemo(() => getChapters(subject, effDirection), [subject, effDirection])
  const knowledgeNodes = getKnowledgeNodes(subject, effDirection)

  const displayGrade =
    getLatestDiagnostic(subject, effDirection)?.survey.grade ?? activeAccount.grade

  const aiSource = useAiRunSource(activeAccount.aiConfig)
  const deepseekReady = aiSource.textMode !== 'demo'

  const activeChapterId = chapterId || chapters[0]?.id || ''

  const weakNodes = useMemo(() => {
    const learned = knowledgeNodes.filter((node) => node.isLearned)
    return learned
      .filter((node) => node.isWeak || node.masteryScore < 60)
      .slice()
      .sort((a, b) => a.masteryScore - b.masteryScore)
  }, [knowledgeNodes])

  /** 本次出题的目标知识点：薄弱点模式优先薄弱 / 低分已学节点 */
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

  const targets = useMemo<QuizTarget[]>(
    () =>
      targetNodes.map((node) => ({
        id: node.id,
        name: node.name,
        chapterId: node.chapterId,
        chapterTitle: chapters.find((chapter) => chapter.id === node.chapterId)?.title ?? '',
      })),
    [targetNodes, chapters],
  )

  const sampleLines = useMemo(
    () => getSampleHandwritingLines(subject, effDirection),
    [subject, effDirection],
  )

  function resetQuizState() {
    setQuestions([])
    setChoices({})
    setSubjectives({})
    setQuizSource(null)
    setError(null)
    setNotice(null)
    padRefs.current = {}
  }

  function selectSubject(id: SubjectId) {
    if (id === subject) return
    setSubject(id)
    setChapterId('')
    resetQuizState()
  }

  function selectDirection(value: EnglishDirection) {
    if (value === direction) return
    setDirection(value)
    setChapterId('')
    resetQuizState()
  }

  async function handleGenerate(
    nextDifficulty: QuizDifficulty = difficulty,
    nextPreset: QuizTypePreset = typePreset,
    nextMode: QuizMode = mode,
    nextChapterId: string = activeChapterId,
  ) {
    const nextChapterNodes =
      nextMode === 'chapter'
        ? chapters.find((item) => item.id === nextChapterId)?.knowledge ?? []
        : []
    const nextTargets: QuizTarget[] =
      nextMode === 'chapter'
        ? nextChapterNodes.map((node) => ({
            id: node.id,
            name: node.name,
            chapterId: node.chapterId,
            chapterTitle:
              chapters.find((chapter) => chapter.id === node.chapterId)?.title ?? '',
          }))
        : targets

    if (nextTargets.length === 0) {
      setError('当前范围内没有可用知识点，请先完成摸底诊断，或切换为按指定章节出题。')
      return
    }

    setGenerating(true)
    setError(null)
    setNotice(null)
    try {
      const result = await generateAdaptiveQuiz(
        {
          gradeLabel: GRADE_LABELS[displayGrade],
          subjectId: subject,
          subjectLabel: SUBJECT_LABELS[subject],
          direction: effDirection,
          directionLabel: effDirection ? ENGLISH_DIRECTION_LABELS[effDirection] : undefined,
          mode: nextMode,
          difficulty: nextDifficulty,
          typePreset: nextPreset,
          targets: nextTargets,
        },
        activeAccount.aiConfig.deepseek,
      )
      if (result.questions.length === 0) {
        setError('本组题目生成失败，请稍后重试或换一个章节。')
        return
      }
      setQuestions(result.questions)
      setQuizSource(result.source)
      setChoices({})
      setSubjectives({})
      padRefs.current = {}
      setDifficulty(nextDifficulty)
      setTypePreset(nextPreset)
      setMode(nextMode)
      if (nextMode === 'chapter') setChapterId(nextChapterId)
      setAttempt((prev) => prev + 1)
      setConfigOpen(false)
      const targetIdSet = new Set(nextTargets.map((item) => item.id))
      const offTargetCount = result.questions.filter(
        (question) => !targetIdSet.has(question.knowledgeId),
      ).length
      const baseNotice =
        nextMode === 'weak_points' && weakNodes.length === 0
          ? '暂无薄弱点记录，已基于基础已学知识点为你出题；完成本轮后掌握度会立即联动。'
          : '本组题目已生成，选择题即时核对，主观题导出手写图后逐行批改。'
      setNotice(
        result.source === 'demo' && result.fallbackReason
          ? `实时出题未成功（${result.fallbackReason}），已回退演示题库；请到“设置与模型配置”测试连通性或填入个人 API Key 后重试。`
          : result.source === 'demo' && offTargetCount > 0
            ? `${baseNotice} 演示题库覆盖有限，其中 ${offTargetCount} 道来自同学科相邻章节。`
            : result.source === 'public'
              ? `${baseNotice} 本次出题消耗 1 次公共免费体验额度。`
              : baseNotice,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : '出题失败，请稍后重试。')
    } finally {
      setGenerating(false)
    }
  }

  function patchChoice(id: string, patch: Partial<ChoiceState>) {
    setChoices((prev) => {
      const current = prev[id] ?? { graded: false, correct: false, delta: 0, saved: false }
      return { ...prev, [id]: { ...current, ...patch } }
    })
  }

  function patchSubjective(id: string, patch: Partial<SubjectiveState>) {
    setSubjectives((prev) => {
      const current = prev[id] ?? DEFAULT_SUBJECTIVE
      return { ...prev, [id]: { ...current, ...patch } }
    })
  }

  function selectOption(question: QuizQuestion, index: number) {
    const current = choices[question.id]
    if (current?.graded) return
    patchChoice(question.id, { selected: index })
  }

  function checkChoice(question: QuizQuestion) {
    const current = choices[question.id]
    if (!current || current.selected === undefined || current.graded) {
      if (current?.selected === undefined) setError('请先选择一个选项。')
      return
    }
    const correct = String(current.selected) === question.referenceAnswer
    const delta = applyQuizOutcome(subject, effDirection, question.knowledgeId, correct)
    patchChoice(question.id, { graded: true, correct, delta })
    setError(null)
  }

  async function gradeSubjective(question: QuizQuestion) {
    const current = subjectives[question.id] ?? DEFAULT_SUBJECTIVE
    if (current.grading || current.grade) return
    setError(null)

    if (current.answerMode === 'handwriting') {
      const pad = padRefs.current[question.id]
      if (!pad || !pad.hasInk()) {
        setError('请先在画板书写，或点击“填入示例手写推导”快速体验逐行批改。')
        return
      }
    } else if (!current.text.trim()) {
      setError('请先输入你的作答内容。')
      return
    }

    patchSubjective(question.id, { grading: true })
    try {
      let grade: HandwritingGradeResult
      let imageDataUrl: string | undefined
      if (current.answerMode === 'handwriting') {
        const pad = padRefs.current[question.id]
        imageDataUrl = pad?.exportPngDataUrl() ?? ''
        if (!imageDataUrl) {
          setError('画板导出失败，请重新书写后再试。')
          patchSubjective(question.id, { grading: false })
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
            answer: current.text,
            gradeLabel: GRADE_LABELS[displayGrade],
            subjectLabel: SUBJECT_LABELS[subject],
            subjectId: subject,
            direction: effDirection,
          },
          activeAccount.aiConfig.deepseek,
        )
      }
      const delta = applyQuizOutcome(subject, effDirection, question.knowledgeId, grade.isCorrect)
      patchSubjective(question.id, { grade, grading: false, delta, imageDataUrl })
    } catch (err) {
      patchSubjective(question.id, { grading: false })
      setError(err instanceof Error ? err.message : '批改失败，请稍后重试。')
    }
  }

  async function saveChoiceMistake(question: QuizQuestion) {
    const current = choices[question.id]
    if (!current?.graded || current.correct || current.saved) return
    const chosen = current.selected === undefined ? '未作答' : optionLabel(current.selected)
    const answer = optionLabel(Number(question.referenceAnswer))
    const record: MistakeRecord = {
      id: genId('mistake'),
      accountId: activeAccount.id,
      subjectId: subject,
      direction: effDirection,
      recognizedLatex: question.stem,
      errorDiagnosis: `选择题作答错误：你选择了 ${chosen}，正确答案为 ${answer}。\n${question.explanation}`,
      standardSolution: question.explanation,
      knowledgeIds: [question.knowledgeId],
      isDemo: true,
      reviewStatus: 'pending',
      createdAt: new Date().toISOString(),
    }
    await addMistakeRecord(record, undefined, { skipPenalty: true })
    patchChoice(question.id, { saved: true })
    setNotice('已收入错题本，可前往“错题与课堂”查看并复盘。')
  }

  async function saveSubjectiveMistake(question: QuizQuestion) {
    const current = subjectives[question.id]
    if (!current?.grade || current.saved) return
    const record: MistakeRecord = {
      id: genId('mistake'),
      accountId: activeAccount.id,
      subjectId: subject,
      direction: effDirection,
      recognizedLatex: question.stem,
      errorDiagnosis: current.grade.errorSummary,
      standardSolution: current.grade.standardSolution,
      knowledgeIds: [question.knowledgeId],
      isDemo: current.grade.isDemo,
      reviewStatus: 'pending',
      createdAt: new Date().toISOString(),
    }
    await addMistakeRecord(record, current.imageDataUrl, { skipPenalty: true })
    patchSubjective(question.id, { saved: true })
    setNotice('已把本次手写稿与逐行批改收入错题本，可在“错题与课堂”查看原图。')
  }

  const gradedCount = questions.filter((question) =>
    question.type === 'choice' ? choices[question.id]?.graded : Boolean(subjectives[question.id]?.grade),
  ).length
  const allDone = questions.length > 0 && gradedCount === questions.length
  const correctCount = questions.filter((question) =>
    question.type === 'choice'
      ? choices[question.id]?.correct
      : subjectives[question.id]?.grade?.isCorrect,
  ).length
  const averageScore = allDone
    ? Math.round(
        questions.reduce((sum, question) => {
          if (question.type === 'choice') {
            return sum + (choices[question.id]?.correct ? 100 : 0)
          }
          return sum + (subjectives[question.id]?.grade?.score ?? 0)
        }, 0) / questions.length,
      )
    : 0
  const netDelta = questions.reduce((sum, question) => {
    const delta =
      question.type === 'choice' ? choices[question.id]?.delta : subjectives[question.id]?.delta
    return sum + (delta ?? 0)
  }, 0)

  return (
    <div className="space-y-6">
      {/* 顶部：学科与子方向 */}
      <section className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1 text-xs text-accent">
              <Target size={13} /> 出题考考我
            </p>
            <h2 className="mt-1 text-lg font-semibold text-text">
              自适应出题 · 触屏笔手写逐行批改
            </h2>
            <p className="mt-1 text-xs text-text-muted">
              按薄弱点或指定章节出题，选择题即时核对，主观推导题可在平板上手写后导出图片逐行批改。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {CURRICULUM_LIST.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => selectSubject(item.id)}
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

      {/* 出题配置 */}
      <section className="card space-y-4">
        <button
          type="button"
          onClick={() => setConfigOpen((prev) => !prev)}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-text">
            <Wand2 size={15} className="text-accent" /> 出题配置
            <span className="chip bg-surface-2 text-text-subtle">
              目标知识点 {targets.length} 个
            </span>
          </span>
          {configOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {configOpen && (
          <div className="space-y-4">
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
                    className={`rounded-md border px-3 py-1.5 text-xs transition-colors ${
                      mode === item
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-white text-text-muted hover:bg-surface-2'
                    }`}
                  >
                    {QUIZ_MODE_LABELS[item]}
                  </button>
                ))}
              </div>
              {mode === 'weak_points' && (
                <p className="mt-1.5 text-xs text-text-subtle">
                  {weakNodes.length > 0
                    ? `当前识别到 ${weakNodes.length} 个薄弱 / 低分已学知识点，将优先出题。`
                    : '暂未识别到薄弱点，将基于已学或基础知识点出题。'}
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
                    className={`rounded-md border px-3 py-1.5 text-xs transition-colors ${
                      difficulty === item
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-white text-text-muted hover:bg-surface-2'
                    }`}
                  >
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
                    className={`rounded-md border px-3 py-1.5 text-left text-xs transition-colors ${
                      typePreset === item
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-white text-text-muted hover:bg-surface-2'
                    }`}
                  >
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
                onClick={() => void handleGenerate()}
              >
                {generating ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />}
                {generating ? '正在生成题目…' : questions.length > 0 ? '重新出题' : '开始出题'}
              </button>
              {quizSource && (
                <span
                  className={`chip ${
                    quizSource === 'demo'
                      ? 'bg-warning-soft text-warning'
                      : 'bg-success-soft text-success'
                  }`}
                >
                  <Sparkles size={12} />
                  {quizSource === 'deepseek'
                    ? 'DeepSeek 实时出题'
                    : quizSource === 'public'
                      ? '公共免费真 AI 出题'
                      : '演示题库模式'}
                </span>
              )}
              {quizSource === 'demo' && (
                <span className="text-xs text-text-subtle">
                  配置 DeepSeek API Key 可解锁实时自适应出题
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {notice && (
        <div
          role="status"
          className="rounded-md border border-success/30 bg-success-soft px-4 py-3 text-sm text-success"
        >
          {notice}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 题目列表 */}
      {questions.map((question, index) => {
        const choiceState = choices[question.id]
        const subjectiveState = subjectives[question.id] ?? DEFAULT_SUBJECTIVE
        const grade = subjectiveState.grade
        return (
          <section key={`${question.id}-${attempt}`} className="card space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip bg-accent-soft text-accent">第 {index + 1} 题</span>
              <span className="chip bg-surface-2 text-text-subtle">
                {QUIZ_DIFFICULTY_LABELS[question.difficulty]}
              </span>
              <span className="chip bg-surface-2 text-text-subtle">
                {question.type === 'choice' ? '单项选择' : '主观推导'}
              </span>
              <span className="text-xs text-text-subtle">
                {question.chapterTitle} · {question.knowledgeName}
              </span>
            </div>

            <div className="text-sm leading-relaxed text-text">
              <MathText text={question.stem} />
            </div>

            {question.type === 'choice' ? (
              <>
                <div className="space-y-2">
                  {(question.options ?? []).map((option, optionIndex) => {
                    const isChosen = choiceState?.selected === optionIndex
                    const isCorrectOption = optionIndex === Number(question.referenceAnswer)
                    let style = 'border-border bg-white text-text hover:bg-surface-2'
                    if (!choiceState?.graded && isChosen) {
                      style = 'border-accent bg-accent-soft text-accent'
                    }
                    if (choiceState?.graded && isCorrectOption) {
                      style = 'border-success bg-success-soft text-success'
                    }
                    if (choiceState?.graded && isChosen && !isCorrectOption) {
                      style = 'border-danger bg-danger-soft text-danger'
                    }
                    return (
                      <button
                        key={optionIndex}
                        type="button"
                        disabled={choiceState?.graded}
                        onClick={() => selectOption(question, optionIndex)}
                        className={`flex w-full items-start gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors disabled:cursor-default ${style}`}
                      >
                        <span className="mt-0.5 shrink-0 font-semibold">
                          {optionLabel(optionIndex)}
                        </span>
                        <span className="min-w-0">
                          <MathText text={option} />
                        </span>
                      </button>
                    )
                  })}
                </div>

                {!choiceState?.graded ? (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => checkChoice(question)}
                  >
                    <Check size={15} /> 核对答案
                  </button>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`chip ${
                          choiceState.correct
                            ? 'bg-success-soft text-success'
                            : 'bg-danger-soft text-danger'
                        }`}
                      >
                        {choiceState.correct ? '回答正确' : '回答错误'}
                      </span>
                      <span
                        className={`chip ${
                          choiceState.delta >= 0
                            ? 'bg-success-soft text-success'
                            : 'bg-danger-soft text-danger'
                        }`}
                      >
                        <TrendingUp size={12} /> 掌握度 {formatDelta(choiceState.delta)}
                      </span>
                      {!choiceState.correct && (
                        <button
                          type="button"
                          className="btn-secondary px-2.5 py-1 text-xs"
                          disabled={choiceState.saved}
                          onClick={() => void saveChoiceMistake(question)}
                        >
                          <BookmarkPlus size={13} />
                          {choiceState.saved ? '已收入错题本' : '收入错题本'}
                        </button>
                      )}
                    </div>
                    <div className="rounded-md bg-surface-2 p-3 text-sm leading-relaxed text-text-muted">
                      <div className="mb-1 text-xs font-medium text-text-subtle">
                        解析（正确答案 {optionLabel(Number(question.referenceAnswer))}）
                      </div>
                      <MathText text={question.explanation} />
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
                      onClick={() =>
                        patchSubjective(question.id, { answerMode: 'handwriting' })
                      }
                      className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs transition-colors ${
                        subjectiveState.answerMode === 'handwriting'
                          ? 'bg-accent-soft text-accent'
                          : 'text-text-muted hover:bg-surface-2'
                      }`}
                    >
                      <PenLine size={13} /> 触屏笔手写画板（推荐）
                    </button>
                    <button
                      type="button"
                      onClick={() => patchSubjective(question.id, { answerMode: 'keyboard' })}
                      className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs transition-colors ${
                        subjectiveState.answerMode === 'keyboard'
                          ? 'bg-accent-soft text-accent'
                          : 'text-text-muted hover:bg-surface-2'
                      }`}
                    >
                      <Keyboard size={13} /> 键盘文本作答
                    </button>
                  </div>
                  {question.hint && (
                    <details className="text-xs text-text-muted">
                      <summary className="cursor-pointer select-none text-accent">
                        查看解题提示（Hint）
                      </summary>
                      <p className="mt-1 leading-relaxed">
                        <MathText text={question.hint} />
                      </p>
                    </details>
                  )}
                </div>

                {subjectiveState.answerMode === 'handwriting' ? (
                  <HandwritingPad
                    key={`${question.id}-${attempt}`}
                    ref={(element) => {
                      padRefs.current[question.id] = element
                    }}
                    sampleLines={sampleLines}
                  />
                ) : (
                  <textarea
                    className="input min-h-[140px] resize-y font-mono text-xs leading-relaxed"
                    placeholder="在这里输入你的推导过程或答案要点……"
                    value={subjectiveState.text}
                    disabled={Boolean(grade)}
                    onChange={(event) =>
                      patchSubjective(question.id, { text: event.target.value })
                    }
                  />
                )}

                {!grade && (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={subjectiveState.grading}
                    onClick={() => void gradeSubjective(question)}
                  >
                    {subjectiveState.grading ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <Sparkles size={15} />
                    )}
                    {subjectiveState.grading
                      ? '正在逐行批改…'
                      : subjectiveState.answerMode === 'handwriting'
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
                          ? '视觉演示模式 Mock'
                          : grade.isPublic
                            ? 'Qwen-VL 实时批改（公共体验）'
                            : 'Qwen-VL 实时批改'}
                      </span>
                      <span
                        className={`chip ${
                          grade.score >= 60
                            ? 'bg-success-soft text-success'
                            : 'bg-danger-soft text-danger'
                        }`}
                      >
                        {grade.score} / 100
                      </span>
                      <span
                        className={`chip ${
                          subjectiveState.delta >= 0
                            ? 'bg-success-soft text-success'
                            : 'bg-danger-soft text-danger'
                        }`}
                      >
                        <TrendingUp size={12} /> 掌握度 {formatDelta(subjectiveState.delta)}
                      </span>
                    </div>

                    <div>
                      <div className="mb-1.5 text-xs font-medium text-text-subtle">
                        逐行步骤批改
                      </div>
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
                      <div className="mb-1 text-xs font-medium text-text-subtle">整体错因总结</div>
                      <div className="text-sm leading-relaxed text-text">
                        <MathText text={grade.errorSummary} />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 text-xs font-medium text-text-subtle">标准推导过程</div>
                      <div className="text-sm leading-relaxed text-text-muted">
                        <MathText text={grade.standardSolution} />
                      </div>
                    </div>

                    {grade.isDemo && (
                      <p className="text-xs leading-relaxed text-text-subtle">
                        当前为视觉演示模式 Mock，待配置通义千问 Qwen-VL API Key 后零改动切换实时逐行批改。
                      </p>
                    )}

                    {grade.fallbackReason && (
                      <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                        <div>
                          <div className="font-medium">实时批改未成功，已回退本地演示批改</div>
                          <div className="mt-0.5 text-xs opacity-90">{grade.fallbackReason}</div>
                          <div className="mt-0.5 text-xs opacity-90">
                            请到“设置与模型配置”确认已填 Key、未勾选强制演示模式，并测试连通性。
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={subjectiveState.saved}
                        onClick={() => void saveSubjectiveMistake(question)}
                      >
                        <BookmarkPlus size={15} />
                        {subjectiveState.saved
                          ? '已收入错题本'
                          : '将本次手写稿与逐行批改收入错题本'}
                      </button>
                      {subjectiveState.saved && (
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
          </section>
        )
      })}

      {questions.length === 0 && !generating && (
        <section className="card">
          <p className="rounded-md bg-surface-2 px-4 py-8 text-center text-sm text-text-muted">
            选择学科与出题配置后，点击“开始出题”即可生成自适应练习。
          </p>
        </section>
      )}

      {/* 本轮总结 */}
      {allDone && (
        <section className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-text">本轮测验总结</h3>
              <p className="mt-0.5 text-xs text-text-subtle">
                共 {questions.length} 题，已全部完成批改。
              </p>
            </div>
            <span className="chip bg-accent-soft text-accent">
              正确率 {Math.round((correctCount / questions.length) * 100)}%
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-border bg-surface-2/50 p-3">
              <div className="text-xs text-text-subtle">平均得分</div>
              <div className="mt-1 text-lg font-semibold text-text">{averageScore} 分</div>
            </div>
            <div className="rounded-md border border-border bg-surface-2/50 p-3">
              <div className="text-xs text-text-subtle">答对题数</div>
              <div className="mt-1 text-lg font-semibold text-text">
                {correctCount} / {questions.length}
              </div>
            </div>
            <div className="rounded-md border border-border bg-surface-2/50 p-3">
              <div className="text-xs text-text-subtle">掌握度净变化</div>
              <div
                className={`mt-1 text-lg font-semibold ${
                  netDelta >= 0 ? 'text-success' : 'text-danger'
                }`}
              >
                {netDelta >= 0 ? `+${netDelta}` : netDelta} 分
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary"
              disabled={generating}
              onClick={() => void handleGenerate(difficulty, typePreset, mode, activeChapterId)}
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
                void handleGenerate(
                  DIFFICULTY_SEQUENCE[nextIndex],
                  typePreset,
                  mode,
                  activeChapterId,
                )
              }}
            >
              <TrendingUp size={15} /> 提升难度挑战
            </button>
            {quizSource === 'demo' && (
              <span className="self-center text-xs text-text-subtle">
                {deepseekReady ? '' : '配置 DeepSeek Key 后可获得更贴合你的实时题目'}
              </span>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
