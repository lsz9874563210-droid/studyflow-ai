import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createAccount, createGuestAccount, genId } from '@/data/defaults'
import { getAllKnowledge, getChapters, progressKey } from '@/data/curriculum'
import { getDemoMastery, getDemoStudyPlan } from '@/data/demo'
import {
  loadAccountStore,
  loadStudyStore,
  saveAccountStore,
  saveStudyStore,
} from '@/lib/storage'
import { deleteAccountMedia, deleteMediaImage, saveMediaImage } from '@/lib/mediaDb'
import { isSupabaseConfigured } from '@/lib/supabase'
import {
  buildSanitizedSnapshot,
  mergeAiPreferencesKeepKeys,
  restoreThumbnailsToMediaDb,
  validateSnapshot,
} from '@/lib/snapshot'
import type { StudyArchiveSnapshot } from '@/lib/snapshot'
import {
  getCloudSession,
  pullCloudSnapshot,
  pushCloudSnapshot,
  signInCloud,
  signOutCloud,
  signUpCloud,
} from '@/services/cloudSync'
import type { CloudUser } from '@/services/cloudSync'
import { createEmptyAccountStudyData } from '@/types/study'
import type {
  AccountProfile,
  AccountStore,
  AccountStudyData,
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
import type { StudyDataStore } from '@/lib/storage'

interface AppContextValue {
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

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'error'

const AppContext = createContext<AppContextValue | null>(null)

function ensureGuest(store: AccountStore | null): AccountStore {
  const accounts = store?.accounts ?? []
  const hasGuest = accounts.some((a) => a.id === 'guest')
  const finalAccounts = hasGuest ? accounts : [createGuestAccount(), ...accounts]
  const activeId =
    store?.activeAccountId && finalAccounts.some((a) => a.id === store.activeAccountId)
      ? store.activeAccountId
      : 'guest'
  return { activeAccountId: activeId, accounts: finalAccounts }
}

/** 云端同步变更签名：仅学习数据更新时间与昵称 / 年级变化才触发推送 */
function accountSyncSignature(account: AccountProfile, data: AccountStudyData | undefined): string {
  return `${data?.updatedAt ?? ''}|${account.nickname}|${account.grade}`
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<AccountStore>(() => ensureGuest(loadAccountStore()))
  const [studyStore, setStudyStore] = useState<StudyDataStore>(() => loadStudyStore())

  /* ---------- 云端同步状态 ---------- */
  const [cloudConfigured, setCloudConfigured] = useState<boolean>(() => isSupabaseConfigured())
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null)
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('local')
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null)
  const [cloudError, setCloudError] = useState<string | null>(null)

  /** 最新状态引用，供异步同步流程读取，避免闭包拿到旧值 */
  const storeRef = useRef(store)
  const studyStoreRef = useRef(studyStore)
  const cloudUserRef = useRef<CloudUser | null>(cloudUser)
  /** 刚刚从云端 / 文件应用快照时置真，严禁反向触发自动推送形成死循环 */
  const isApplyingCloudRef = useRef(false)
  /** 同步进行中标记，避免手动与防抖推送并发 */
  const syncingRef = useRef(false)
  /** 最近一次成功同步的账号签名 */
  const lastSyncedSignatureRef = useRef('')

  useEffect(() => {
    storeRef.current = store
  }, [store])

  useEffect(() => {
    studyStoreRef.current = studyStore
  }, [studyStore])

  useEffect(() => {
    cloudUserRef.current = cloudUser
  }, [cloudUser])

  useEffect(() => {
    saveAccountStore(store)
  }, [store])

  useEffect(() => {
    saveStudyStore(studyStore)
  }, [studyStore])

  const activeAccount = useMemo(
    () => store.accounts.find((a) => a.id === store.activeAccountId) ?? store.accounts[0],
    [store],
  )

  /** 当前激活账号的学习状态（缺失时返回空对象，不写入） */
  const currentStudy = useCallback((): AccountStudyData => {
    return studyStore[activeAccount.id] ?? createEmptyAccountStudyData()
  }, [studyStore, activeAccount.id])

  /** 以不可变方式更新当前账号的学习状态，并自动刷新学习数据更新时间 */
  const updateCurrentStudy = useCallback(
    (mutator: (data: AccountStudyData) => AccountStudyData) => {
      setStudyStore((prev) => {
        const cur = prev[activeAccount.id] ?? createEmptyAccountStudyData()
        const next = mutator(cur)
        // 无实质变更时保持原引用，避免无意义刷新与云端推送
        if (next === cur) return prev
        return {
          ...prev,
          [activeAccount.id]: { ...next, updatedAt: new Date().toISOString() },
        }
      })
    },
    [activeAccount.id],
  )

  const setActiveAccount = useCallback((id: string) => {
    setStore((prev) => ({ ...prev, activeAccountId: id }))
  }, [])

  const createNewAccount = useCallback((nickname: string, grade: GradeLevel) => {
    setStore((prev) => {
      const account = createAccount(nickname, grade)
      return {
        activeAccountId: account.id,
        accounts: [...prev.accounts, account],
      }
    })
  }, [])

  const deleteAccount = useCallback((id: string) => {
    if (id === 'guest') return
    setStore((prev) => {
      const accounts = prev.accounts.filter((a) => a.id !== id)
      const activeAccountId =
        prev.activeAccountId === id ? 'guest' : prev.activeAccountId
      return { activeAccountId, accounts }
    })
    setStudyStore((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    void deleteAccountMedia(id).catch(() => {
      /* 图片清理失败不影响账号删除 */
    })
  }, [])

  const updateActiveAccount = useCallback((patch: Partial<AccountProfile>) => {
    setStore((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === prev.activeAccountId
          ? { ...a, ...patch, updatedAt: new Date().toISOString() }
          : a,
      ),
    }))
  }, [])

  const updateActiveAIConfig = useCallback((aiConfig: AIConfig) => {
    setStore((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === prev.activeAccountId
          ? { ...a, aiConfig, updatedAt: new Date().toISOString() }
          : a,
      ),
    }))
  }, [])

  /* ---------- 学习状态方法 ---------- */

  const getProgress = useCallback(
    (subjectId: SubjectId, direction?: EnglishDirection): LearningProgress | null => {
      return currentStudy().progressByKey[progressKey(subjectId, direction)] ?? null
    },
    [currentStudy],
  )

  const saveProgress = useCallback(
    (progress: LearningProgress) => {
      updateCurrentStudy((data) => {
        const key = progressKey(progress.subjectId, progress.direction)
        return {
          ...data,
          progressByKey: {
            ...data.progressByKey,
            [key]: {
              ...progress,
              accountId: activeAccount.id,
              updatedAt: new Date().toISOString(),
            },
          },
        }
      })
    },
    [updateCurrentStudy, activeAccount.id],
  )

  const getKnowledgeNodes = useCallback(
    (subjectId: SubjectId, direction?: EnglishDirection): KnowledgeNode[] => {
      const key = progressKey(subjectId, direction)
      const persisted = currentStudy().knowledgeByKey[key]
      if (persisted) return persisted
      // 游客尚未亲自摸底时，兼容展示内置示范数据；个人账号返回空数组（由页面引导去摸底）
      if (activeAccount.isGuest) return getDemoMastery(subjectId, direction)
      return []
    },
    [currentStudy, activeAccount.isGuest],
  )

  const saveDiagnosticResult = useCallback(
    (result: DiagnosticResult, updatedNodes: KnowledgeNode[]) => {
      updateCurrentStudy((data) => {
        const key = progressKey(result.survey.subjectId, result.survey.direction)
        // 保留最近 10 次摸底记录（最新在前）
        const diagnostics = [result, ...data.diagnostics].slice(0, 10)
        return {
          ...data,
          knowledgeByKey: { ...data.knowledgeByKey, [key]: updatedNodes },
          diagnostics,
        }
      })
    },
    [updateCurrentStudy],
  )

  const getLatestDiagnostic = useCallback(
    (subjectId: SubjectId, direction?: EnglishDirection): DiagnosticResult | null => {
      return (
        currentStudy().diagnostics.find(
          (d) =>
            d.survey.subjectId === subjectId &&
            (d.survey.direction ?? undefined) === (direction ?? undefined),
        ) ?? null
      )
    },
    [currentStudy],
  )

  const getStudyPlan = useCallback(
    (subjectId: SubjectId, direction?: EnglishDirection): StudyPlan | null => {
      const key = progressKey(subjectId, direction)
      const persisted = currentStudy().plansByKey[key]
      if (persisted) return persisted
      if (activeAccount.isGuest) return getDemoStudyPlan(subjectId, direction)
      return null
    },
    [currentStudy, activeAccount.isGuest],
  )

  const saveStudyPlan = useCallback(
    (plan: StudyPlan) => {
      updateCurrentStudy((data) => {
        const key = progressKey(plan.subjectId, plan.direction)
        return {
          ...data,
          plansByKey: {
            ...(data.plansByKey ?? {}),
            [key]: { ...plan, accountId: activeAccount.id },
          },
        }
      })
    },
    [updateCurrentStudy, activeAccount.id],
  )

  const toggleStudyTask = useCallback(
    (subjectId: SubjectId, direction: EnglishDirection | undefined, taskId: string) => {
      updateCurrentStudy((data) => {
        const key = progressKey(subjectId, direction)
        const plan =
          data.plansByKey?.[key] ??
          (activeAccount.isGuest ? getDemoStudyPlan(subjectId, direction) : null)
        const task = plan?.tasks.find((item) => item.id === taskId)
        if (!plan || !task) return data

        const completing = !task.completed
        const now = new Date().toISOString()
        const shouldUpdateNodes = Boolean(
          ((task.type === 'review' || task.type === 'practice') && task.knowledgeId) ||
            (task.type === 'new_chapter' && completing && task.chapterId),
        )
        let nextNodes: KnowledgeNode[] | undefined = data.knowledgeByKey[key]
        let completionDelta = 0

        if (shouldUpdateNodes) {
          const baseNodes =
            nextNodes ??
            (activeAccount.isGuest
              ? getDemoMastery(subjectId, direction)
              : getAllKnowledge(subjectId, direction))
          nextNodes = [...baseNodes]
        }

        if ((task.type === 'review' || task.type === 'practice') && task.knowledgeId && nextNodes) {
          const nodeIndex = nextNodes.findIndex((node) => node.id === task.knowledgeId)
          if (nodeIndex >= 0) {
            const node = nextNodes[nodeIndex]
            const previousDelta = task.masteryDeltaApplied ?? 0
            completionDelta = completing ? Math.max(0, Math.min(5, 95 - node.masteryScore)) : 0
            const masteryScore = completing
              ? Math.min(95, node.masteryScore + completionDelta)
              : Math.max(0, node.masteryScore - previousDelta)
            nextNodes[nodeIndex] = {
              ...node,
              masteryScore,
              isWeak: masteryScore < 60,
              ...(completing ? { lastPracticedAt: now } : {}),
            }
          }
        }

        if (task.type === 'new_chapter' && completing && task.chapterId && nextNodes) {
          // 新课完成代表学习事实已发生；取消打卡保留已学状态，行为清晰且不会误删已学进度。
          nextNodes = nextNodes.map((node) =>
            node.chapterId === task.chapterId && !node.isLearned
              ? {
                  ...node,
                  isLearned: true,
                  masteryScore: 60,
                  isWeak: false,
                  lastPracticedAt: now,
                }
              : node,
          )
        }

        // 新课打卡同步推进“当前进度”，保证首页概览的进度与已学知识点数一致
        let nextProgressByKey = data.progressByKey ?? {}
        if (task.type === 'new_chapter' && completing && task.chapterId) {
          const chapters = getChapters(subjectId, direction)
          const targetChapter = chapters.find((chapter) => chapter.id === task.chapterId)
          const currentOrder =
            chapters.find(
              (chapter) => chapter.id === nextProgressByKey[key]?.currentChapterId,
            )?.order ?? 0
          if (targetChapter && targetChapter.order > currentOrder) {
            nextProgressByKey = {
              ...nextProgressByKey,
              [key]: {
                subjectId,
                direction,
                currentChapterId: task.chapterId,
                accountId: activeAccount.id,
                updatedAt: now,
              },
            }
          }
        }

        const updatedPlan: StudyPlan = {
          ...plan,
          tasks: plan.tasks.map((item) =>
            item.id === taskId
              ? {
                  ...item,
                  completed: completing,
                  ...((item.type === 'review' || item.type === 'practice') && item.knowledgeId
                    ? { masteryDeltaApplied: completing ? completionDelta : 0 }
                    : {}),
                }
              : item,
          ),
        }

        return {
          ...data,
          plansByKey: { ...(data.plansByKey ?? {}), [key]: updatedPlan },
          progressByKey: nextProgressByKey,
          ...(nextNodes
            ? { knowledgeByKey: { ...data.knowledgeByKey, [key]: nextNodes } }
            : {}),
        }
      })
    },
    [updateCurrentStudy, activeAccount.isGuest, activeAccount.id],
  )

  const applyQuizOutcome = useCallback(
    (
      subjectId: SubjectId,
      direction: EnglishDirection | undefined,
      knowledgeId: string,
      correct: boolean,
    ): number => {
      const key = progressKey(subjectId, direction)
      const baseNodes =
        currentStudy().knowledgeByKey[key] ??
        (activeAccount.isGuest
          ? getDemoMastery(subjectId, direction)
          : getAllKnowledge(subjectId, direction))
      const node = baseNodes.find((item) => item.id === knowledgeId)
      if (!node) return 0

      const delta = correct
        ? Math.max(0, Math.min(4, 95 - node.masteryScore))
        : -Math.max(0, Math.min(6, node.masteryScore - 15))
      if (delta === 0) return 0

      const now = new Date().toISOString()
      const nextNodes = baseNodes.map((item) => {
        if (item.id !== knowledgeId) return item
        const masteryScore = Math.max(0, Math.min(100, item.masteryScore + delta))
        return {
          ...item,
          isLearned: true,
          masteryScore,
          isWeak: masteryScore < 60,
          lastPracticedAt: now,
        }
      })

      updateCurrentStudy((data) => ({
        ...data,
        knowledgeByKey: { ...data.knowledgeByKey, [key]: nextNodes },
      }))
      return delta
    },
    [currentStudy, updateCurrentStudy, activeAccount.isGuest],
  )

  /* ---------- 错题本 ---------- */

  const getMistakes = useCallback(
    (subjectId?: SubjectId, direction?: EnglishDirection): MistakeRecord[] => {
      const list = currentStudy().mistakes ?? []
      return list
        .filter(
          (item) =>
            (!subjectId || item.subjectId === subjectId) &&
            (!direction || item.direction === direction),
        )
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    [currentStudy],
  )

  const addMistakeRecord = useCallback(
    async (
      record: MistakeRecord,
      imageDataUrl?: string,
      options: { skipPenalty?: boolean } = {},
    ) => {
      let imageKey = record.imageKey
      if (!imageKey && imageDataUrl) {
        imageKey = genId('img')
        await saveMediaImage(imageKey, activeAccount.id, imageDataUrl)
      }
      const skipPenalty = options.skipPenalty === true
      const penalty = 8
      const now = new Date().toISOString()
      updateCurrentStudy((data) => {
        const key = progressKey(record.subjectId, record.direction)
        // 模块 5 已在判分时扣过掌握度，这里只归档错题，避免二次扣分
        if (skipPenalty) {
          return {
            ...data,
            mistakes: [
              {
                ...record,
                accountId: activeAccount.id,
                imageKey,
                penaltyApplied: 0,
              },
              ...(data.mistakes ?? []),
            ],
          }
        }
        // 未初始化该学科画像时，先从内置大纲（游客则用示例画像）初始化，再对关联知识点扣分
        const baseNodes =
          data.knowledgeByKey[key] ??
          (activeAccount.isGuest
            ? getDemoMastery(record.subjectId, record.direction)
            : getAllKnowledge(record.subjectId, record.direction))
        const targetIds = new Set(record.knowledgeIds)
        const nextNodes = baseNodes.map((node) => {
          if (!targetIds.has(node.id)) return node
          const masteryScore = Math.max(15, node.masteryScore - penalty)
          return {
            ...node,
            isLearned: true,
            masteryScore,
            isWeak: masteryScore < 60,
            lastPracticedAt: now,
          }
        })
        return {
          ...data,
          knowledgeByKey: { ...data.knowledgeByKey, [key]: nextNodes },
          mistakes: [
            {
              ...record,
              accountId: activeAccount.id,
              imageKey,
              penaltyApplied: penalty,
            },
            ...(data.mistakes ?? []),
          ],
        }
      })
    },
    [updateCurrentStudy, activeAccount.id, activeAccount.isGuest],
  )

  const updateMistakeStatus = useCallback(
    (mistakeId: string, status: MistakeReviewStatus) => {
      const bonus = 6
      updateCurrentStudy((data) => {
        const mistakes = data.mistakes ?? []
        const target = mistakes.find((item) => item.id === mistakeId)
        if (!target || target.reviewStatus === status) return data

        const wasMastered = target.reviewStatus === 'mastered'
        const willMaster = status === 'mastered'
        const key = progressKey(target.subjectId, target.direction)
        let nodes = data.knowledgeByKey[key]
        let masteredBonusApplied = target.masteredBonusApplied
        let masteredDeltas = target.masteredDeltas

        if (nodes && target.knowledgeIds.length > 0) {
          const ids = new Set(target.knowledgeIds)
          const now = new Date().toISOString()
          if (willMaster && !wasMastered) {
            const deltas: Record<string, number> = {}
            nodes = nodes.map((node) => {
              if (!ids.has(node.id)) return node
              const delta = Math.max(0, Math.min(bonus, 95 - node.masteryScore))
              deltas[node.id] = delta
              const masteryScore = Math.min(95, node.masteryScore + delta)
              return {
                ...node,
                masteryScore,
                isWeak: masteryScore < 60,
                lastPracticedAt: now,
              }
            })
            masteredDeltas = deltas
            masteredBonusApplied = bonus
          } else if (!willMaster && wasMastered) {
            nodes = nodes.map((node) => {
              if (!ids.has(node.id)) return node
              const revert = masteredDeltas?.[node.id] ?? target.masteredBonusApplied ?? 0
              const masteryScore = Math.max(0, node.masteryScore - revert)
              return { ...node, masteryScore, isWeak: masteryScore < 60 }
            })
            masteredDeltas = undefined
            masteredBonusApplied = 0
          }
        }

        return {
          ...data,
          mistakes: mistakes.map((item) =>
            item.id === mistakeId
              ? { ...item, reviewStatus: status, masteredBonusApplied, masteredDeltas }
              : item,
          ),
          ...(nodes ? { knowledgeByKey: { ...data.knowledgeByKey, [key]: nodes } } : {}),
        }
      })
    },
    [updateCurrentStudy],
  )

  const deleteMistakeRecord = useCallback(
    async (mistakeId: string) => {
      const target = (currentStudy().mistakes ?? []).find((item) => item.id === mistakeId)
      updateCurrentStudy((data) => ({
        ...data,
        mistakes: (data.mistakes ?? []).filter((item) => item.id !== mistakeId),
      }))
      if (target?.imageKey) {
        await deleteMediaImage(target.imageKey)
      }
    },
    [updateCurrentStudy, currentStudy],
  )

  /* ---------- 课堂总结 ---------- */

  const getLectureNotes = useCallback(
    (subjectId?: SubjectId, direction?: EnglishDirection): LectureNote[] => {
      const list = currentStudy().lectureNotes ?? []
      return list
        .filter(
          (item) =>
            (!subjectId || item.subjectId === subjectId) &&
            (!direction || item.direction === direction),
        )
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    [currentStudy],
  )

  const addLectureNote = useCallback(
    (note: LectureNote) => {
      updateCurrentStudy((data) => ({
        ...data,
        lectureNotes: [{ ...note, accountId: activeAccount.id }, ...(data.lectureNotes ?? [])],
      }))
    },
    [updateCurrentStudy, activeAccount.id],
  )

  const deleteLectureNote = useCallback(
    (noteId: string) => {
      updateCurrentStudy((data) => ({
        ...data,
        lectureNotes: (data.lectureNotes ?? []).filter((item) => item.id !== noteId),
      }))
    },
    [updateCurrentStudy],
  )

  /* ---------- Supabase 云端同步 ---------- */

  /** 把云端快照应用到指定本地账号：恢复学习数据与缩略图，并保留本机加密 API Key */
  const applySnapshotToAccount = useCallback(
    async (accountId: string, snapshot: StudyArchiveSnapshot): Promise<void> => {
      // 先置标记，确保随后触发的防抖推送被判为“来自云端”而跳过
      isApplyingCloudRef.current = true
      await restoreThumbnailsToMediaDb(accountId, snapshot.thumbnails)
      const nextStudy: AccountStudyData = {
        ...snapshot.studyData,
        updatedAt: snapshot.updatedAt,
      }
      setStudyStore((prev) => ({ ...prev, [accountId]: nextStudy }))
      setStore((prev) => ({
        ...prev,
        accounts: prev.accounts.map((account) =>
          account.id === accountId
            ? {
                ...account,
                nickname: snapshot.profile.nickname,
                grade: snapshot.profile.grade,
                aiConfig: mergeAiPreferencesKeepKeys(account.aiConfig, snapshot.aiPreferences),
                studyUpdatedAt: snapshot.updatedAt,
                updatedAt: new Date().toISOString(),
              }
            : account,
        ),
      }))
      lastSyncedSignatureRef.current = `${snapshot.updatedAt}|${snapshot.profile.nickname}|${snapshot.profile.grade}`
    },
    [],
  )

  /**
   * 与云端同步指定账号。
   * - bidirectional：先拉取，云端更新则应用，否则推送本地；
   * - push：防抖自动推送，仅上传本地最新脱敏快照。
   */
  const syncWithAccount = useCallback(
    async (
      account: AccountProfile,
      user: CloudUser,
      mode: 'bidirectional' | 'push' = 'bidirectional',
    ): Promise<void> => {
      if (syncingRef.current) return
      syncingRef.current = true
      setCloudStatus('syncing')
      setCloudError(null)
      try {
        const localData = studyStoreRef.current[account.id]
        if (mode === 'bidirectional') {
          const remote = await pullCloudSnapshot(user.id)
          const hasLocalContent = Boolean(
            localData &&
              (Object.keys(localData.progressByKey).length > 0 ||
                Object.keys(localData.knowledgeByKey).length > 0 ||
                Object.keys(localData.plansByKey).length > 0 ||
                localData.mistakes.length > 0 ||
                localData.lectureNotes.length > 0),
          )
          const localUpdated = localData?.updatedAt ?? account.studyUpdatedAt ?? ''
          if (
            remote &&
            (!hasLocalContent || (localUpdated !== '' && remote.updatedAt > localUpdated))
          ) {
            await applySnapshotToAccount(account.id, remote.payload)
            setCloudStatus('synced')
            setLastSyncedAt(new Date().toISOString())
            return
          }
        }

        const snapshot = await buildSanitizedSnapshot(
          account,
          localData ?? createEmptyAccountStudyData(),
        )
        await pushCloudSnapshot(user.id, snapshot)
        lastSyncedSignatureRef.current = `${snapshot.updatedAt}|${account.nickname}|${account.grade}`
        if (!localData?.updatedAt) {
          setStudyStore((prev) => ({
            ...prev,
            [account.id]: {
              ...(prev[account.id] ?? createEmptyAccountStudyData()),
              updatedAt: snapshot.updatedAt,
            },
          }))
        }
        setStore((prev) => ({
          ...prev,
          accounts: prev.accounts.map((item) =>
            item.id === account.id ? { ...item, studyUpdatedAt: snapshot.updatedAt } : item,
          ),
        }))
        setCloudStatus('synced')
        setLastSyncedAt(new Date().toISOString())
      } catch (err) {
        setCloudStatus('error')
        setCloudError(err instanceof Error ? err.message : '云端同步失败，请稍后重试。')
      } finally {
        syncingRef.current = false
      }
    },
    [applySnapshotToAccount],
  )

  /**
   * 为云端账号定位本地学习账号：
   * 1. 已有绑定该云账号的本地账号 → 直接切换；
   * 2. 当前为未绑定云账号的个人账号 → 关联该账号；
   * 3. 当前为游客或已绑定其他云账号 → 新建独立本地学习账号，绝不污染游客演示数据。
   */
  const resolveCloudAccount = useCallback((user: CloudUser): AccountProfile => {
    const prev = storeRef.current
    const bound = prev.accounts.find((account) => account.cloudUserId === user.id)
    if (bound) {
      if (prev.activeAccountId !== bound.id) {
        setStore((state) => ({ ...state, activeAccountId: bound.id }))
      }
      return bound
    }

    const active = prev.accounts.find((account) => account.id === prev.activeAccountId)
    if (active && !active.isGuest && !active.cloudUserId) {
      const linked: AccountProfile = {
        ...active,
        cloudUserId: user.id,
        cloudEmail: user.email,
        updatedAt: new Date().toISOString(),
      }
      setStore((state) => ({
        ...state,
        accounts: state.accounts.map((account) => (account.id === active.id ? linked : account)),
      }))
      return linked
    }

    const nickname = user.email ? user.email.split('@')[0] : '我的学习账号'
    const created: AccountProfile = {
      ...createAccount(nickname, active?.grade ?? 'undergrad_2'),
      cloudUserId: user.id,
      cloudEmail: user.email,
    }
    setStore((state) => ({
      activeAccountId: created.id,
      accounts: [...state.accounts, created],
    }))
    return created
  }, [])

  const cloudSignIn = useCallback(
    async (email: string, password: string) => {
      const user = await signInCloud(email, password)
      cloudUserRef.current = user
      setCloudUser(user)
      const account = resolveCloudAccount(user)
      await syncWithAccount(account, user)
    },
    [resolveCloudAccount, syncWithAccount],
  )

  const cloudSignUp = useCallback(
    async (email: string, password: string) => {
      const result = await signUpCloud(email, password)
      if (!result.needsEmailConfirm && result.user) {
        const sessionUser = (await getCloudSession()) ?? result.user
        cloudUserRef.current = sessionUser
        setCloudUser(sessionUser)
        const account = resolveCloudAccount(sessionUser)
        await syncWithAccount(account, sessionUser)
      }
      return { needsEmailConfirm: result.needsEmailConfirm }
    },
    [resolveCloudAccount, syncWithAccount],
  )

  const cloudSignOut = useCallback(async () => {
    await signOutCloud()
    cloudUserRef.current = null
    setCloudUser(null)
    setCloudStatus('local')
    setLastSyncedAt(null)
    setCloudError(null)
    lastSyncedSignatureRef.current = ''
  }, [])

  const syncNow = useCallback(async () => {
    const user = cloudUserRef.current
    if (!user) return
    const account = storeRef.current.accounts.find((item) => item.cloudUserId === user.id)
    if (!account) return
    await syncWithAccount(account, user)
  }, [syncWithAccount])

  const refreshSupabaseConfig = useCallback(() => {
    setCloudConfigured(isSupabaseConfigured())
  }, [])

  const exportStudyArchive = useCallback(async (): Promise<StudyArchiveSnapshot> => {
    const currentStore = storeRef.current
    const account =
      currentStore.accounts.find((item) => item.id === currentStore.activeAccountId) ??
      activeAccount
    const data = studyStoreRef.current[account.id] ?? createEmptyAccountStudyData()
    return buildSanitizedSnapshot(account, data)
  }, [activeAccount])

  const importStudyArchive = useCallback(
    async (file: File): Promise<{ summary: string }> => {
      let parsed: unknown
      try {
        parsed = JSON.parse(await file.text())
      } catch {
        throw new Error('文件不是合法的 JSON，请选择本应用导出的 .studyflow.json 学习档案。')
      }
      const snapshot = validateSnapshot(parsed)

      const currentStore = storeRef.current
      const account =
        currentStore.accounts.find((item) => item.id === currentStore.activeAccountId) ??
        activeAccount
      const thumbnailCount = Object.keys(snapshot.thumbnails).length
      await restoreThumbnailsToMediaDb(account.id, snapshot.thumbnails)

      const nextStudy: AccountStudyData = {
        ...snapshot.studyData,
        updatedAt: new Date().toISOString(),
      }
      setStudyStore((prev) => ({ ...prev, [account.id]: nextStudy }))
      setStore((prev) => ({
        ...prev,
        accounts: prev.accounts.map((item) =>
          item.id === account.id
            ? {
                ...item,
                // 游客账号保留演示昵称与年级，只恢复学习数据与模型偏好
                nickname: item.isGuest ? item.nickname : snapshot.profile.nickname,
                grade: item.isGuest ? item.grade : snapshot.profile.grade,
                aiConfig: mergeAiPreferencesKeepKeys(item.aiConfig, snapshot.aiPreferences),
                studyUpdatedAt: nextStudy.updatedAt,
                updatedAt: new Date().toISOString(),
              }
            : item,
        ),
      }))
      // 清空签名，允许自动推送到云端（若已登录）
      lastSyncedSignatureRef.current = ''

      const summary = `已恢复 ${Object.keys(snapshot.studyData.progressByKey).length} 个学科进度、${Object.keys(snapshot.studyData.plansByKey).length} 份课表、${snapshot.studyData.mistakes.length} 道错题、${snapshot.studyData.lectureNotes.length} 条课堂总结${thumbnailCount ? `，并补回 ${thumbnailCount} 张错题缩略图` : ''}；本机已保存的模型 API Key 完好保留。`
      return { summary }
    },
    [activeAccount],
  )

  /** 已登录时：学习数据或昵称 / 年级实质变化后 1.5 秒防抖自动推送 */
  useEffect(() => {
    if (!cloudUser) return
    if (isApplyingCloudRef.current) {
      // 刚应用云端快照：消费标记并跳过本次推送，杜绝死循环
      isApplyingCloudRef.current = false
      return
    }
    const account = store.accounts.find((item) => item.id === store.activeAccountId)
    if (!account || account.cloudUserId !== cloudUser.id) return
    const data = studyStore[account.id]
    if (accountSyncSignature(account, data) === lastSyncedSignatureRef.current) return
    if (syncingRef.current) return

    const timer = setTimeout(() => {
      const latestAccount =
        storeRef.current.accounts.find((item) => item.id === account.id) ?? account
      void syncWithAccount(latestAccount, cloudUser, 'push')
    }, 1500)
    return () => clearTimeout(timer)
  }, [studyStore, store.accounts, store.activeAccountId, cloudUser, syncWithAccount])

  /** 刷新页面后恢复已有的云端会话并自动同步 */
  useEffect(() => {
    if (!isSupabaseConfigured()) return
    let cancelled = false
    void (async () => {
      const user = await getCloudSession()
      if (!user || cancelled) return
      cloudUserRef.current = user
      setCloudUser(user)
      const account = resolveCloudAccount(user)
      await syncWithAccount(account, user)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const value = useMemo<AppContextValue>(
    () => ({
      activeAccount,
      accounts: store.accounts,
      setActiveAccount,
      createNewAccount,
      deleteAccount,
      updateActiveAccount,
      updateActiveAIConfig,
      getProgress,
      saveProgress,
      getKnowledgeNodes,
      saveDiagnosticResult,
      getLatestDiagnostic,
      getStudyPlan,
      saveStudyPlan,
      toggleStudyTask,
      applyQuizOutcome,
      getMistakes,
      addMistakeRecord,
      updateMistakeStatus,
      deleteMistakeRecord,
      getLectureNotes,
      addLectureNote,
      deleteLectureNote,
      cloudConfigured,
      cloudUser,
      cloudStatus,
      lastSyncedAt,
      cloudError,
      cloudSignIn,
      cloudSignUp,
      cloudSignOut,
      syncNow,
      refreshSupabaseConfig,
      exportStudyArchive,
      importStudyArchive,
    }),
    [
      activeAccount,
      store.accounts,
      setActiveAccount,
      createNewAccount,
      deleteAccount,
      updateActiveAccount,
      updateActiveAIConfig,
      getProgress,
      saveProgress,
      getKnowledgeNodes,
      saveDiagnosticResult,
      getLatestDiagnostic,
      getStudyPlan,
      saveStudyPlan,
      toggleStudyTask,
      applyQuizOutcome,
      getMistakes,
      addMistakeRecord,
      updateMistakeStatus,
      deleteMistakeRecord,
      getLectureNotes,
      addLectureNote,
      deleteLectureNote,
      cloudConfigured,
      cloudUser,
      cloudStatus,
      lastSyncedAt,
      cloudError,
      cloudSignIn,
      cloudSignUp,
      cloudSignOut,
      syncNow,
      refreshSupabaseConfig,
      exportStudyArchive,
      importStudyArchive,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp 必须在 AppProvider 内使用')
  return ctx
}
