import type {
  AccountStore,
  AccountStudyData,
  DiagnosticQuestion,
  DiagnosticResult,
  DisputeReason,
  EnglishDirection,
  GoalLevel,
  GradeLevel,
  HandwritingGradeResult,
  QuizDifficulty,
  QuizMode,
  QuizQuestion,
  QuizTypePreset,
  SubjectId,
} from '@/types/study'
import { createEmptyAccountStudyData } from '@/types/study'

/** LocalStorage 命名空间 */
const LS_ACCOUNT_STORE = 'studyflow_accounts_v1'
const LS_APP_PREFS = 'studyflow_prefs_v1'
/** 按账号隔离的学习状态（进度 / 掌握度画像 / 摸底记录） */
const LS_STUDY_DATA = 'studyflow_study_data_v1'
/** 进行中的练习草稿（按账号 + 学科严格隔离） */
const LS_QUIZ_DRAFTS = 'studyflow_quiz_drafts_v1'
/** 进行中的测水平草稿 */
const LS_DIAG_DRAFTS = 'studyflow_diagnostic_drafts_v1'
/** 进行中的 AI 生成任务（仅本机，不上云） */
const LS_PENDING_JOBS = 'studyflow_pending_jobs_v1'

/** 全部账号的学习状态：{ accountId: AccountStudyData } */
export type StudyDataStore = Record<string, AccountStudyData>

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function saveJSON<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* 配额或隐私模式下静默失败 */
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* noop */
  }
}

/* ---------- 账号档案 ---------- */

export function loadAccountStore(): AccountStore | null {
  return loadJSON<AccountStore | null>(LS_ACCOUNT_STORE, null)
}

export function saveAccountStore(store: AccountStore): void {
  saveJSON(LS_ACCOUNT_STORE, store)
}

export function clearAccountStore(): void {
  removeKey(LS_ACCOUNT_STORE)
}

/* ---------- 轻量偏好 ---------- */

export interface AppPrefs {
  /** 当前路由路径（用于刷新后保持） */
  lastPath?: string
}

export function loadPrefs(): AppPrefs {
  return loadJSON<AppPrefs>(LS_APP_PREFS, {})
}

export function savePrefs(prefs: AppPrefs): void {
  saveJSON(LS_APP_PREFS, prefs)
}

/* ---------- 按账号隔离的学习状态 ---------- */

export function loadStudyStore(): StudyDataStore {
  const store = loadJSON<StudyDataStore>(LS_STUDY_DATA, {})
  return Object.fromEntries(
    Object.entries(store).map(([accountId, data]) => [
      accountId,
      {
        ...createEmptyAccountStudyData(),
        ...data,
        plansByKey: data.plansByKey ?? {},
        mistakes: data.mistakes ?? [],
        lectureNotes: data.lectureNotes ?? [],
        attempts: data.attempts ?? [],
        quizHistory: data.quizHistory ?? [],
      },
    ]),
  )
}

export function saveStudyStore(store: StudyDataStore): void {
  saveJSON(LS_STUDY_DATA, store)
}

/** 写入单个账号的学习状态 */
export function saveAccountStudyData(accountId: string, data: AccountStudyData): void {
  const store = loadStudyStore()
  store[accountId] = data
  saveStudyStore(store)
}

/* ===================== 进行中练习草稿 ===================== */

/** 单题作答状态快照（大图只存 mediaKey，绝不写入 Base64） */
export interface QuizQuestionDraftState {
  selected?: number
  graded?: boolean
  correct?: boolean
  answerMode?: 'handwriting' | 'keyboard'
  text?: string
  /** 手写画板图片在 IndexedDB 中的键 */
  mediaKey?: string
  grade?: HandwritingGradeResult
  hintUsed?: boolean
  savedMistake?: boolean
  /** 是否已标记为争议题（该次作答暂不计入掌握度） */
  disputed?: boolean
  /** 争议原因 */
  disputeReason?: DisputeReason
}

/** 一组进行中的练习草稿 */
export interface ActiveQuizDraft {
  accountId: string
  subjectId: SubjectId
  direction?: EnglishDirection
  config: {
    mode: QuizMode
    difficulty: QuizDifficulty
    typePreset: QuizTypePreset
    chapterId: string
  }
  questions: QuizQuestion[]
  currentIndex: number
  states: Record<string, QuizQuestionDraftState>
  /** 每题关联的唯一 attemptId，保证已计分题目绝不重复计分 */
  attemptIds: Record<string, string>
  source: 'deepseek' | 'public' | 'demo' | 'reuse' | null
  notice?: string | null
  /** 是否已归档进历史练习 */
  archived?: boolean
  updatedAt: string
}

