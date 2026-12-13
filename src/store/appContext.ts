import { createContext, useContext } from 'react'
import type { StudyArchiveSnapshot } from '@/lib/snapshot'
import type {
  ActiveDiagnosticDraft,
  ActiveQuizDraft,
  DiagnosticDraftStore,
  PendingAIJob,
  PendingJobStore,
  QuizDraftStore,
} from '@/lib/storage'
import type { DiagnosticQuizParams } from '@/lib/diagnostic'
import type { CloudUser } from '@/services/cloudSync'
import type { AdaptiveQuizParams } from '@/services/aiClient'
import type {
  AccountProfile,
  AIConfig,
  AttemptRecord,
  DiagnosticResult,
  DisputeReason,
  EnglishDirection,
  ErrorType,
  GradeLevel,
  KnowledgeNode,
  LearningProgress,
  LectureNote,
  MistakeRecord,
  MistakeReviewStatus,
  QuizHistoryRecord,
  StudyPlan,
  SubjectId,
} from '@/types/study'

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'error'

/** 发起一组自适应练习生成的请求 */
export interface AdaptiveQuizStartRequest {
  params: AdaptiveQuizParams
  /** 草稿中记录的出题章节（薄弱点模式可为空字符串） */
  chapterId: string
}

/** 发起一次测水平出题的请求 */
export interface DiagnosticStartRequest {
  params: DiagnosticQuizParams
  currentChapterId: string | null
  survey: ActiveDiagnosticDraft['survey']
}

export interface AppContextValue {
  activeAccount: AccountProfile
  accounts: AccountProfile[]
  setActiveAccount: (id: string) => void
  createNewAccount: (nickname: string, grade: GradeLevel) => void
  deleteAccount: (id: string) => void
  updateActiveAccount: (patch: Partial<AccountProfile>) => void
  updateActiveAIConfig: (aiConfig: AIConfig) => void

  /* ---------- 按账号隔离的学习状态 ---------- */
  getProgress: (subjectId: SubjectId, direction?: EnglishDirection) => LearningProgress | null
  saveProgress: (progress: LearningProgress) => void
  getKnowledgeNodes: (subjectId: SubjectId, direction?: EnglishDirection) => KnowledgeNode[]
  saveDiagnosticResult: (
    result: DiagnosticResult,
    updatedNodes: KnowledgeNode[],
    attempts?: AttemptRecord[],
  ) => void
  getLatestDiagnostic: (
    subjectId: SubjectId,
    direction?: EnglishDirection,
  ) => DiagnosticResult | null
  getStudyPlan: (subjectId: SubjectId, direction?: EnglishDirection) => StudyPlan | null
  saveStudyPlan: (plan: StudyPlan) => void
  toggleStudyTask: (
    subjectId: SubjectId,
    direction: EnglishDirection | undefined,
    taskId: string,
  ) => void
  patchStudyPlan: (
    subjectId: SubjectId,
    direction: EnglishDirection | undefined,
    patch: Partial<StudyPlan>,
  ) => void

  /* ---------- 五态掌握度与幂等计分 ---------- */
  /**
   * 记录一次作答证据。attemptId 相同则直接忽略，保证重开题组、刷新页面、
   * 切换账号、跨端恢复都不会重复计分。
   */
  recordAttempt: (attempt: AttemptRecord) => { added: boolean; node: KnowledgeNode | null }
  /** 读取该学科（子方向）的全部作答证据 */
  getAttempts: (subjectId: SubjectId, direction?: EnglishDirection) => AttemptRecord[]
  /**
   * 标记 / 撤销某次作答为争议题，并立即联动重算该知识点与全站掌握度。
   * restore === true 时恢复计入。
   */
  markAttemptDisputed: (
    attemptId: string,
    reason: DisputeReason,
    restore?: boolean,
  ) => { updated: boolean; node: KnowledgeNode | null }
  /** 一键把 7 天示例学习档案重置为干净初始状态 */
  resetDemoProfile: () => void
  /** 兼容旧调用：内部转发到带唯一 attemptId 的幂等计分逻辑，返回掌握度变化 */
  applyQuizOutcome: (
    subjectId: SubjectId,
    direction: EnglishDirection | undefined,
    knowledgeId: string,
    correct: boolean,
  ) => number

