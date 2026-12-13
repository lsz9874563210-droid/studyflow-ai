import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createAccount, createGuestAccount, genId } from '@/data/defaults'
import { getAllKnowledge, getChapters, progressKey } from '@/data/curriculum'
import {
  buildSevenDayDemoStudyData,
  DEMO_PROFILE_NICKNAME,
  ensureDemoStudyData,
  getDemoAttempts,
  getDemoMastery,
  getDemoStudyPlan,
} from '@/data/demo'
import { getPublicQuotaSnapshot } from '@/lib/publicQuota'
import {
  loadAccountStore,
  loadDiagnosticDrafts,
  loadPendingJobs,
  loadQuizDraft,
  loadQuizDrafts,
  loadStudyStore,
  pendingJobKey,
  recoverInterruptedJobs,
  removeAccountDrafts,
  removeDiagnosticDraft,
  removeQuizDraft,
  saveAccountStore,
  saveDiagnosticDraft,
  savePendingJobs,
  saveQuizDraft,
  saveStudyStore,
  subjectKeyOf,
} from '@/lib/storage'
import type {
  ActiveDiagnosticDraft,
  ActiveQuizDraft,
  DiagnosticDraftStore,
  PendingAIJob,
  PendingJobStore,
  QuizDraftStore,
} from '@/lib/storage'
import { deleteAccountMedia, deleteMediaImage, saveMediaImage } from '@/lib/mediaDb'
import { recomputeKnowledgeNodes } from '@/lib/mastery'
import { resolveLearnedKnowledgeIds } from '@/lib/diagnostic'
import { isSupabaseConfigured } from '@/lib/supabase'
import {
  buildSanitizedSnapshot,
  mergeAiPreferencesKeepKeys,
  normalizeEvidence,
  restoreThumbnailsToMediaDb,
  validateSnapshot,
} from '@/lib/snapshot'
import type { StudyArchiveSnapshot } from '@/lib/snapshot'
import {
  generateAdaptiveQuiz,
  generateDiagnosticQuiz,
  isChoiceQuestionConsistent,
} from '@/services/aiClient'
import type { AdaptiveQuizParams } from '@/services/aiClient'
import { QUIZ_DIFFICULTY_LABELS, QUIZ_MODE_LABELS } from '@/types/study'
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
  QuizQuestion,
  StudyPlan,
  SubjectId,
} from '@/types/study'
import type { StudyDataStore } from '@/lib/storage'
import { AppContext } from './appContext'
import type {
  AdaptiveQuizStartRequest,
  AppContextValue,
  CloudSyncStatus,
  DiagnosticStartRequest,
} from './appContext'

/** 校验 AI 返回题目结构：题干与解析非空、选择题选项与正确项下标合法 */
function isValidQuizQuestion(question: QuizQuestion): boolean {
  if (!question?.stem?.trim() || !question?.explanation?.trim()) return false
  if (!question.knowledgeId) return false
  if (question.type === 'choice') {
    const options = question.options ?? []
    if (options.length < 2) return false
    const answerIndex = Number(question.referenceAnswer)
    if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) {
      return false
    }
    // 重复选项 / 解析与答案冲突的坏题直接拒收
    if (!isChoiceQuestionConsistent(options, answerIndex, question.explanation)) return false
  }
  return true
}

/** 生成任务的中文摘要，便于恢复提示里说明上次在做什么 */
function jobSummary(params: AdaptiveQuizParams): string {
  return `${params.subjectLabel} · ${QUIZ_MODE_LABELS[params.mode]} · ${
    QUIZ_DIFFICULTY_LABELS[params.difficulty]
  }`
}

