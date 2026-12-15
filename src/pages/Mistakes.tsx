import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  FileImage,
  FileText,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Wand2,
  X,
} from 'lucide-react'
import { CURRICULUM_LIST, getChapters } from '@/data/curriculum'
import { genId } from '@/data/defaults'
import { getPublicQuotaSnapshot, isVisionForcedDemo, useAiRunSource } from '@/lib/publicQuota'
import { getDemoLectureText } from '@/data/module4Demo'
import { compressImageFile, createDemoMistakeImage } from '@/lib/imageUtils'
import { getMediaImage } from '@/lib/mediaDb'
import { cleanSubtitle, MAX_LECTURE_CHARS, readSubtitleFile } from '@/lib/subtitle'
import {
  buildBilibiliVideoRef,
  formatTimestamp,
  parseBilibiliInput,
  parseTimestampText,
} from '@/lib/bilibili'
import { getSubjectBilibiliPlaylists } from '@/data/bilibiliCourses'
import { analyzeMistakeImage, generateLectureQuiz, summarizeLectureText } from '@/services/aiClient'
import type { LectureSummaryResult } from '@/services/aiClient'
import { MathText } from '@/components/Math'
import { BilibiliRecommend } from '@/components/BilibiliRecommend'
import { FreeReviewBadge, QuotaCostHint } from '@/components/QuotaHint'
import { useApp } from '@/store/appContext'
import {
  ENGLISH_DIRECTION_LABELS,
  GRADE_LABELS,
  SUBJECT_LABELS,
} from '@/types/study'
import type {
  BilibiliVideoRef,
  EnglishDirection,
  ErrorType,
  LectureNote,
  MistakeRecord,
  MistakeReviewStatus,
  SubjectId,
} from '@/types/study'
import { ERROR_TYPES, errorTypeLabel, normalizeErrorType } from '@/lib/errorTypes'

const STATUS_LABEL: Record<MistakeReviewStatus, string> = {
  pending: '待复盘',
  reviewing: '复盘中',
  mastered: '已掌握',
}

const STATUS_OPTIONS: { id: MistakeReviewStatus | 'all'; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'pending', label: '待复盘' },
  { id: 'reviewing', label: '复盘中' },
  { id: 'mastered', label: '已掌握' },
]

type WorkspaceTab = 'mistakes' | 'lecture'