  /* ---------- 进行中练习草稿与后台生成 ---------- */
  quizDrafts: QuizDraftStore
  diagnosticDrafts: DiagnosticDraftStore
  pendingJobs: PendingJobStore
  getQuizDraft: (subjectId: SubjectId, direction?: EnglishDirection) => ActiveQuizDraft | null
  saveQuizDraft: (draft: ActiveQuizDraft) => void
  clearQuizDraft: (
    subjectId: SubjectId,
    direction?: EnglishDirection,
  ) => Promise<void>
  getDiagnosticDraft: (
    subjectId: SubjectId,
    direction?: EnglishDirection,
  ) => ActiveDiagnosticDraft | null
  saveDiagnosticDraft: (draft: ActiveDiagnosticDraft) => void
  clearDiagnosticDraft: (subjectId: SubjectId, direction?: EnglishDirection) => void
  /** 取指定学科当前进行中的 AI 生成任务（running / interrupted / failed） */
  getPendingJob: (
    kind: 'quiz' | 'diagnostic',
    subjectId: SubjectId,
    direction?: EnglishDirection,
  ) => PendingAIJob | null
  dismissPendingJob: (
    kind: 'quiz' | 'diagnostic',
    subjectId: SubjectId,
    direction?: EnglishDirection,
  ) => void
  /** 后台生成练习题目组：切页不中断，完成后写入草稿 */
  startAdaptiveQuiz: (request: AdaptiveQuizStartRequest) => Promise<void>
  /** 后台生成测水平 5 题：切页不中断，完成后写入草稿 */
  startDiagnosticQuiz: (request: DiagnosticStartRequest) => Promise<void>

  /* ---------- 历史练习记录（离线免费回看） ---------- */
  getQuizHistory: (subjectId?: SubjectId, direction?: EnglishDirection) => QuizHistoryRecord[]
  addQuizHistory: (record: QuizHistoryRecord) => void
  deleteQuizHistory: (recordId: string) => void

  /* ---------- 专注答题模式 ---------- */
  quizFocusMode: boolean
  setQuizFocusMode: (value: boolean) => void

  /* ---------- 错题本与课堂总结 ---------- */
  getMistakes: (subjectId?: SubjectId, direction?: EnglishDirection) => MistakeRecord[]
  addMistakeRecord: (
    record: MistakeRecord,
    imageDataUrl?: string,
    options?: { skipPenalty?: boolean },
  ) => Promise<void>
  updateMistakeStatus: (mistakeId: string, status: MistakeReviewStatus) => void
  updateMistakeErrorType: (
    mistakeId: string,
    errorType: ErrorType,
    confirmed?: boolean,
  ) => void
  deleteMistakeRecord: (mistakeId: string) => Promise<void>
  getLectureNotes: (subjectId?: SubjectId, direction?: EnglishDirection) => LectureNote[]
  addLectureNote: (note: LectureNote) => void
  deleteLectureNote: (noteId: string) => void

  /* ---------- Supabase 云端同步与离线档案 ---------- */
  cloudConfigured: boolean
  cloudUser: CloudUser | null
  cloudStatus: CloudSyncStatus
  lastSyncedAt: string | null
  cloudError: string | null
  cloudSignIn: (email: string, password: string) => Promise<void>
  cloudSignUp: (email: string, password: string) => Promise<{ needsEmailConfirm: boolean }>
  cloudSignOut: () => Promise<void>
  /** 立即执行双向时间戳对比同步 */
  syncNow: () => Promise<void>
  /** 在设置页保存自定义 Supabase URL / Key 后重新检测连接状态 */
  refreshSupabaseConfig: () => void
  exportStudyArchive: () => Promise<StudyArchiveSnapshot>
  importStudyArchive: (file: File) => Promise<{ summary: string }>
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp 必须在 AppProvider 内使用')
  return ctx
}
