import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { createAccount, createGuestAccount } from '@/data/defaults'
import { getAllKnowledge, progressKey } from '@/data/curriculum'
import { getDemoMastery, getDemoStudyPlan } from '@/data/demo'
import {
  loadAccountStore,
  loadStudyStore,
  saveAccountStore,
  saveStudyStore,
} from '@/lib/storage'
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
}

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

export function AppProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<AccountStore>(() => ensureGuest(loadAccountStore()))
  const [studyStore, setStudyStore] = useState<StudyDataStore>(() => loadStudyStore())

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

  /** 以不可变方式更新当前账号的学习状态 */
  const updateCurrentStudy = useCallback(
    (mutator: (data: AccountStudyData) => AccountStudyData) => {
      setStudyStore((prev) => {
        const cur = prev[activeAccount.id] ?? createEmptyAccountStudyData()
        return { ...prev, [activeAccount.id]: mutator(cur) }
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
          ...(nextNodes
            ? { knowledgeByKey: { ...data.knowledgeByKey, [key]: nextNodes } }
            : {}),
        }
      })
    },
    [updateCurrentStudy, activeAccount.isGuest],
  )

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
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp 必须在 AppProvider 内使用')
  return ctx
}
