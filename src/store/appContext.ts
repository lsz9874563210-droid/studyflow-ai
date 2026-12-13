import { createContext, useContext } from 'react'
import type { StudyArchiveSnapshot } from '@/lib/snapshot'
import type { CloudUser } from '@/services/cloudSync'
import type {
  AccountProfile,
  AIConfig,
  DiagnosticResult,
  EnglishDirection,
  GradeLevel,
  KnowledgeNode,
  LearningProgress,
  LectureNote,
  MistakeRecord,
  MistakeReviewStatus,
  StudyPlan,
  SubjectId,
} from '@/types/study'

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'error'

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
  saveDiagnosticResult: (result: DiagnosticResult, updatedNodes: KnowledgeNode[]) => void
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
  /**
   * 出题考考我判分联动：答对 +4（封顶 95），答错 -6（保底 15）。
   * 仅在某题首次判分时调用，返回实际掌握度变化值。
   */
  applyQuizOutcome: (
    subjectId: SubjectId,
    direction: EnglishDirection | undefined,
    knowledgeId: string,
    correct: boolean,
  ) => number

  /* ---------- 错题本与课堂总结 ---------- */
  getMistakes: (subjectId?: SubjectId, direction?: EnglishDirection) => MistakeRecord[]
  addMistakeRecord: (
    record: MistakeRecord,
    imageDataUrl?: string,
    options?: { skipPenalty?: boolean },
  ) => Promise<void>
  updateMistakeStatus: (mistakeId: string, status: MistakeReviewStatus) => void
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