export function Mistakes() {
  const {
    activeAccount,
    getLatestDiagnostic,
    getMistakes,
    addMistakeRecord,
    updateMistakeStatus,
    updateMistakeErrorType,
    deleteMistakeRecord,
    getLectureNotes,
    addLectureNote,
    deleteLectureNote,
    saveQuizDraft,
  } = useApp()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  /** 深链参数（组件在 search 变化时由路由层重新挂载，因此可直接作为初始值） */
  const initialTab: WorkspaceTab = searchParams.get('tab') === 'lecture' ? 'lecture' : 'mistakes'
  const subjectParam = searchParams.get('subject')
  const initialSubject: SubjectId =
    subjectParam === 'finance' || subjectParam === 'english' ? subjectParam : 'advanced_math'
  const directionParam = searchParams.get('direction')
  const initialDirection: EnglishDirection =
    directionParam === 'cet6' || directionParam === 'ielts' ? directionParam : 'cet4'

  const [subject, setSubject] = useState<SubjectId>(initialSubject)
  const [direction, setDirection] = useState<EnglishDirection>(initialDirection)
  const [tab, setTab] = useState<WorkspaceTab>(initialTab)

  const effDirection = subject === 'english' ? direction : undefined
  const chapters = useMemo(() => getChapters(subject, effDirection), [subject, effDirection])
  /** 深链里的章节标题按当前大纲回填为章节 id */
  const initialChapterId =
    chapters.find((chapter) => chapter.title === searchParams.get('chapter'))?.id ?? ''
  const displayGrade =
    getLatestDiagnostic(subject, effDirection)?.survey.grade ?? activeAccount.grade

  const knowledgeOptions = useMemo(
    () =>
      chapters.flatMap((chapter) =>
        chapter.knowledge.map((node) => ({
          id: node.id,
          name: node.name,
          chapterTitle: chapter.title,
        })),
      ),
    [chapters],
  )

  const mistakes = getMistakes(subject, effDirection)
  const notes = getLectureNotes(subject, effDirection)
  const pendingCount = mistakes.filter((item) => item.reviewStatus !== 'mastered').length

  const aiSource = useAiRunSource(activeAccount.aiConfig)
  const visionDemoMode = aiSource.visionMode === 'demo'
  const deepseekReady = aiSource.textMode !== 'demo'

  /* ---------------- Tab 1：错题 ---------------- */
  const mistakeFileRef = useRef<HTMLInputElement>(null)
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null)
  const [userNote, setUserNote] = useState('')
  const [analyzing, setAnalyzing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [analysis, setAnalysis] = useState<{
    recognizedLatex: string
    errorDiagnosis: string
    standardSolution: string
    isDemo: boolean
    isPublic?: boolean
    fallbackReason?: string
    errorType?: ErrorType
  } | null>(null)
  const [selectedKnowledgeIds, setSelectedKnowledgeIds] = useState<string[]>([])
  const [mistakeError, setMistakeError] = useState<string | null>(null)
  const [mistakeNotice, setMistakeNotice] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<MistakeReviewStatus | 'all'>('all')
  const [previewImage, setPreviewImage] = useState<string | null>(null)
  const [previewZoom, setPreviewZoom] = useState(1)

  /* 大图预览：Esc 关闭，滚轮缩放 */
  useEffect(() => {
    if (!previewImage) return
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPreviewImage(null)
        setPreviewZoom(1)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [previewImage])

  /* ---------------- Tab 2：课堂总结 ---------------- */
  const lectureFileRef = useRef<HTMLInputElement>(null)
  const [lectureText, setLectureText] = useState('')
  const [lectureSource, setLectureSource] = useState('粘贴网课笔记')
  const [lectureChapterId, setLectureChapterId] = useState(initialChapterId)
  const [summarizing, setSummarizing] = useState(false)
  const [summary, setSummary] = useState<LectureSummaryResult | null>(null)
  const [lectureError, setLectureError] = useState<string | null>(null)
  const [lectureNotice, setLectureNotice] = useState<string | null>(null)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [truncatedHint, setTruncatedHint] = useState(false)
  const [lectureQuizLoading, setLectureQuizLoading] = useState(false)

  /* ---------------- V1.2.4：B 站网课联动（边看边记） ---------------- */
  /** 深链直达：/mistakes?tab=lecture&bvid=...&p=...&t=...&chapter=... */
  const initialVideo = useMemo(() => {
    const bvid = searchParams.get('bvid')
    if (!bvid) return null
    return parseBilibiliInput(
      `${bvid}?p=${searchParams.get('p') ?? '1'}${searchParams.get('t') ? `&t=${searchParams.get('t')}` : ''}`,
    )
  }, [searchParams])
  const [bilibiliInput, setBilibiliInput] = useState('')
  const [bilibiliVideo, setBilibiliVideo] = useState<BilibiliVideoRef | null>(
    initialVideo?.ok ? initialVideo.video ?? null : null,
  )
  const [bilibiliError, setBilibiliError] = useState<string | null>(
    initialVideo && !initialVideo.ok
      ? initialVideo.error ?? '链接中的 B 站视频无法识别，请重新粘贴完整链接。'
      : null,
  )
  const [bilibiliNotice, setBilibiliNotice] = useState<string | null>(
    initialVideo?.ok && initialVideo.video
      ? `已从链接恢复 B 站视频 ${initialVideo.video.bvid}（第 ${initialVideo.video.page} 集），可继续边看边记。`
      : null,
  )
  const [timeInput, setTimeInput] = useState('')
  const [timeError, setTimeError] = useState<string | null>(null)
  const bilibiliPlaylists = useMemo(
    () => getSubjectBilibiliPlaylists(subject, effDirection),
    [subject, effDirection],
  )

  function handleLoadBilibiliVideo() {
    const parsed = parseBilibiliInput(bilibiliInput)
    if (!parsed.ok || !parsed.video) {
      setBilibiliError(parsed.error ?? '视频链接解析失败，请检查后重试。')
      setBilibiliNotice(null)
      return
    }
    setBilibiliVideo(parsed.video)
    setBilibiliInput('')
    setBilibiliError(null)
    setBilibiliNotice(
      parsed.video.title
        ? `已载入${parsed.video.title}（第 ${parsed.video.page} 集），可边看边记。`
        : `已载入 B 站视频 ${parsed.video.bvid}（第 ${parsed.video.page} 集），可边看边记。`,
    )
  }

  function changeBilibiliPage(delta: number) {
    setBilibiliVideo((prev) => {
      if (!prev) return prev
      return (
        buildBilibiliVideoRef({
          bvid: prev.bvid,
          page: prev.page + delta,
          title: prev.title,
        }) ?? prev
      )
    })
  }

  /** 时间点笔记：插入 [mm:ss] 标记，并可让播放器从该秒开始定位 */
  function handleTimestamp(seek: boolean) {
    const seconds = parseTimestampText(timeInput)
    if (seconds === null) {
      setTimeError('时间点格式不正确，请输入 05:20、1:02:15 或 125（秒）。')
      return
    }
    if (seek && !bilibiliVideo) {
      setTimeError('请先导入 B 站学习视频，再使用定位播放。')
      return
    }
    setTimeError(null)
    const label = formatTimestamp(seconds)
    setLectureText((prev) => `${prev}${prev && !prev.endsWith('\n') ? '\n' : ''}[${label}] `)
    if (seek && bilibiliVideo) {
      const next = buildBilibiliVideoRef({
        bvid: bilibiliVideo.bvid,
        page: bilibiliVideo.page,
        startSeconds: seconds,
        title: bilibiliVideo.title,
      })
      if (next) setBilibiliVideo(next)
      setBilibiliNotice(`已插入 [${label}] 时间点，并让播放器从该时间点开始播放。`)
    } else {
      setBilibiliNotice(`已在笔记末尾插入时间点标记 [${label}]。`)
    }
  }

  /** 课堂讲义直出 3 道巩固题：按章节知识点（未关联章节时回退首章）生成并写入草稿 */
  async function handleLectureQuiz(source: {
    subjectId: SubjectId
    direction?: EnglishDirection
    chapterId?: string
    title?: string
    outline: string[]
    formulaCards: string[]
  }) {
    if (lectureQuizLoading) return
    const sourceChapters = getChapters(source.subjectId, source.direction)
    const chapter = sourceChapters.find((item) => item.id === source.chapterId) ?? sourceChapters[0]
    if (!chapter) {
      setLectureError('当前学科暂无可出题章节，请稍后重试。')
      return
    }
    setLectureQuizLoading(true)
    setLectureError(null)
    setLectureNotice(null)
    try {
      const result = await generateLectureQuiz(
        {
          gradeLabel: GRADE_LABELS[displayGrade],
          subjectId: source.subjectId,
          subjectLabel: SUBJECT_LABELS[source.subjectId],
          direction: source.direction,
          directionLabel: source.direction
            ? ENGLISH_DIRECTION_LABELS[source.direction]
            : undefined,
          targets: chapter.knowledge.slice(0, 4).map((node) => ({
            id: node.id,
            name: node.name,
            chapterId: chapter.id,
            chapterTitle: chapter.title,
          })),
          difficulty: 'basic',
          lectureTitle: source.title,
          outline: source.outline,
          formulaCards: source.formulaCards,
        },
        activeAccount.aiConfig.deepseek,
      )
      if (result.questions.length === 0) {
        throw new Error('本次未生成可用题目，请稍后重试。')
      }
      saveQuizDraft({
        accountId: activeAccount.id,
        subjectId: source.subjectId,
        direction: source.direction,
        config: {
          mode: 'chapter',
          difficulty: 'basic',
          typePreset: 'mixed',
          chapterId: chapter.id,
        },
        questions: result.questions,
        currentIndex: 0,
        states: {},
        attemptIds: {},
        source: result.source,
        notice: `来源：课堂讲义 · ${source.title ?? chapter.title}（共 ${result.questions.length} 道巩固题）`,
        updatedAt: new Date().toISOString(),
      })
      navigate('/quiz')
    } catch (err) {
      setLectureError(err instanceof Error ? err.message : '讲义出题失败，请稍后重试。')
    } finally {
      setLectureQuizLoading(false)
    }
  }

  function resetWorkspaceForSubject() {
    setAnalysis(null)
    setImageDataUrl(null)
    setSelectedKnowledgeIds([])
    setMistakeError(null)
    setMistakeNotice(null)
    setSummary(null)
    setLectureError(null)
    setLectureNotice(null)
    setLectureChapterId('')
    setTruncatedHint(false)
    setBilibiliInput('')
    setBilibiliError(null)
    setBilibiliNotice(null)
    setTimeError(null)
  }

  function selectSubject(id: SubjectId) {
    if (id === subject) return
    setSubject(id)
    setStatusFilter('all')
    resetWorkspaceForSubject()
  }

  function selectDirection(d: EnglishDirection) {
    if (d === direction) return
    setDirection(d)
    setStatusFilter('all')
    resetWorkspaceForSubject()
  }

  /* ---------------- 错题：图片与识别 ---------------- */

  async function handleMistakeFile(file: File) {
    setMistakeError(null)
    setMistakeNotice(null)
    try {
      const dataUrl = await compressImageFile(file)
      setImageDataUrl(dataUrl)
      setAnalysis(null)
      setSelectedKnowledgeIds([])
      setMistakeNotice('图片已压缩就绪，可点击下方按钮开始 AI 识别。')
    } catch (err) {
      setMistakeError(err instanceof Error ? err.message : '图片处理失败，请换一张重试。')
    }
  }

  function handleDemoImage() {
    const dataUrl = createDemoMistakeImage(subject, effDirection)
    if (!dataUrl) {
      setMistakeError('当前浏览器不支持 Canvas，无法生成示例错题图。')
      return
    }
    setImageDataUrl(dataUrl)
    setAnalysis(null)
    setSelectedKnowledgeIds([])
    setMistakeError(null)
    setMistakeNotice('已加载本学科示例错题图，可直接点击识别体验完整闭环。')
  }

  async function handleAnalyze() {
    if (!imageDataUrl) {
      setMistakeError('请先上传错题图片，或点击“加载示例错题图体验”。')
      return
    }
    setAnalyzing(true)
    setMistakeError(null)
    setMistakeNotice(null)
    setAnalysis(null)
    try {
      const result = await analyzeMistakeImage(
        {
          imageDataUrl,
          subjectId: subject,
          subjectLabel: SUBJECT_LABELS[subject],
          direction: effDirection,
          directionLabel: effDirection ? ENGLISH_DIRECTION_LABELS[effDirection] : undefined,
          gradeLabel: GRADE_LABELS[displayGrade],
          knowledgeOptions,
          userNote: userNote.trim() || undefined,
        },
        activeAccount.aiConfig.qwenVision,
        isVisionForcedDemo(activeAccount.aiConfig),
      )
      setAnalysis(result)
      setSelectedKnowledgeIds(result.knowledgeIds)
    } catch (err) {
      setMistakeError(err instanceof Error ? err.message : '识别失败，请稍后重试。')
    } finally {
      setAnalyzing(false)
    }
  }

  function toggleKnowledge(id: string) {
    setSelectedKnowledgeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  async function handleSaveMistake() {
    if (!analysis) return
    if (selectedKnowledgeIds.length === 0) {
      setMistakeError('请至少勾选一个关联知识点，便于掌握度联动。')
      return
    }
    setSaving(true)
    setMistakeError(null)
    try {
      const record: MistakeRecord = {
        id: genId('mistake'),
        accountId: activeAccount.id,
        subjectId: subject,
        direction: effDirection,
        recognizedLatex: analysis.recognizedLatex,
        errorDiagnosis: analysis.errorDiagnosis,
        standardSolution: analysis.standardSolution,
        knowledgeIds: selectedKnowledgeIds,
        errorType: normalizeErrorType(analysis.errorType) ?? undefined,
        errorTypeConfirmed: false,
        isDemo: analysis.isDemo,
        reviewStatus: 'pending',
        userNote: userNote.trim() || undefined,
        createdAt: new Date().toISOString(),
      }
      await addMistakeRecord(record, imageDataUrl ?? undefined)
      setImageDataUrl(null)
      setAnalysis(null)
      setSelectedKnowledgeIds([])
      setUserNote('')
      setMistakeNotice('已收录至错题本，关联知识点掌握度已更新，首页与课表将优先复盘。')
    } catch (err) {
      setMistakeError(err instanceof Error ? err.message : '收录失败，请重试。')
    } finally {
      setSaving(false)
    }
  }

  function handleStatusChange(record: MistakeRecord, status: MistakeReviewStatus) {
    const wasMastered = record.reviewStatus === 'mastered'
    updateMistakeStatus(record.id, status)
    if (status === 'mastered' && !wasMastered) {
      setMistakeNotice('已标记为“已掌握”，关联知识点掌握度 +6 分。')
    } else if (wasMastered && status !== 'mastered') {
      setMistakeNotice('已取消“已掌握”，掌握度按记录对称回退。')
    } else {
      setMistakeNotice(`复盘状态已更新为“${STATUS_LABEL[status]}”。`)
    }
  }

  async function handleDeleteMistake(record: MistakeRecord) {
    await deleteMistakeRecord(record.id)
    setMistakeNotice('错题已删除，关联图片已从本地存储清理。')
  }

  const filteredMistakes =
    statusFilter === 'all'
      ? mistakes
      : mistakes.filter((item) => item.reviewStatus === statusFilter)

  /* ---------------- 课堂总结 ---------------- */

  async function handleLectureFile(file: File) {
    setLectureError(null)
    setLectureNotice(null)
    try {
      const raw = await readSubtitleFile(file)
      const cleaned = cleanSubtitle(raw)
      setLectureText(cleaned.text)
      setLectureSource(file.name)
      setTruncatedHint(cleaned.truncated)
      setLectureNotice(
        cleaned.truncated
          ? `原文较长，已截取前 ${MAX_LECTURE_CHARS} 字用于提炼，避免超长上下文报错。`
          : `已读取 ${file.name}，并自动剥离字幕序号与时间轴。`,
      )
    } catch (err) {
      setLectureError(err instanceof Error ? err.message : '文件读取失败，请重试。')
    }
  }

  function handleDemoLecture() {
    const cleaned = cleanSubtitle(getDemoLectureText(subject, effDirection))
    setLectureText(cleaned.text)
    setLectureSource('示例课堂字幕（演示）')
    setTruncatedHint(false)
    setLectureError(null)
    setLectureNotice('已填入本学科示例课堂文本，可直接点击提炼。')
  }

  async function handleSummarize() {
    const cleaned = cleanSubtitle(lectureText)
    if (cleaned.text.length < 40) {
      setLectureError(
        bilibiliVideo
          ? '已关联 B 站视频。请先粘贴网课字幕或手记要点（至少几十字）再提炼，才能生成知识大纲与公式速查卡。'
          : '课堂文本太短，请至少提供几十字的内容再提炼。',
      )
      return
    }
    setSummarizing(true)
    setLectureError(null)
    setLectureNotice(null)
    setSummary(null)
    try {
      const result = await summarizeLectureText(
        {
          text: cleaned.text,
          source: lectureSource.trim() || '粘贴网课笔记',
          subjectId: subject,
          subjectLabel: SUBJECT_LABELS[subject],
          direction: effDirection,
          directionLabel: effDirection ? ENGLISH_DIRECTION_LABELS[effDirection] : undefined,
          gradeLabel: GRADE_LABELS[displayGrade],
          chapters: chapters.map((chapter) => ({
            id: chapter.id,
            order: chapter.order,
            title: chapter.title,
          })),
          chapterId: lectureChapterId || undefined,
        },
        activeAccount.aiConfig.deepseek,
      )
      setSummary(result)
      const note: LectureNote = {
        id: genId('lecture'),
        accountId: activeAccount.id,
        subjectId: subject,
        direction: effDirection,
        title: result.title || bilibiliVideo?.title,
        source: lectureSource.trim() || '粘贴网课笔记',
        rawText: cleaned.text,
        outline: result.outline,
        formulaCards: result.formulaItems.map((item) => item.latex),
        formulaItems: result.formulaItems,
        highFreqPoints: result.highFreqPoints,
        chapterId: result.chapterId,
        chapterTitle: chapters.find((chapter) => chapter.id === result.chapterId)?.title,
        bilibiliVideo: bilibiliVideo ?? undefined,
        sourceType: result.sourceType,
        createdAt: new Date().toISOString(),
      }
      addLectureNote(note)
      setLectureNotice(
        result.sourceType === 'deepseek'
          ? 'AI 已提炼完成，并保存到历史记录。'
          : result.sourceType === 'public'
            ? getPublicQuotaSnapshot().passcodeUnlocked
              ? '公共免费真 AI 已提炼完成（通行码已解锁 · 不消耗公共额度），并保存到历史记录。'
              : '公共免费真 AI 已提炼完成（本次消耗 1 次免费体验额度），并保存到历史记录。'
            : '已生成智能演示总结，并保存到历史记录。',
      )
    } catch (err) {
      setLectureError(err instanceof Error ? err.message : '总结失败，请稍后重试。')
    } finally {
      setSummarizing(false)
    }
  }

  async function handleCopyLatex(latex: string, index: number) {
    try {
      await navigator.clipboard.writeText(latex)
      setCopiedIndex(index)
      window.setTimeout(() => setCopiedIndex(null), 1500)
    } catch {
      setLectureError('复制失败，请手动选择公式源码复制。')
    }
  }

  function viewHistoryNote(note: LectureNote) {
    setSummary({
      title: note.title ?? '课堂总结',
      chapterId: note.chapterId,
      outline: note.outline,
      formulaItems:
        note.formulaItems ??
        note.formulaCards.map((latex, index) => ({
          name: `公式 ${index + 1}`,
          latex,
          note: '',
        })),
      highFreqPoints: note.highFreqPoints,
      sourceType: note.sourceType ?? 'demo',
    })
    setLectureChapterId(note.chapterId ?? '')
    setBilibiliVideo(note.bilibiliVideo ?? null)
    setBilibiliError(null)
    setBilibiliNotice(
      note.bilibiliVideo
        ? `已载入历史总结，并恢复 B 站视频 ${note.bilibiliVideo.bvid}（第 ${note.bilibiliVideo.page} 集）。`
        : '已载入历史总结，可继续复制公式或删除记录。',
    )
  }

  return (
    <div className="space-y-6">
      {/* ===== 顶部：学科 / 子方向 / 双 Tab ===== */}
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1 text-xs text-accent">
              <FileText size={13} /> 错题与课堂总结
            </p>
            <h2 className="mt-1 text-lg font-semibold text-text">错题试卷分析与公式速查</h2>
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

        <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
          <button
            type="button"
            onClick={() => setTab('mistakes')}
            className={`inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-sm transition-colors ${
              tab === 'mistakes'
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-white text-text-muted hover:bg-surface-2'
            }`}
          >
            <FileImage size={15} /> 错题试卷分析与错题本
            <span className="chip bg-surface-2 text-text-subtle">{pendingCount}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('lecture')}
            className={`inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-sm transition-colors ${
              tab === 'lecture'
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-white text-text-muted hover:bg-surface-2'
            }`}
          >
            <BookOpen size={15} /> 课堂总结与公式速查卡
            <span className="chip bg-surface-2 text-text-subtle">{notes.length}</span>
          </button>
        </div>
      </section>

      {tab === 'mistakes' && (
        <>
          {mistakeNotice && (
            <div role="status" className="rounded-md border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">
              {mistakeNotice}
            </div>
          )}

          {/* 上传与诊断区 */}
          <section className="card space-y-4">
            <div>
              <h3 className="font-semibold text-text">上传错题 / 试卷图片</h3>
              <p className="mt-1 text-xs text-text-muted">
                支持点击选择或拖拽 JPG / PNG / WebP，手机端可直接拍照。图片会先本地压缩，再存入本地存储。
              </p>
            </div>

            <div
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault()
                const file = event.dataTransfer.files?.[0]
                if (file) void handleMistakeFile(file)
              }}
              className="rounded-lg border-2 border-dashed border-border-strong bg-surface-2/40 px-4 py-6 text-center"
            >
              {imageDataUrl ? (
                <div className="flex flex-col items-center gap-3">
                  <img
                    src={imageDataUrl}
                    alt="待识别的错题图"
                    className="max-h-64 w-auto rounded-md border border-border bg-white object-contain"
                  />
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      className="btn-secondary text-xs"
                      onClick={() => mistakeFileRef.current?.click()}
                    >
                      <Upload size={13} /> 重新选择图片
                    </button>
                    <button
                      type="button"
                      className="btn-ghost text-xs"
                      onClick={() => {
                        setImageDataUrl(null)
                        setAnalysis(null)
                        setSelectedKnowledgeIds([])
                      }}
                    >
                      移除图片
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <Upload size={26} className="text-text-subtle" />
                  <p className="text-sm text-text-muted">拖拽图片到此处，或点击下方按钮选择文件</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      className="btn-primary text-xs"
                      onClick={() => mistakeFileRef.current?.click()}
                    >
                      <Upload size={13} /> 选择图片
                    </button>
                    <button type="button" className="btn-secondary text-xs" onClick={handleDemoImage}>
                      <ImagePlus size={13} /> 加载示例错题图体验
                    </button>
                  </div>
                </div>
              )}
              <input
                ref={mistakeFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) void handleMistakeFile(file)
                }}
              />
            </div>

            <div>
              <label className="label" htmlFor="mistake-user-note">
                补充我的卡壳点或错误思路（可选）
              </label>
              <textarea
                id="mistake-user-note"
                className="input min-h-[72px] resize-y"
                placeholder="例如：分部积分时总是选错 u 与 dv，整理符号容易漏负号……"
                value={userNote}
                onChange={(event) => setUserNote(event.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="btn-primary"
                disabled={analyzing}
                onClick={() => void handleAnalyze()}
              >
                {analyzing ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />}
                {analyzing ? '正在识别题目与错因…' : 'AI 识别题目与错因分析'}
              </button>
              <QuotaCostHint provider="qwen" config={activeAccount.aiConfig.qwenVision} />
              <span
                className={`chip ${
                  visionDemoMode ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'
                }`}
              >
                <Sparkles size={12} />
                {visionDemoMode ? '演示批改（示例数据）' : 'AI 图片识别'}
              </span>
            </div>

            {visionDemoMode && (
              <p className="text-xs leading-relaxed text-text-subtle">
                当前为演示批改（示例数据），已完整演示错因分析与学习情况联动；
                配置 AI 图片识别服务或公共体验额度恢复后，自动切换真实识图。
              </p>
            )}

            {mistakeError && (
              <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>{mistakeError}</span>
              </div>
            )}
          </section>

          {/* 诊断结果预览与入库 */}
          {analysis && (
            <section className="card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-text">识别结果与入库确认</h3>
                <span
                  className={`chip ${
                    analysis.isDemo ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'
                  }`}
                >
                  <Sparkles size={12} />
                  {analysis.isDemo
                    ? '演示批改结果'
                    : analysis.isPublic
                      ? 'AI 图片识别（公共体验）'
                      : 'AI 图片识别'}
                </span>
              </div>

              <div className="rounded-md bg-surface-2 p-3 text-sm leading-relaxed text-text">
                <div className="mb-1 text-xs font-medium text-text-subtle">识别出的题干</div>
                <MathText text={analysis.recognizedLatex} />
              </div>

              {analysis.isDemo && analysis.fallbackReason && (
                <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                  <div>
                    <div className="font-medium">AI 图片识别未成功，已回退演示批改</div>
                    <div className="mt-0.5 text-xs opacity-90">{analysis.fallbackReason}</div>
                    <div className="mt-0.5 text-xs opacity-90">
                      请到“设置与 AI 服务”的高级设置中确认已填 Key、未勾选强制演示，并点击测试连通性。
                    </div>
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1 text-xs font-medium text-text-subtle">错因诊断</div>
                <div className="text-sm leading-relaxed text-text">
                  <MathText text={analysis.errorDiagnosis} />
                </div>
              </div>

              <div>
                <div className="mb-1 text-xs font-medium text-text-subtle">标准解析</div>
                <div className="text-sm leading-relaxed text-text">
                  <MathText text={analysis.standardSolution} />
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-medium text-text-subtle">
                  关联知识点（可微调勾选，收录时每个知识点扣 8 分）
                </div>
                <div className="max-h-64 space-y-2 overflow-y-auto rounded-md border border-border bg-surface-2/40 p-3">
                  {chapters.map((chapter) => (
                    <div key={chapter.id}>
                      <div className="text-xs font-medium text-text-subtle">
                        第 {chapter.order} 章 {chapter.title}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {chapter.knowledge.map((node) => {
                          const active = selectedKnowledgeIds.includes(node.id)
                          return (
                            <button
                              key={node.id}
                              type="button"
                              onClick={() => toggleKnowledge(node.id)}
                              className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                                active
                                  ? 'border-accent bg-accent-soft text-accent'
                                  : 'border-border bg-white text-text-muted hover:bg-surface-2'
                              }`}
                            >
                              {node.name}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className="btn-primary w-full sm:w-auto"
                disabled={saving}
                onClick={() => void handleSaveMistake()}
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                {saving ? '正在收录…' : '收入错题本并扣减掌握度（-8 分）'}
              </button>
            </section>
          )}

          {/* 错题本列表 */}
          <section className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="inline-flex items-center gap-2 font-semibold text-text">
                  错题本 <FreeReviewBadge />
                </h3>
                <p className="mt-0.5 text-xs text-text-subtle">
                  共 {mistakes.length} 道，待复盘 {pendingCount} 道；切换“已掌握”可回升掌握度。
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {STATUS_OPTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStatusFilter(item.id)}
                    className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                      statusFilter === item.id
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-white text-text-muted hover:bg-surface-2'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredMistakes.length === 0 ? (
              <div className="rounded-md bg-surface-2 px-4 py-6 text-center text-sm text-text-muted">
                {mistakes.length === 0 && (
                  <img
                    src="./assets/empty-study.jpg"
                    alt=""
                    aria-hidden="true"
                    className="mx-auto mb-2 h-24 w-auto rounded-lg object-cover mix-blend-multiply"
                  />
                )}
                <p>
                  {mistakes.length === 0
                    ? '当前学科还没有错题，上传或加载示例错题图即可体验完整分析闭环。'
                    : '当前筛选条件下暂无错题。'}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {filteredMistakes.map((record) => (
                  <li key={record.id} className="flex gap-3 py-3">
                    <MistakeThumb
                      record={record}
                      onPreview={(url) => {
                        setPreviewImage(url)
                        setPreviewZoom(1)
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`chip ${
                            record.isDemo
                              ? 'bg-warning-soft text-warning'
                              : 'bg-success-soft text-success'
                          }`}
                        >
                          {record.isDemo ? '演示批改（示例数据）' : 'AI 图片识别'}
                        </span>
                        <span className="text-xs text-text-subtle">
                          {new Date(record.createdAt).toLocaleString('zh-CN')}
                        </span>
                      </div>
                      <div className="mt-1.5 text-sm leading-relaxed text-text">
                        <MathText text={record.recognizedLatex} />
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {record.knowledgeIds.map((id) => {
                          const name = knowledgeOptions.find((item) => item.id === id)?.name
                          return (
                            <span
                              key={id}
                              className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-text-muted"
                            >
                              {name ?? id}
                            </span>
                          )
                        })}
                      </div>
                      {record.userNote && (
                        <p className="mt-1 text-xs text-text-subtle">我的卡壳点：{record.userNote}</p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1 text-xs text-text-muted">
                          错因：
                          <select
                            className="rounded-md border border-border bg-white px-1.5 py-1 text-xs"
                            value={normalizeErrorType(record.errorType) ?? ERROR_TYPES[0]}
                            onChange={(event) =>
                              updateMistakeErrorType(
                                record.id,
                                event.target.value as ErrorType,
                                true,
                              )
                            }
                          >
                            {ERROR_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {errorTypeLabel(t)}
                              </option>
                            ))}
                          </select>
                        </label>
                        {record.errorTypeConfirmed ? (
                          <span className="chip bg-success-soft text-success">学生已确认</span>
                        ) : record.errorType ? (
                          <span className="chip bg-info-soft text-info">AI 建议，可点选修改确认</span>
                        ) : (
                          <span className="chip bg-surface-2 text-text-subtle">请选择错因确认</span>
                        )}
                        {record.knowledgeIds[0] && (
                          <button
                            type="button"
                            className="btn-secondary px-2.5 py-1 text-xs"
                            onClick={() =>
                              navigate(
                                `/quiz?subject=${subject}&followup=1&target=${record.knowledgeIds[0]}&errorType=${normalizeErrorType(record.errorType) ?? ERROR_TYPES[0]}${effDirection ? `&direction=${effDirection}` : ''}`,
                              )
                            }
                          >
                            <Wand2 size={12} /> 针对这个错误再练一道
                          </button>
                        )}
                      </div>
                      {record.knowledgeIds[0] && (
                        <div className="mt-2">
                          <BilibiliRecommend
                            compact
                            limit={1}
                            subjectId={subject}
                            direction={effDirection}
                            knowledgeName={
                              knowledgeOptions.find((item) => item.id === record.knowledgeIds[0])
                                ?.name ?? ''
                            }
                            chapterTitle={
                              knowledgeOptions.find((item) => item.id === record.knowledgeIds[0])
                                ?.chapterTitle
                            }
                            errorType={normalizeErrorType(record.errorType)}
                          />
                        </div>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {(['pending', 'reviewing', 'mastered'] as MistakeReviewStatus[]).map(
                          (status) => (
                            <button
                              key={status}
                              type="button"
                              onClick={() => handleStatusChange(record, status)}
                              className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                                record.reviewStatus === status
                                  ? 'border-accent bg-accent-soft text-accent'
                                  : 'border-border bg-white text-text-muted hover:bg-surface-2'
                              }`}
                            >
                              {STATUS_LABEL[status]}
                            </button>
                          ),
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-ghost h-8 shrink-0 p-1.5 text-danger"
                      aria-label="删除该错题"
                      onClick={() => void handleDeleteMistake(record)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {tab === 'lecture' && (
        <>
          {lectureNotice && (
            <div role="status" className="rounded-md border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">
              {lectureNotice}
            </div>
          )}

          {/* V1.2.4：本学科高频 B 站网课快搜 */}
          <section className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-2 font-semibold text-text">
                <Video size={16} className="text-accent" /> 本学科高频 B 站网课快搜
              </h3>
              <span className="chip bg-success-soft text-success">免费直达 B 站 · 0 AI 额度</span>
            </div>
            <p className="text-xs leading-relaxed text-text-muted">
              在 B 站找到想看的网课后，复制链接贴到下方即可边看边记笔记、一键提炼公式卡并出 3
              题。
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {bilibiliPlaylists.map((item) => (
                <a
                  key={item.id}
                  href={item.searchUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="group rounded-md border border-border bg-white px-3 py-2 transition-colors hover:bg-surface-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium text-text">{item.title}</span>
                    <ExternalLink
                      size={13}
                      className="mt-0.5 shrink-0 text-text-subtle group-hover:text-accent"
                    />
                  </div>
                  <p className="mt-0.5 text-xs text-text-muted">{item.audience}</p>
                  <p className="mt-0.5 text-[11px] text-text-subtle">B 站站内直达检索 · 免死链</p>
                </a>
              ))}
            </div>
          </section>

          {/* V1.2.4：导入 B 站学习视频（边看边记） */}
          <section className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-2 font-semibold text-text">
                <Video size={16} className="text-accent" /> 导入 B 站学习视频（边看边记）
              </h3>
              <span className="chip bg-surface-2 text-text-muted">官方外链播放器</span>
            </div>
            <p className="text-xs leading-relaxed text-text-muted">
              支持粘贴 B 站完整链接、App 分享文案或纯 BV 号（可带 ?p=2&amp;t=125 分集与时间点）。
              本应用只嵌入官方播放器，不下载、不抓取任何视频流与字幕。
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="input min-w-0 flex-1"
                placeholder="粘贴 https://www.bilibili.com/video/BV... 或纯 BV 号"
                value={bilibiliInput}
                onChange={(event) => {
                  setBilibiliInput(event.target.value)
                  setBilibiliError(null)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') handleLoadBilibiliVideo()
                }}
              />
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={handleLoadBilibiliVideo}
              >
                <Video size={13} /> 加载视频
              </button>
            </div>

            {bilibiliError && (
              <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>{bilibiliError}</span>
              </div>
            )}

            {bilibiliNotice && (
              <div role="status" className="rounded-md border border-success/30 bg-success-soft px-3 py-2 text-xs text-success">
                {bilibiliNotice}
              </div>
            )}

            {bilibiliVideo && (
              <div className="space-y-2">
                <div className="relative aspect-video w-full overflow-hidden rounded-md border border-border bg-black">
                  <iframe
                    key={bilibiliVideo.embedUrl}
                    src={bilibiliVideo.embedUrl}
                    title={`B 站网课 ${bilibiliVideo.bvid} 第 ${bilibiliVideo.page} 集`}
                    className="absolute inset-0 h-full w-full"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    allowFullScreen
                    allow="autoplay; fullscreen; picture-in-picture"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="chip bg-surface-2 text-text-muted">
                    BV 号：{bilibiliVideo.bvid} · 第 {bilibiliVideo.page} 集
                  </span>
                  <button
                    type="button"
                    className="btn-secondary px-2.5 py-1 text-xs disabled:opacity-40"
                    disabled={bilibiliVideo.page <= 1}
                    onClick={() => changeBilibiliPage(-1)}
                  >
                    <ChevronLeft size={13} /> 上一集
                  </button>
                  <button
                    type="button"
                    className="btn-secondary px-2.5 py-1 text-xs"
                    onClick={() => changeBilibiliPage(1)}
                  >
                    下一集 <ChevronRight size={13} />
                  </button>
                  <a
                    href={bilibiliVideo.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="btn-secondary px-2.5 py-1 text-xs"
                  >
                    <ExternalLink size={13} /> 在浏览器打开原视频 ↗
                  </a>
                  <button
                    type="button"
                    className="btn-ghost px-2.5 py-1 text-xs text-text-muted"
                    onClick={() => {
                      setBilibiliVideo(null)
                      setBilibiliNotice('已移除关联视频，可继续纯文本提炼课堂总结。')
                    }}
                  >
                    <X size={13} /> 移除关联视频
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-text-subtle">
                  个别 UP 主会关闭外链嵌入，若播放器提示无法播放，请点“在浏览器打开原视频”直达 B
                  站原页。
                </p>
              </div>
            )}
          </section>

          {/* 课堂文本导入 */}
          <section className="card space-y-4">
            <div>
              <h3 className="font-semibold text-text">导入课堂文本</h3>
              <p className="mt-1 text-xs text-text-muted">
                支持上传 .srt / .txt / .md 字幕或讲义，也可直接粘贴网课逐字稿；仅处理纯文本，不解析 PDF。
              </p>
            </div>

            <textarea
              className="input min-h-[180px] resize-y font-mono text-xs leading-relaxed"
              placeholder="粘贴课堂逐字稿、网课字幕或讲义文本……"
              value={lectureText}
              onChange={(event) => {
                setLectureText(event.target.value)
                setLectureSource('粘贴网课笔记')
              }}
            />

            <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface-2/40 px-3 py-2">
              <span className="inline-flex items-center gap-1 text-xs text-text-muted">
                <Clock size={12} /> 时间点笔记
              </span>
              <input
                className="input h-8 w-24 px-2 py-1 text-xs"
                placeholder="05:20"
                aria-label="时间点，例如 05:20"
                value={timeInput}
                onChange={(event) => {
                  setTimeInput(event.target.value)
                  setTimeError(null)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') handleTimestamp(false)
                }}
              />
              <button
                type="button"
                className="btn-secondary px-2.5 py-1 text-xs"
                onClick={() => handleTimestamp(false)}
              >
                插入时间点
              </button>
              <button
                type="button"
                className="btn-secondary px-2.5 py-1 text-xs disabled:opacity-40"
                disabled={!bilibiliVideo}
                title={bilibiliVideo ? '让上方播放器从该时间点开始播放' : '请先导入 B 站学习视频'}
                onClick={() => handleTimestamp(true)}
              >
                从此处播放
              </button>
              {timeError && <span className="text-xs text-danger">{timeError}</span>}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => lectureFileRef.current?.click()}
              >
                <Upload size={13} /> 上传字幕 / 讲义文件
              </button>
              <button type="button" className="btn-secondary text-xs" onClick={handleDemoLecture}>
                <Sparkles size={13} /> 填入本学科示例课堂文本
              </button>
              <input
                ref={lectureFileRef}
                type="file"
                accept=".srt,.txt,.md,text/plain"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) void handleLectureFile(file)
                }}
              />
              {truncatedHint && (
                <span className="text-xs text-warning">已按 {MAX_LECTURE_CHARS} 字上限截取</span>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="lecture-source">
                  来源说明
                </label>
                <input
                  id="lecture-source"
                  className="input"
                  value={lectureSource}
                  onChange={(event) => setLectureSource(event.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="lecture-chapter">
                  关联章节（可选）
                </label>
                <select
                  id="lecture-chapter"
                  className="input"
                  value={lectureChapterId}
                  onChange={(event) => setLectureChapterId(event.target.value)}
                >
                  <option value="">由 AI 自动匹配章节</option>
                  {chapters.map((chapter) => (
                    <option key={chapter.id} value={chapter.id}>
                      第 {chapter.order} 章 {chapter.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="btn-primary"
                disabled={summarizing}
                onClick={() => void handleSummarize()}
              >
                {summarizing ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />}
                {summarizing ? '正在提炼大纲与公式…' : '提炼知识大纲与公式速查卡'}
              </button>
              <QuotaCostHint provider="deepseek" config={activeAccount.aiConfig.deepseek} />
              <span
                className={`chip ${
                  deepseekReady ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning'
                }`}
              >
                <Sparkles size={12} />
                {aiSource.textMode === 'personal'
                  ? 'AI 实时提炼'
                  : aiSource.textMode === 'public'
                    ? '公共免费真 AI 提炼'
                    : '智能演示总结'}
              </span>
            </div>

            {lectureError && (
              <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>{lectureError}</span>
              </div>
            )}
          </section>

          {/* 总结展示 */}
          {summary && (
            <section className="card space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-text">{summary.title}</h3>
                  <p className="mt-0.5 text-xs text-text-subtle">
                    {summary.chapterId
                      ? `关联章节：${chapters.find((chapter) => chapter.id === summary.chapterId)?.title ?? '—'}`
                      : '未关联具体章节'}
                  </p>
                </div>
                <span
                  className={`chip ${
                    summary.sourceType === 'demo'
                      ? 'bg-warning-soft text-warning'
                      : 'bg-success-soft text-success'
                  }`}
                >
                  {summary.sourceType === 'deepseek'
                    ? 'AI 实时提炼'
                    : summary.sourceType === 'public'
                      ? '公共免费真 AI 提炼'
                      : '智能演示总结'}
                </span>
              </div>

              {summary.sourceType === 'demo' && summary.fallbackReason && (
                <div className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                  <div>
                    <div className="font-medium">AI 课堂提炼未成功，已回退本地演示总结</div>
                    <div className="mt-0.5 text-xs opacity-90">{summary.fallbackReason}</div>
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1.5 text-sm font-medium text-text">核心知识大纲</div>
                <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed text-text-muted">
                  {summary.outline.map((item, index) => (
                    <li key={`${index}-${item}`}>{item}</li>
                  ))}
                </ol>
              </div>

              <div>
                <div className="mb-1.5 text-sm font-medium text-text">
                  重要公式 / 核心结构速查卡片
                </div>
                {summary.formulaItems.length === 0 ? (
                  <p className="text-sm text-text-muted">本次未提炼出结构化公式卡片。</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {summary.formulaItems.map((item, index) => (
                      <div
                        key={`${item.name}-${index}`}
                        className="rounded-md border border-border bg-white p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-medium text-text">{item.name}</div>
                          <button
                            type="button"
                            className="btn-ghost shrink-0 p-1"
                            aria-label={`复制公式：${item.name}`}
                            onClick={() => void handleCopyLatex(item.latex, index)}
                          >
                            {copiedIndex === index ? (
                              <Check size={13} className="text-success" />
                            ) : (
                              <Copy size={13} />
                            )}
                          </button>
                        </div>
                        <div className="mt-2 overflow-x-auto rounded bg-surface-2 px-2 py-1.5 text-sm text-text">
                          <MathText text={`$$${item.latex}$$`} />
                        </div>
                        {item.note && (
                          <p className="mt-1.5 text-xs leading-relaxed text-text-muted">
                            <MathText text={item.note} />
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1.5 text-sm font-medium text-text">高频考点</div>
                <div className="flex flex-wrap gap-1.5">
                  {summary.highFreqPoints.map((point) => (
                    <span key={point} className="chip bg-accent-soft text-accent">
                      {point}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={lectureQuizLoading}
                  onClick={() =>
                    void handleLectureQuiz({
                      subjectId: subject,
                      direction: effDirection,
                      chapterId: summary.chapterId,
                      title: summary.title,
                      outline: summary.outline,
                      formulaCards: summary.formulaItems.map((item) => item.latex),
                    })
                  }
                >
                  {lectureQuizLoading ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Wand2 size={15} />
                  )}
                  根据本节讲义出 3 道巩固题 →
                </button>
                <QuotaCostHint provider="deepseek" config={activeAccount.aiConfig.deepseek} />
              </div>
            </section>
          )}

          {/* 历史课堂总结 */}
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-text">历史课堂总结</h3>
              <span className="text-xs text-text-subtle">共 {notes.length} 条</span>
            </div>
            {notes.length === 0 ? (
              <p className="mt-3 rounded-md bg-surface-2 px-4 py-6 text-center text-sm text-text-muted">
                还没有保存的课堂总结，提炼一次即可自动归档到此处。
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-border">
                {notes.map((note) => {
                  return (
                  <li key={note.id} className="flex items-start gap-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => viewHistoryNote(note)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-text">
                          {note.title ?? '课堂总结'}
                        </span>
                        <span
                          className={`chip ${
                            note.sourceType === 'demo' || !note.sourceType
                              ? 'bg-warning-soft text-warning'
                              : 'bg-success-soft text-success'
                          }`}
                        >
                          {note.sourceType === 'deepseek'
                            ? 'AI 实时提炼'
                            : note.sourceType === 'public'
                              ? '公共免费真 AI 提炼'
                              : '智能演示总结'}
                        </span>
                        {note.bilibiliVideo && (
                          <span className="chip bg-info-soft text-info">
                            <Video size={11} /> B站 · {note.bilibiliVideo.bvid} P{note.bilibiliVideo.page}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-text-subtle">
                        {new Date(note.createdAt).toLocaleString('zh-CN')} · {note.source}
                        {note.chapterTitle ? ` · ${note.chapterTitle}` : ''}
                      </div>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary shrink-0 px-2 py-1 text-xs text-accent disabled:opacity-40"
                      disabled={lectureQuizLoading}
                      title="根据该课堂总结出 3 道巩固题"
                      onClick={() =>
                        void handleLectureQuiz({
                          subjectId: note.subjectId,
                          direction: note.direction,
                          chapterId: note.chapterId,
                          title: note.title,
                          outline: note.outline,
                          formulaCards:
                            note.formulaItems?.map((item) => item.latex) ?? note.formulaCards,
                        })
                      }
                    >
                      {lectureQuizLoading ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Wand2 size={13} />
                      )}
                      出 3 题
                    </button>
                    <button
                      type="button"
                      className="btn-ghost shrink-0 p-1.5 text-danger"
                      aria-label="删除该课堂总结"
                      onClick={() => deleteLectureNote(note.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {/* 大图预览：支持放大 / 缩小 / 重置 / 滚轮缩放 */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/70 p-4"
          onClick={() => {
            setPreviewImage(null)
            setPreviewZoom(1)
          }}
        >
          <div
            className="flex flex-wrap items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-sm shadow-sm"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="rounded px-2 py-0.5 text-text hover:bg-surface-2"
              aria-label="缩小"
              onClick={() => setPreviewZoom((prev) => Math.max(0.5, Math.round((prev - 0.25) * 100) / 100))}
            >
              －
            </button>
            <span className="w-14 text-center text-xs text-text-muted">
              {Math.round(previewZoom * 100)}%
            </span>
            <button
              type="button"
              className="rounded px-2 py-0.5 text-text hover:bg-surface-2"
              aria-label="放大"
              onClick={() => setPreviewZoom((prev) => Math.min(3, Math.round((prev + 0.25) * 100) / 100))}
            >
              ＋
            </button>
            <button
              type="button"
              className="rounded px-2 py-0.5 text-xs text-text-muted hover:bg-surface-2"
              onClick={() => setPreviewZoom(1)}
            >
              重置
            </button>
            <span className="hidden text-xs text-text-subtle sm:inline">滚轮可缩放 · Esc 关闭</span>
            <button
              type="button"
              aria-label="关闭大图"
              className="rounded p-1 text-text hover:bg-surface-2"
              onClick={() => {
                setPreviewImage(null)
                setPreviewZoom(1)
              }}
            >
              <X size={16} />
            </button>
          </div>

          <div
            className="max-h-[82vh] max-w-full overflow-auto rounded-lg bg-white p-1"
            onClick={(event) => event.stopPropagation()}
            onWheel={(event) => {
              setPreviewZoom((prev) =>
                Math.min(
                  3,
                  Math.max(0.5, Math.round((prev + (event.deltaY < 0 ? 0.1 : -0.1)) * 100) / 100),
                ),
              )
            }}
          >
            <img
              src={previewImage}
              alt="错题原图大图"
              style={{ transform: `scale(${previewZoom})`, transformOrigin: 'top center' }}
              className="max-h-[78vh] w-auto bg-white"
            />
          </div>
        </div>
      )}
    </div>
  )
}

/** 错题缩略图：按 imageKey 从 IndexedDB 异步加载 */
function MistakeThumb({
  record,
  onPreview,
}: {
  record: MistakeRecord
  onPreview: (url: string) => void
}) {
  const [url, setUrl] = useState<string | null>(record.imageDataUrl ?? null)

  useEffect(() => {
    const key = record.imageKey
    if (url || !key) return
    let cancelled = false
    void getMediaImage(key).then((dataUrl) => {
      if (!cancelled && dataUrl) setUrl(dataUrl)
    })
    return () => {
      cancelled = true
    }
  }, [record.imageKey, url])

  if (!url) {
    return (
      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md bg-surface-2 text-text-subtle">
        <FileImage size={18} />
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={() => onPreview(url)}
      aria-label="查看错题原图"
      className="h-20 w-20 shrink-0 overflow-hidden rounded-md border border-border bg-surface-2"
    >
      <img src={url} alt="错题原图缩略图" className="h-full w-full object-cover" />
    </button>
  )
}