/** 进行中的测水平草稿 */
export interface ActiveDiagnosticDraft {
  accountId: string
  subjectId: SubjectId
  direction?: EnglishDirection
  step: 1 | 2 | 3 | 4
  survey: {
    grade: GradeLevel
    goal: GoalLevel
    dailyMinutes: number
    painPoint: string
  }
  currentChapterId: string | null
  /** V1.2：精确到知识点的已学列表（存在时优先于 currentChapterId） */
  learnedKnowledgeIds?: string[]
  /** V1.2：用户点击“老师今天讲到这里”的锚点知识点 id */
  teacherStoppedKnowledgeId?: string
  questions: DiagnosticQuestion[] | null
  source: 'deepseek' | 'public' | 'demo' | null
  fallbackReason?: string | null
  /** 已提交的测评报告（保留在草稿中，刷新后仍可查看，避免重复提交重复计分） */
  result?: DiagnosticResult
  updatedAt: string
}

/** 进行中的 AI 生成任务 */
export interface PendingAIJob {
  jobId: string
  kind: 'quiz' | 'diagnostic'
  accountId: string
  subjectKey: string
  paramsSummary: string
  startedAt: string
  status: 'running' | 'interrupted' | 'failed'
  errorMessage?: string
}

function draftKey(accountId: string, subjectKey: string): string {
  return `${accountId}::${subjectKey}`
}

export type QuizDraftStore = Record<string, ActiveQuizDraft>
export type DiagnosticDraftStore = Record<string, ActiveDiagnosticDraft>

export function loadQuizDrafts(): QuizDraftStore {
  return loadJSON<QuizDraftStore>(LS_QUIZ_DRAFTS, {})
}

export function loadQuizDraft(accountId: string, subjectKey: string): ActiveQuizDraft | null {
  return loadQuizDrafts()[draftKey(accountId, subjectKey)] ?? null
}

export function saveQuizDraft(draft: ActiveQuizDraft): void {
  const store = loadQuizDrafts()
  store[draftKey(draft.accountId, subjectKeyOf(draft.subjectId, draft.direction))] = draft
  saveJSON(LS_QUIZ_DRAFTS, store)
}

export function removeQuizDraft(
  accountId: string,
  subjectId: SubjectId,
  direction?: EnglishDirection,
): void {
  const store = loadQuizDrafts()
  delete store[draftKey(accountId, subjectKeyOf(subjectId, direction))]
  saveJSON(LS_QUIZ_DRAFTS, store)
}

export function loadDiagnosticDrafts(): DiagnosticDraftStore {
  return loadJSON<DiagnosticDraftStore>(LS_DIAG_DRAFTS, {})
}

export function saveDiagnosticDraft(draft: ActiveDiagnosticDraft): void {
  const store = loadDiagnosticDrafts()
  store[draftKey(draft.accountId, subjectKeyOf(draft.subjectId, draft.direction))] = draft
  saveJSON(LS_DIAG_DRAFTS, store)
}

export function removeDiagnosticDraft(
  accountId: string,
  subjectId: SubjectId,
  direction?: EnglishDirection,
): void {
  const store = loadDiagnosticDrafts()
  delete store[draftKey(accountId, subjectKeyOf(subjectId, direction))]
  saveJSON(LS_DIAG_DRAFTS, store)
}

/** 归属键：英语按子方向隔离，其他学科直接用学科 id */
function subjectKeyOf(subjectId: SubjectId, direction?: EnglishDirection): string {
  return direction ? `${subjectId}:${direction}` : subjectId
}

export type PendingJobStore = Record<string, PendingAIJob>

export function loadPendingJobs(): PendingJobStore {
  return loadJSON<PendingJobStore>(LS_PENDING_JOBS, {})
}

export function savePendingJobs(store: PendingJobStore): void {
  saveJSON(LS_PENDING_JOBS, store)
}

/** 启动时把残留的 running 任务统一转为 interrupted，绝不卡死在加载动画 */
export function recoverInterruptedJobs(): PendingJobStore {
  const store = loadPendingJobs()
  let changed = false
  for (const [key, job] of Object.entries(store)) {
    if (job.status === 'running') {
      store[key] = { ...job, status: 'interrupted' }
      changed = true
    }
  }
  if (changed) savePendingJobs(store)
  return store
}

export function pendingJobKey(accountId: string, subjectKey: string, kind: 'quiz' | 'diagnostic'): string {
  return `${accountId}::${subjectKey}::${kind}`
}

/** 删除某账号的全部草稿与残留任务（删除本地账号时调用） */
export function removeAccountDrafts(accountId: string): void {
  const prefix = `${accountId}::`
  const quiz = loadQuizDrafts()
  for (const key of Object.keys(quiz)) if (key.startsWith(prefix)) delete quiz[key]
  saveJSON(LS_QUIZ_DRAFTS, quiz)

  const diagnostic = loadDiagnosticDrafts()
  for (const key of Object.keys(diagnostic)) if (key.startsWith(prefix)) delete diagnostic[key]
  saveJSON(LS_DIAG_DRAFTS, diagnostic)

  const jobs = loadPendingJobs()
  for (const key of Object.keys(jobs)) if (key.startsWith(prefix)) delete jobs[key]
  savePendingJobs(jobs)
}

export { subjectKeyOf }
