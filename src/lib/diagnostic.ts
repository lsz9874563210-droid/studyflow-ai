/**
 * 摸底诊断的纯前端确定性计算：自动批改 + 证据驱动掌握度初始化 + 诊断报告生成。
 * 不依赖任何大模型请求，保证游客 / 无 Key 场景下闭环可用。
 *
 * V1.1 修正：
 * - 彻底删除“已学但未被抽中按整体正确率估算 50~80 分”的假设，杜绝无证据的假分数；
 * - 5 道摸底题提交后，仅为被抽中的知识点生成 AttemptRecord（source: diagnostic），
 *   其余已学知识点保持“已学待测”（unassessed / 0 分 / 非薄弱）。
 */
import { getChapters } from '@/data/curriculum'
import { GOAL_LABELS } from '@/types/study'
import type {
  AttemptRecord,
  DiagnosticQuestion,
  DiagnosticReport,
  EnglishDirection,
  GoalLevel,
  GradeLevel,
  KnowledgeNode,
  LearningProgress,
  SubjectId,
} from '@/types/study'
import { recomputeKnowledgeNodes } from '@/lib/mastery'

/* ===================== 摸底出题参数（组件 → aiClient） ===================== */

export interface DiagnosticQuizParams {
  grade: GradeLevel
  gradeLabel: string
  subjectId: SubjectId
  subjectLabel: string
  direction?: EnglishDirection
  directionLabel?: string
  currentChapterTitle: string
  learnedChapters: Array<{ id: string; order: number; title: string }>
  learnedKnowledge: Array<{ id: string; name: string; chapterTitle: string }>
  goal: GoalLevel
  goalLabel: string
  painPoint?: string
}

/* ===================== 已学节点基线 ===================== */

/**
 * 解析某学科（子方向）的精确已学知识点 id 列表：
 * - 若 progress.learnedKnowledgeIds 存在且非空，直接以它为准（V1.2 精确进度）；
 * - 否则按旧 progress.currentChapterId 展开该章及之前所有知识点 id（旧账号 / 旧快照 100% 兼容）。
 */
export function resolveLearnedKnowledgeIds(
  subjectId: SubjectId,
  direction: EnglishDirection | undefined,
  progress: LearningProgress | null,
): string[] {
  if (progress?.learnedKnowledgeIds && progress.learnedKnowledgeIds.length > 0) {
    return progress.learnedKnowledgeIds
  }
  const chapters = getChapters(subjectId, direction)
  const current = chapters.find((chapter) => chapter.id === progress?.currentChapterId)
  const learnedOrder = current ? current.order : 0
  return chapters
    .filter((chapter) => chapter.order <= learnedOrder)
    .flatMap((chapter) => chapter.knowledge.map((knowledge) => knowledge.id))
}

/**
 * 依据已学进度构造该学科（子方向）完整节点基线：
 * - 传入 learnedKnowledgeIds 时按精确列表标记 isLearned（V1.2）；
 * - 否则按 currentChapterId 展开当前章及之前（兼容旧数据）。
 * 全部无证据（待测评），摸底提交后由 attempts 派生掌握度。
 */
export function buildLearnedBaseNodes(
  subjectId: SubjectId,
  direction: EnglishDirection | undefined,
  currentChapterId: string | null,
  learnedKnowledgeIds?: string[],
): KnowledgeNode[] {
  const chapters = getChapters(subjectId, direction)
  const current = chapters.find((chapter) => chapter.id === currentChapterId)
  const learnedOrder = current ? current.order : 0
  const learnedSet =
    learnedKnowledgeIds && learnedKnowledgeIds.length > 0 ? new Set(learnedKnowledgeIds) : null
  return chapters.flatMap((chapter) =>
    chapter.knowledge.map((knowledge) => {
      const isLearned = learnedSet ? learnedSet.has(knowledge.id) : chapter.order <= learnedOrder
      return {
        ...knowledge,
        isLearned,
        masteryScore: 0,
        isWeak: false,
        masteryLevel: 'unassessed' as const,
        evidenceCount: 0,
        masteryBasis: isLearned ? '尚无有效作答' : undefined,
        reviewUrgency: 'normal' as const,
      }
    }),
  )
}

/* ===================== 掌握度画像初始化 ===================== */

export interface BuildMasteryArgs {
  subjectId: SubjectId
  direction?: EnglishDirection
  currentChapterId: string | null
  /** V1.2 精确已学知识点列表（优先于 currentChapterId 展开） */
  learnedKnowledgeIds?: string[]
  questions: DiagnosticQuestion[]
  now: string
  diagnosticId: string
}