function ensureGuest(store: AccountStore | null): AccountStore {
  const accounts = store?.accounts ?? []
  const hasGuest = accounts.some((a) => a.id === 'guest')
  const finalAccounts = hasGuest ? accounts : [createGuestAccount(), ...accounts]
  // 游客空间即 7 天示例学习档案：统一昵称与学段，确保评委看到一致身份
  const normalizedAccounts = finalAccounts.map((account) =>
    account.id === 'guest'
      ? { ...account, nickname: DEMO_PROFILE_NICKNAME, grade: 'undergrad_1' as const }
      : account,
  )
  const activeId =
    store?.activeAccountId && finalAccounts.some((a) => a.id === store.activeAccountId)
      ? store.activeAccountId
      : 'guest'
  return { activeAccountId: activeId, accounts: normalizedAccounts }
}

/** 云端同步变更签名：仅学习数据更新时间与昵称 / 年级变化才触发推送 */
function accountSyncSignature(account: AccountProfile, data: AccountStudyData | undefined): string {
  return `${data?.updatedAt ?? ''}|${account.nickname}|${account.grade}`
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<AccountStore>(() => ensureGuest(loadAccountStore()))
  const [studyStore, setStudyStore] = useState<StudyDataStore>(() =>
    ensureDemoStudyData(loadStudyStore()),
  )

  /* ---------- 云端同步状态 ---------- */
  const [cloudConfigured, setCloudConfigured] = useState<boolean>(() => isSupabaseConfigured())
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null)
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('local')
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null)
  const [cloudError, setCloudError] = useState<string | null>(null)

  /* ---------- 进行中草稿、后台任务与专注模式 ---------- */
  const [quizDrafts, setQuizDrafts] = useState<QuizDraftStore>(() => loadQuizDrafts())
  const [diagnosticDrafts, setDiagnosticDrafts] = useState<DiagnosticDraftStore>(() =>
    loadDiagnosticDrafts(),
  )
  const [pendingJobs, setPendingJobs] = useState<PendingJobStore>(() => recoverInterruptedJobs())
  const [quizFocusMode, setQuizFocusMode] = useState(false)
  /** 幂等计分去重索引：accountId::attemptId */
  const attemptsIndexRef = useRef<Set<string>>(new Set())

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

  /* 账号切换、云端恢复或状态刷新后重建幂等去重索引 */
  useEffect(() => {
    const index = new Set<string>()
    for (const [accountId, data] of Object.entries(studyStore)) {
      for (const attempt of data.attempts ?? []) {
        index.add(`${accountId}::${attempt.attemptId}`)
      }
    }
    attemptsIndexRef.current = index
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
    // 清理该账号的草稿与残留生成任务，避免切换账号后串题
    removeAccountDrafts(id)
    setQuizDrafts(loadQuizDrafts())
    setDiagnosticDrafts(loadDiagnosticDrafts())
    setPendingJobs(loadPendingJobs())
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
        const now = new Date().toISOString()
        // V1.2：保存进度后立刻同步 knowledgeByKey 各节点的 isLearned，
        // 并保留已有 attempts 派生的掌握度不丢失（无节点时不创建，避免覆盖游客演示基线）。
        let knowledgeByKey = data.knowledgeByKey
        const existingNodes = data.knowledgeByKey[key]
        if (existingNodes) {
          const learnedSet = new Set(
            resolveLearnedKnowledgeIds(progress.subjectId, progress.direction, progress),
          )
          const synced = existingNodes.map((node) => ({
            ...node,
            isLearned: learnedSet.has(node.id),
          }))
          const scopedAttempts = (data.attempts ?? []).filter(
            (item) =>
              item.subjectId === progress.subjectId &&
              (item.direction ?? undefined) === (progress.direction ?? undefined),
          )
          knowledgeByKey = {
            ...data.knowledgeByKey,
            [key]: recomputeKnowledgeNodes(synced, scopedAttempts),
          }
        }
        return {
          ...data,
          progressByKey: {
            ...data.progressByKey,
            [key]: {
              ...progress,
              accountId: activeAccount.id,
              updatedAt: now,
            },
          },
          knowledgeByKey,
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
    (result: DiagnosticResult, updatedNodes: KnowledgeNode[], attempts: AttemptRecord[] = []) => {
      updateCurrentStudy((data) => {
        const key = progressKey(result.survey.subjectId, result.survey.direction)
        // 保留最近 10 次摸底记录（最新在前）
        const diagnostics = [result, ...data.diagnostics].slice(0, 10)
        const existingAttempts = data.attempts ?? []
        const knownIds = new Set(existingAttempts.map((item) => item.attemptId))
        const nextAttempts = [
          ...existingAttempts,
          ...attempts.filter((item) => !knownIds.has(item.attemptId)),
        ]
        return {
          ...data,
          knowledgeByKey: { ...data.knowledgeByKey, [key]: updatedNodes },
          diagnostics,
          attempts: nextAttempts,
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

  const patchStudyPlan = useCallback(
    (
      subjectId: SubjectId,
      direction: EnglishDirection | undefined,
      patch: Partial<StudyPlan>,
    ) => {
      updateCurrentStudy((data) => {
        const key = progressKey(subjectId, direction)
        const plan = data.plansByKey?.[key]
        if (!plan) return data
        return {
          ...data,
          plansByKey: {
            ...(data.plansByKey ?? {}),
            [key]: { ...plan, ...patch },
          },
        }
      })
    },
    [updateCurrentStudy],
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
            // V1.1：掌握度只由作答证据派生，打卡仅记录学习动作，不再直接加减分数
            nextNodes[nodeIndex] = {
              ...nextNodes[nodeIndex],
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

  /* ---------- 五态掌握度：幂等作答证据 ---------- */

  const getAttempts = useCallback(
    (subjectId: SubjectId, direction?: EnglishDirection): AttemptRecord[] => {
      return (currentStudy().attempts ?? []).filter(
        (attempt) =>
          attempt.subjectId === subjectId &&
          (attempt.direction ?? undefined) === (direction ?? undefined),
      )
    },
    [currentStudy],
  )

  const recordAttempt = useCallback(
    (attempt: AttemptRecord): { added: boolean; node: KnowledgeNode | null } => {
      const accountId = storeRef.current.activeAccountId
      const dedupeKey = `${accountId}::${attempt.attemptId}`
      if (attemptsIndexRef.current.has(dedupeKey)) return { added: false, node: null }

      const data = studyStoreRef.current[accountId] ?? createEmptyAccountStudyData()
      if ((data.attempts ?? []).some((item) => item.attemptId === attempt.attemptId)) {
        attemptsIndexRef.current.add(dedupeKey)
        return { added: false, node: null }
      }
      attemptsIndexRef.current.add(dedupeKey)

      const account = storeRef.current.accounts.find((item) => item.id === accountId)
      const key = progressKey(attempt.subjectId, attempt.direction)
      // 游客首次在该学科作答：合并该学科演示证据作为基线，避免把演示熟练点刷回 evaluating
      const subjectEvidenceOf = (list: AttemptRecord[]) =>
        list.some(
          (item) =>
            item.subjectId === attempt.subjectId &&
            (item.direction ?? undefined) === (attempt.direction ?? undefined),
        )
      const baselineAttempts =
        account?.isGuest && !subjectEvidenceOf(data.attempts ?? [])
          ? [...getDemoAttempts(attempt.subjectId, attempt.direction), ...(data.attempts ?? [])]
          : (data.attempts ?? [])
      const baseNodes =
        data.knowledgeByKey[key] ??
        (account?.isGuest
          ? getDemoMastery(attempt.subjectId, attempt.direction)
          : getAllKnowledge(attempt.subjectId, attempt.direction))
      const markedNodes = baseNodes.map((node) =>
        node.id === attempt.knowledgeId ? { ...node, isLearned: true } : node,
      )
      const nextAttempts = [...baselineAttempts, attempt]
      const nodes = recomputeKnowledgeNodes(markedNodes, nextAttempts)
      const node = nodes.find((item) => item.id === attempt.knowledgeId) ?? null
      const now = new Date().toISOString()

      setStudyStore((prev) => {
        const current = prev[accountId] ?? createEmptyAccountStudyData()
        const currentAttempts = current.attempts ?? []
        if (currentAttempts.some((item) => item.attemptId === attempt.attemptId)) return prev
        const curBaseline =
          account?.isGuest && !subjectEvidenceOf(currentAttempts)
            ? [...getDemoAttempts(attempt.subjectId, attempt.direction), ...currentAttempts]
            : currentAttempts
        const currentNodes = current.knowledgeByKey[key] ?? markedNodes
        // 同步把本题知识点标为已学，保证进度与掌握度一致（修复：currentNodes 分支同样标记）
        const markedCurrentNodes = currentNodes.map((node) =>
          node.id === attempt.knowledgeId ? { ...node, isLearned: true } : node,
        )
        return {
          ...prev,
          [accountId]: {
            ...current,
            attempts: [...curBaseline, attempt],
            knowledgeByKey: {
              ...current.knowledgeByKey,
              [key]: recomputeKnowledgeNodes(markedCurrentNodes, [...curBaseline, attempt]),
            },
            updatedAt: now,
          },
        }
      })
      return { added: true, node }
    },
    [],
  )

  /** 兼容旧签名：内部转发到带唯一 attemptId 的幂等计分逻辑 */
  const applyQuizOutcome = useCallback(
    (
      subjectId: SubjectId,
      direction: EnglishDirection | undefined,
      knowledgeId: string,
      correct: boolean,
    ): number => {
      const before =
        getKnowledgeNodes(subjectId, direction).find((item) => item.id === knowledgeId)
          ?.masteryScore ?? 0
      const result = recordAttempt({
        attemptId: genId('attempt'),
        subjectId,
        direction,
        knowledgeId,
        difficulty: 'intermediate',
        correct,
        usedHint: false,
        source: 'quiz',
        createdAt: new Date().toISOString(),
      })
      if (!result.added || !result.node) return 0
      return result.node.masteryScore - before
    },
    [recordAttempt, getKnowledgeNodes],
  )

  /**
   * 标记 / 撤销某次作答为争议题：
   * - 标记后该次作答立即从掌握度统计中排除，并基于该学科全部有效证据重算知识点；
   * - 撤销后恢复计入，同样全量重算，绝不只改局部字段。
   */
  const markAttemptDisputed = useCallback(
    (
      attemptId: string,
      reason: DisputeReason,
      restore = false,
    ): { updated: boolean; node: KnowledgeNode | null } => {
      const accountId = storeRef.current.activeAccountId
      const data = studyStoreRef.current[accountId] ?? createEmptyAccountStudyData()
      const target = (data.attempts ?? []).find((item) => item.attemptId === attemptId)
      if (!target) return { updated: false, node: null }

      const key = progressKey(target.subjectId, target.direction)
      const now = new Date().toISOString()
      const nextAttempts = (data.attempts ?? []).map((item) =>
        item.attemptId === attemptId
          ? restore
            ? {
                ...item,
                disputed: undefined,
                disputeReason: undefined,
                disputedAt: undefined,
              }
            : { ...item, disputed: true, disputeReason: reason, disputedAt: now }
          : item,
      )
      const account = storeRef.current.accounts.find((item) => item.id === accountId)
      const baseNodes =
        data.knowledgeByKey[key] ??
        (account?.isGuest
          ? getDemoMastery(target.subjectId, target.direction)
          : getAllKnowledge(target.subjectId, target.direction))
      const nodes = recomputeKnowledgeNodes(baseNodes, nextAttempts, { now: new Date(now) })
      const node = nodes.find((item) => item.id === target.knowledgeId) ?? null

      setStudyStore((prev) => {
        const current = prev[accountId] ?? createEmptyAccountStudyData()
        const currentAttempts = (current.attempts ?? []).map((item) =>
          item.attemptId === attemptId
            ? restore
              ? {
                  ...item,
                  disputed: undefined,
                  disputeReason: undefined,
                  disputedAt: undefined,
                }
              : { ...item, disputed: true, disputeReason: reason, disputedAt: now }
            : item,
        )
        const currentBaseNodes = current.knowledgeByKey[key] ?? baseNodes
        return {
          ...prev,
          [accountId]: {
            ...current,
            attempts: currentAttempts,
            knowledgeByKey: {
              ...current.knowledgeByKey,
              [key]: recomputeKnowledgeNodes(currentBaseNodes, currentAttempts, {
                now: new Date(now),
              }),
            },
            updatedAt: now,
          },
        }
      })

      // 同步本地练习草稿中的争议状态，刷新页面后仍能正确展示
      const drafts = loadQuizDrafts()
      let changed = false
      for (const draft of Object.values(drafts)) {
        for (const [questionId, mappedAttemptId] of Object.entries(draft.attemptIds)) {
          if (mappedAttemptId !== attemptId) continue
          const state = draft.states[questionId] ?? {}
          draft.states[questionId] = restore
            ? { ...state, disputed: undefined, disputeReason: undefined }
            : { ...state, disputed: true, disputeReason: reason }
          changed = true
        }
      }
      if (changed) {
        for (const draft of Object.values(drafts)) saveQuizDraft(draft)
        setQuizDrafts(loadQuizDrafts())
      }

      return { updated: true, node }
    },
    [],
  )

  /** 一键重置 7 天示例学习档案为干净初始状态（供评委多轮演示） */
  const resetDemoProfile = useCallback(() => {
    removeAccountDrafts('guest')
    setQuizDrafts(loadQuizDrafts())
    setDiagnosticDrafts(loadDiagnosticDrafts())
    setPendingJobs(loadPendingJobs())
    setStudyStore((prev) => ({ ...prev, guest: buildSevenDayDemoStudyData() }))
    setStore((prev) => ({ ...prev, activeAccountId: 'guest' }))
  }, [])

  /* ---------- 进行中草稿与后台生成任务 ---------- */

  const saveQuizDraftState = useCallback((draft: ActiveQuizDraft) => {
    saveQuizDraft(draft)
    setQuizDrafts(loadQuizDrafts())
  }, [])

  const clearQuizDraft = useCallback(
    async (subjectId: SubjectId, direction?: EnglishDirection) => {
      const accountId = storeRef.current.activeAccountId
      const draft = loadQuizDraft(accountId, subjectKeyOf(subjectId, direction))
      removeQuizDraft(accountId, subjectId, direction)
      setQuizDrafts(loadQuizDrafts())
      if (!draft) return
      const kept = new Set(
        (studyStoreRef.current[accountId]?.mistakes ?? [])
          .map((item) => item.imageKey)
          .filter((item): item is string => Boolean(item)),
      )
      for (const state of Object.values(draft.states)) {
        if (state.mediaKey && !kept.has(state.mediaKey)) {
          await deleteMediaImage(state.mediaKey)
        }
      }
    },
    [],
  )

  const getQuizDraft = useCallback(
    (subjectId: SubjectId, direction?: EnglishDirection): ActiveQuizDraft | null => {
      return quizDrafts[`${activeAccount.id}::${subjectKeyOf(subjectId, direction)}`] ?? null
    },
    [quizDrafts, activeAccount.id],
  )

  const saveDiagnosticDraftState = useCallback((draft: ActiveDiagnosticDraft) => {
    saveDiagnosticDraft(draft)
    setDiagnosticDrafts(loadDiagnosticDrafts())
  }, [])

  const clearDiagnosticDraft = useCallback(
    (subjectId: SubjectId, direction?: EnglishDirection) => {
      const accountId = storeRef.current.activeAccountId
      removeDiagnosticDraft(accountId, subjectId, direction)
      setDiagnosticDrafts(loadDiagnosticDrafts())
    },
    [],
  )

  const getDiagnosticDraft = useCallback(
    (subjectId: SubjectId, direction?: EnglishDirection): ActiveDiagnosticDraft | null => {
      return (
        diagnosticDrafts[`${activeAccount.id}::${subjectKeyOf(subjectId, direction)}`] ?? null
      )
    },
    [diagnosticDrafts, activeAccount.id],
  )

  const getPendingJob = useCallback(
    (
      kind: 'quiz' | 'diagnostic',
      subjectId: SubjectId,
      direction?: EnglishDirection,
    ): PendingAIJob | null => {
      const key = pendingJobKey(activeAccount.id, subjectKeyOf(subjectId, direction), kind)
      const job = pendingJobs[key]
      return job && job.kind === kind ? job : null
    },
    [pendingJobs, activeAccount.id],
  )

  const dismissPendingJob = useCallback(
    (kind: 'quiz' | 'diagnostic', subjectId: SubjectId, direction?: EnglishDirection) => {
      const key = pendingJobKey(
        storeRef.current.activeAccountId,
        subjectKeyOf(subjectId, direction),
        kind,
      )
      const store = loadPendingJobs()
      delete store[key]
      savePendingJobs(store)
      setPendingJobs(store)
    },
    [],
  )

  const startAdaptiveQuiz = useCallback(
    async (request: AdaptiveQuizStartRequest) => {
      const account =
        storeRef.current.accounts.find((item) => item.id === storeRef.current.activeAccountId) ??
        activeAccount
      const { params, chapterId } = request
      const subjectKey = subjectKeyOf(params.subjectId, params.direction)

      // V1.2 模块 E：间隔复习优先零额度复用历史题。目标知识点已有足够历史题时，
      // 直接复用重做，不调用 AI，避免重复消耗额度；不足时再走正常出题流程。
      const presetTotal =
        params.typePreset === 'choice' ? 4 : params.typePreset === 'subjective' ? 2 : 3
      const targetIds = new Set((params.targets ?? []).map((t) => t.id))
      const reusedHistory: QuizQuestion[] = []
      const seenStems = new Set<string>()
      for (const record of currentStudy().quizHistory ?? []) {
        if (
          record.subjectId !== params.subjectId ||
          (record.direction ?? null) !== (params.direction ?? null)
        ) {
          continue
        }
        for (const question of record.questions) {
          if (targetIds.size > 0 && !targetIds.has(question.knowledgeId)) continue
          if (seenStems.has(question.stem)) continue
          seenStems.add(question.stem)
          reusedHistory.push(question)
          if (reusedHistory.length >= presetTotal) break
        }
        if (reusedHistory.length >= presetTotal) break
      }
      if (reusedHistory.length >= presetTotal) {
        const draft: ActiveQuizDraft = {
          accountId: account.id,
          subjectId: params.subjectId,
          direction: params.direction,
          config: {
            mode: params.mode,
            difficulty: params.difficulty,
            typePreset: params.typePreset,
            chapterId,
          },
          questions: reusedHistory.slice(0, presetTotal),
          currentIndex: 0,
          states: {},
          attemptIds: {},
          source: 'reuse',
          notice: `已复用你做过的 ${presetTotal} 道题（0 额度），重做一遍巩固间隔复习，完成后掌握度照常联动。`,
          updatedAt: new Date().toISOString(),
        }
        saveQuizDraft(draft)
        setQuizDrafts(loadQuizDrafts())
        return
      }

      const jobKey = pendingJobKey(account.id, subjectKey, 'quiz')
      const job: PendingAIJob = {
        jobId: genId('job'),
        kind: 'quiz',
        accountId: account.id,
        subjectKey,
        paramsSummary: jobSummary(params),
        startedAt: new Date().toISOString(),
        status: 'running',
      }
      const runningStore = { ...loadPendingJobs(), [jobKey]: job }
      savePendingJobs(runningStore)
      setPendingJobs(runningStore)

      try {
        const result = await generateAdaptiveQuiz(params, account.aiConfig.deepseek)
        if (result.questions.length === 0) {
          throw new Error('AI 未返回可用题目，请稍后重试或换一个章节。')
        }
        const invalid = result.questions.filter((question) => !isValidQuizQuestion(question))
        if (invalid.length > 0) {
          throw new Error('AI 返回的题目结构不完整，已放弃本次结果，请重新出题。')
        }
        const notice =
          result.source === 'demo' && result.fallbackReason
            ? `实时出题未成功（${result.fallbackReason}），已回退演示题库；可到设置页测试连通性或配置个人 AI 服务后重试。`
            : result.source === 'demo'
              ? '本次使用演示题库出题，完成练习后掌握度会立即联动。'
              : result.source === 'public'
                ? getPublicQuotaSnapshot().passcodeUnlocked
                  ? '本组题目已生成（通行码已解锁 · 不消耗公共额度），选择题即时核对，主观题导出手写图后逐行批改。'
                  : '本组题目已生成（本次消耗 1 次公共免费体验额度），选择题即时核对，主观题导出手写图后逐行批改。'
                : '本组题目已生成，选择题即时核对，主观题导出手写图后逐行批改。'
        const draft: ActiveQuizDraft = {
          accountId: account.id,
          subjectId: params.subjectId,
          direction: params.direction,
          config: {
            mode: params.mode,
            difficulty: params.difficulty,
            typePreset: params.typePreset,
            chapterId,
          },
          questions: result.questions,
          currentIndex: 0,
          states: {},
          attemptIds: {},
          source: result.source,
          notice,
          updatedAt: new Date().toISOString(),
        }
        saveQuizDraft(draft)
        setQuizDrafts(loadQuizDrafts())

        const doneStore = loadPendingJobs()
        delete doneStore[jobKey]
        savePendingJobs(doneStore)
        setPendingJobs(doneStore)
      } catch (err) {
        const failed: PendingAIJob = {
          ...job,
          status: 'failed',
          errorMessage: err instanceof Error ? err.message : '出题失败，请稍后重试。',
        }
        const failedStore = { ...loadPendingJobs(), [jobKey]: failed }
        savePendingJobs(failedStore)
        setPendingJobs(failedStore)
      }
    },
    [activeAccount, currentStudy],
  )

  const startDiagnosticQuiz = useCallback(
    async (request: DiagnosticStartRequest) => {
      const account =
        storeRef.current.accounts.find((item) => item.id === storeRef.current.activeAccountId) ??
        activeAccount
      const { params, currentChapterId, survey } = request
      const subjectKey = subjectKeyOf(params.subjectId, params.direction)
      const jobKey = pendingJobKey(account.id, subjectKey, 'diagnostic')
      const job: PendingAIJob = {
        jobId: genId('job'),
        kind: 'diagnostic',
        accountId: account.id,
        subjectKey,
        paramsSummary: `测测水平 · ${params.subjectLabel}`,
        startedAt: new Date().toISOString(),
        status: 'running',
      }
      const runningStore = { ...loadPendingJobs(), [jobKey]: job }
      savePendingJobs(runningStore)
      setPendingJobs(runningStore)

      try {
        const result = await generateDiagnosticQuiz(params, account.aiConfig.deepseek)
        if (result.questions.length === 0) {
          throw new Error('AI 未返回可用题目，请稍后重试。')
        }
        const draft: ActiveDiagnosticDraft = {
          accountId: account.id,
          subjectId: params.subjectId,
          direction: params.direction,
          step: 4,
          survey,
          currentChapterId,
          questions: result.questions,
          source: result.source,
          fallbackReason: result.fallbackReason ?? null,
          updatedAt: new Date().toISOString(),
        }
        saveDiagnosticDraft(draft)
        setDiagnosticDrafts(loadDiagnosticDrafts())

        const doneStore = loadPendingJobs()
        delete doneStore[jobKey]
        savePendingJobs(doneStore)
        setPendingJobs(doneStore)
      } catch (err) {
        const failed: PendingAIJob = {
          ...job,
          status: 'failed',
          errorMessage: err instanceof Error ? err.message : '出题失败，请稍后重试。',
        }
        const failedStore = { ...loadPendingJobs(), [jobKey]: failed }
        savePendingJobs(failedStore)
        setPendingJobs(failedStore)
      }
    },
    [activeAccount],
  )

  /* ---------- 历史练习记录 ---------- */

  const getQuizHistory = useCallback(
    (subjectId?: SubjectId, direction?: EnglishDirection): QuizHistoryRecord[] => {
      return (currentStudy().quizHistory ?? []).filter(
        (record) =>
          (!subjectId || record.subjectId === subjectId) &&
          (!direction || (record.direction ?? undefined) === direction),
      )
    },
    [currentStudy],
  )

  const addQuizHistory = useCallback(
    (record: QuizHistoryRecord) => {
      updateCurrentStudy((data) => {
        const list = (data.quizHistory ?? []).filter((item) => item.id !== record.id)
        return { ...data, quizHistory: [record, ...list].slice(0, 10) }
      })
    },
    [updateCurrentStudy],
  )

  const deleteQuizHistory = useCallback(
    (recordId: string) => {
      updateCurrentStudy((data) => ({
        ...data,
        quizHistory: (data.quizHistory ?? []).filter((item) => item.id !== recordId),
      }))
    },
    [updateCurrentStudy],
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

  const updateMistakeErrorType = useCallback(
    (mistakeId: string, errorType: ErrorType, confirmed = true) => {
      updateCurrentStudy((data) => ({
        ...data,
        mistakes: (data.mistakes ?? []).map((item) =>
          item.id === mistakeId
            ? { ...item, errorType, errorTypeConfirmed: confirmed }
            : item,
        ),
      }))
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
        ...normalizeEvidence(snapshot.studyData),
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
        ...normalizeEvidence(snapshot.studyData),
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
    if (!account || account.isGuest || account.cloudUserId !== cloudUser.id) return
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
      patchStudyPlan,
      recordAttempt,
      getAttempts,
      markAttemptDisputed,
      resetDemoProfile,
      applyQuizOutcome,
      quizDrafts,
      diagnosticDrafts,
      pendingJobs,
      getQuizDraft,
      saveQuizDraft: saveQuizDraftState,
      clearQuizDraft,
      getDiagnosticDraft,
      saveDiagnosticDraft: saveDiagnosticDraftState,
      clearDiagnosticDraft,
      getPendingJob,
      dismissPendingJob,
      startAdaptiveQuiz,
      startDiagnosticQuiz,
      getQuizHistory,
      addQuizHistory,
      deleteQuizHistory,
      quizFocusMode,
      setQuizFocusMode,
      getMistakes,
      addMistakeRecord,
      updateMistakeStatus,
      updateMistakeErrorType,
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
      patchStudyPlan,
      recordAttempt,
      getAttempts,
      markAttemptDisputed,
      resetDemoProfile,
      applyQuizOutcome,
      quizDrafts,
      diagnosticDrafts,
      pendingJobs,
      getQuizDraft,
      saveQuizDraftState,
      clearQuizDraft,
      getDiagnosticDraft,
      saveDiagnosticDraftState,
      clearDiagnosticDraft,
      getPendingJob,
      dismissPendingJob,
      startAdaptiveQuiz,
      startDiagnosticQuiz,
      getQuizHistory,
      addQuizHistory,
      deleteQuizHistory,
      quizFocusMode,
      setQuizFocusMode,
      getMistakes,
      addMistakeRecord,
      updateMistakeStatus,
      updateMistakeErrorType,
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