export interface MasteryBuildResult {
  nodes: KnowledgeNode[]
  attempts: AttemptRecord[]
}

/**
 * 依据 5 题作答结果生成该学科（子方向）的 KnowledgeNode[] 与对应作答证据：
 * - 仅被抽中考察的知识点生成 AttemptRecord（difficulty: intermediate, source: diagnostic）；
 * - 其余已学知识点保持已学待测，绝不按整体正确率估算分数。
 */
export function buildMasteryFromDiagnostic(args: BuildMasteryArgs): MasteryBuildResult {
  const { subjectId, direction, currentChapterId, learnedKnowledgeIds, questions, now, diagnosticId } =
    args
  const baseNodes = buildLearnedBaseNodes(
    subjectId,
    direction,
    currentChapterId,
    learnedKnowledgeIds,
  )

  const attempts: AttemptRecord[] = questions.map((question, index) => ({
    attemptId: `diag_${diagnosticId}_${question.id || index}`,
    subjectId,
    direction,
    knowledgeId: question.knowledgeId,
    difficulty: 'intermediate',
    correct: question.correct,
    usedHint: false,
    source: 'diagnostic',
    createdAt: now,
  }))

  const nodes = recomputeKnowledgeNodes(baseNodes, attempts, { now: new Date(now) })
  return { nodes, attempts }
}

/* ===================== 诊断报告生成 ===================== */

export interface BuildReportArgs {
  questions: DiagnosticQuestion[]
  nodes: KnowledgeNode[]
  goal: GoalLevel
}

function summarize(
  score: number,
  sampledCount: number,
  weakCount: number,
  pendingCount: number,
  goal: GoalLevel,
): string {
  const goalText = GOAL_LABELS[goal]
  const level = score >= 85 ? '扎实' : score >= 70 ? '良好' : score >= 60 ? '及格' : '偏弱'
  const weakText =
    weakCount > 0
      ? `其中 ${weakCount} 个知识点需要加强，建议优先安排复盘。`
      : '抽测范围内暂未出现需要加强的知识点。'
  const pendingText =
    pendingCount > 0
      ? `另有 ${pendingCount} 个已学知识点本次未被抽测，状态为“已学待测”，做完练习后会逐步形成结论。`
      : '本次抽测已覆盖全部已学知识点。'
  return `本次测测水平共抽测 ${sampledCount} 个知识点，答题正确率 ${score}%，表现为${level}。${weakText}${pendingText}当前目标为“${goalText}”，可据此制定专属每日课表。`
}

/** 生成诊断报告：整体答题正确率、抽测知识点得分、薄弱点列表与文字评估 */
export function buildDiagnosticReport(args: BuildReportArgs): DiagnosticReport {
  const { questions, nodes, goal } = args
  const total = questions.length
  const correctCount = questions.filter((question) => question.correct).length
  const overallScore = total > 0 ? Math.round((correctCount / total) * 100) : 0

  const learnedNodes = nodes.filter((node) => node.isLearned)
  const sampledIds = new Set(questions.map((question) => question.knowledgeId))
  const sampledNodes = learnedNodes.filter(
    (node) => sampledIds.has(node.id) && (node.evidenceCount ?? 0) > 0,
  )

  const knowledgeScores: Record<string, number> = {}
  for (const node of sampledNodes) knowledgeScores[node.id] = node.masteryScore
  const weakKnowledgeIds = sampledNodes
    .filter((node) => (node.masteryLevel ?? 'unassessed') === 'weak')
    .map((node) => node.id)
  const pendingCount = learnedNodes.length - sampledNodes.length

  const summary = summarize(
    overallScore,
    sampledNodes.length,
    weakKnowledgeIds.length,
    pendingCount,
    goal,
  )

  return {
    overallScore,
    knowledgeScores,
    weakKnowledgeIds,
    summary,
  }
}

/** 逐题判分（单选：比较选中项索引与正确项索引） */
export function gradeQuestion(q: DiagnosticQuestion): boolean {
  if (q.type === 'choice') {
    return q.answer !== '' && q.answer === q.referenceAnswer
  }
  // 简答题：默认留空视为错误，本阶段摸底以单选为主
  return q.answer.trim() !== '' && q.answer.trim() === q.referenceAnswer.trim()
}
