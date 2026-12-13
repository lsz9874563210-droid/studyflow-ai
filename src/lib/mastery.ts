/**
 * 五态无约分证据驱动掌握度引擎（纯函数，无副作用）。
 *
 * 设计原则：
 * - 单题质量分 q 已按难度与提示情况给出，难度系数绝不进入分母，避免“加权平均约分回 100”；
 * - 时间流逝只影响复习紧迫度，绝不下调历史 masteryScore 与掌握等级；
 * - 掌握等级必须有足够证据（默认 3 次）才给出结论，答对一题不会被判为薄弱或熟练。
 */
import type {
  AttemptRecord,
  KnowledgeNode,
  MasteryLevel,
  QuizDifficulty,
  ReviewUrgency,
} from '@/types/study'

/** 单题表现质量分：独立答对 / 看过提示后答对 / 答错 */
const QUALITY_BY_DIFFICULTY: Record<
  QuizDifficulty,
  { correct: number; hinted: number; wrong: number }
> = {
  basic: { correct: 78, hinted: 66, wrong: 15 },
  intermediate: { correct: 90, hinted: 76.5, wrong: 20 },
  challenge: { correct: 98, hinted: 83, wrong: 30 },
}

/** 参与计算的最近证据条数上限 */
const MAX_EVIDENCE_WINDOW = 8
/** 近因指数衰减底数 */
const DECAY_BASE = 0.78
/** 形成结论所需的最少有效证据条数 */
export const MIN_EVIDENCE_FOR_VERDICT = 3
/** 熟练掌握分数门槛 */
const MASTERED_SCORE_THRESHOLD = 80
/** 薄弱分数门槛 */
const WEAK_SCORE_THRESHOLD = 60

const DAY_MS = 24 * 60 * 60 * 1000

/** 单题表现质量分 */
export function qualityOfAttempt(attempt: AttemptRecord): number {
  const table = QUALITY_BY_DIFFICULTY[attempt.difficulty] ?? QUALITY_BY_DIFFICULTY.basic
  if (!attempt.correct) return table.wrong
  return attempt.usedHint ? table.hinted : table.correct
}

function timestampOf(iso: string): number {
  const value = Date.parse(iso)
  return Number.isNaN(value) ? 0 : value
}

/** 近因指数加权历史掌握度：i = 0 为最新，权重 0.78^i */
export function computeWeightedScore(attempts: AttemptRecord[]): number {
  if (attempts.length === 0) return 0
  const sorted = attempts
    .slice()
    .sort((a, b) => timestampOf(b.createdAt) - timestampOf(a.createdAt))
    .slice(0, MAX_EVIDENCE_WINDOW)
  let weightSum = 0
  let scoreSum = 0
  sorted.forEach((attempt, index) => {
    const weight = DECAY_BASE ** index
    weightSum += weight
    scoreSum += weight * qualityOfAttempt(attempt)
  })
  if (weightSum === 0) return 0
  return Math.round(scoreSum / weightSum)
}

export interface MasteryEvaluation {
  score: number
  evidenceCount: number
  level: MasteryLevel
  basis: string
  isStableMastered: boolean
  lastPracticedAt?: string
}

/** 是否两条独立答对记录间隔 >= 24 小时（或跨自然日） */
function hasCrossDayIndependentCorrect(sortedDesc: AttemptRecord[]): boolean {
  const corrects = sortedDesc.filter(
    (attempt) => attempt.correct && !attempt.usedHint && !attempt.disputed,
  )
  for (let i = 0; i < corrects.length; i++) {
    for (let j = i + 1; j < corrects.length; j++) {
      const diff = Math.abs(timestampOf(corrects[i].createdAt) - timestampOf(corrects[j].createdAt))
      if (diff >= DAY_MS) return true
      const da = new Date(timestampOf(corrects[i].createdAt))
      const db = new Date(timestampOf(corrects[j].createdAt))
      if (da.toDateString() !== db.toDateString()) return true
    }
  }
  return false
}

/** 依据有效作答证据评估单知识点五态掌握度 */
export function evaluateMastery(attempts: AttemptRecord[]): MasteryEvaluation {
  const valid = attempts.filter((attempt) => attempt.disputed !== true)
  if (valid.length === 0) {
    return {
      score: 0,
      evidenceCount: 0,
      level: 'unassessed',
      basis: '尚无有效作答',
      isStableMastered: false,
    }
  }

  const sortedDesc = valid
    .slice()
    .sort((a, b) => timestampOf(b.createdAt) - timestampOf(a.createdAt))
  const evidenceCount = sortedDesc.length
  const score = computeWeightedScore(sortedDesc)
  const windowSize = Math.min(evidenceCount, MAX_EVIDENCE_WINDOW)
  const lastTwoWrong =
    evidenceCount >= 2 && !sortedDesc[0].correct && !sortedDesc[1].correct
  const advancedIndependentCorrect = sortedDesc.filter(
    (attempt) =>
      attempt.correct &&
      !attempt.usedHint &&
      (attempt.difficulty === 'intermediate' || attempt.difficulty === 'challenge'),
  ).length

  const isWeak =
    (evidenceCount >= MIN_EVIDENCE_FOR_VERDICT && score < WEAK_SCORE_THRESHOLD) ||
    (evidenceCount >= 2 && lastTwoWrong)
  const isMastered =
    evidenceCount >= MIN_EVIDENCE_FOR_VERDICT &&
    score >= MASTERED_SCORE_THRESHOLD &&
    advancedIndependentCorrect > 0

  let level: MasteryLevel
  if (isWeak) level = 'weak'
  else if (evidenceCount < MIN_EVIDENCE_FOR_VERDICT) level = 'evaluating'
  else if (isMastered) level = 'mastered'
  else level = 'basic'

  let basis: string
  if (level === 'evaluating') {
    // lastTwoWrong 会被 isWeak 优先吸收为 weak，此处仅可能命中“仅 1 次且答错”的温和提示
    basis =
      evidenceCount === 1 && !sortedDesc[0].correct
        ? '初测遇阻（已测 1/3 次），建议再练 1 题确认'
        : `已积累 ${evidenceCount}/${MIN_EVIDENCE_FOR_VERDICT} 次有效作答，再测 ${
            MIN_EVIDENCE_FOR_VERDICT - evidenceCount
          } 题形成判断`
  } else if (level === 'weak') {
    basis = lastTwoWrong
      ? '最近连续 2 次作答遇阻，建议优先巩固'
      : `基于近 ${windowSize} 次作答，正确率偏低，建议优先巩固`
  } else if (level === 'mastered') {
    basis = `基于近 ${windowSize} 次作答，含 ${advancedIndependentCorrect} 次进阶题独立答对`
  } else if (advancedIndependentCorrect === 0) {
    basis = `近 ${windowSize} 次作答表现稳定，完成 1 次进阶题独立答对即可升至熟练掌握`
  } else {
    basis = `基于近 ${windowSize} 次作答，表现稳定，再积累几次即可升至熟练掌握`
  }

  return {
    score,
    evidenceCount,
    level,
    basis,
    isStableMastered: level === 'mastered' && hasCrossDayIndependentCorrect(sortedDesc),
    lastPracticedAt: sortedDesc[0].createdAt,
  }
}

/**
 * 复习紧迫度：与历史掌握度彻底分离。
 * 时间流逝只影响紧迫度，绝不下调分数与等级。
 */
export function computeReviewUrgency(
  lastPracticedAt?: string,
  nextReviewAt?: string,
  hasRecentMistake = false,
  now: Date = new Date(),
): ReviewUrgency {
  if (!lastPracticedAt) return 'normal'
  const last = timestampOf(lastPracticedAt)
  if (last === 0) return 'normal'
  const days = Math.floor((now.getTime() - last) / DAY_MS)

  if (days >= 7) return 'urgent'
  if (nextReviewAt) {
    const due = timestampOf(nextReviewAt)
    if (due > 0 && now.getTime() > due) return 'urgent'
  }
  if (hasRecentMistake && days >= 3) return 'recommended'
  if (days >= 4) return 'recommended'
  if (days >= 2) return 'upcoming'
  return 'normal'
}

/** 按掌握等级给出建议复习间隔（天） */
function reviewIntervalDays(level: MasteryLevel): number {
  if (level === 'mastered') return 7
  if (level === 'basic') return 4
  if (level === 'weak') return 2
  return 1
}

export interface RecomputeOptions {
  now?: Date
}

/**
 * 统一派生重算：以 attempts 为唯一真相源，回填每个知识点节点的五态字段。
 * 兼容旧快照：无证据但已有历史分数的节点保留展示，不崩溃。
 */
export function recomputeKnowledgeNodes(
  nodes: KnowledgeNode[],
  attempts: AttemptRecord[],
  options: RecomputeOptions = {},
): KnowledgeNode[] {
  const now = options.now ?? new Date()
  // attemptId 幂等去重
  const unique = new Map<string, AttemptRecord>()
  for (const attempt of attempts) {
    if (!attempt?.attemptId) continue
    if (!unique.has(attempt.attemptId)) unique.set(attempt.attemptId, attempt)
  }
  const byKnowledge = new Map<string, AttemptRecord[]>()
  for (const attempt of unique.values()) {
    const list = byKnowledge.get(attempt.knowledgeId) ?? []
    list.push(attempt)
    byKnowledge.set(attempt.knowledgeId, list)
  }

  return nodes.map((node) => {
    const rawEvidence = byKnowledge.get(node.id) ?? []
    // 争议题撤分：被标记 disputed 的作答既不参与掌握度，也不参与复习排期与错因紧迫度
    const evidence = rawEvidence.filter((attempt) => attempt.disputed !== true)
    if (rawEvidence.length > 0 && evidence.length === 0) {
      return {
        ...node,
        masteryScore: 0,
        isWeak: false,
        masteryLevel: 'unassessed',
        evidenceCount: 0,
        masteryBasis: '当前作答均已标记争议，暂不计入掌握度',
        isStableMastered: false,
        lastPracticedAt: undefined,
        nextReviewAt: undefined,
        reviewUrgency: 'normal',
        daysSincePractice: undefined,
      }
    }
    if (evidence.length === 0) {
      if (node.masteryScore > 0) {
        // 旧版快照兼容：保留历史分数与薄弱标记，提示等待新证据重算
        return {
          ...node,
          isWeak: node.masteryScore < WEAK_SCORE_THRESHOLD,
          masteryLevel: node.masteryScore >= WEAK_SCORE_THRESHOLD ? 'basic' : 'weak',
          evidenceCount: node.evidenceCount ?? 0,
          masteryBasis: '依据旧版测评结果展示，完成一次新练习后将按作答证据重算',
          isStableMastered: node.isStableMastered ?? false,
          reviewUrgency: computeReviewUrgency(node.lastPracticedAt, node.nextReviewAt, false, now),
          daysSincePractice: node.lastPracticedAt
            ? Math.max(0, Math.floor((now.getTime() - timestampOf(node.lastPracticedAt)) / DAY_MS))
            : undefined,
        }
      }
      return {
        ...node,
        masteryScore: 0,
        isWeak: false,
        masteryLevel: 'unassessed',
        evidenceCount: 0,
        masteryBasis: '尚无有效作答',
        isStableMastered: false,
        reviewUrgency: 'normal',
        daysSincePractice: undefined,
      }
    }

    const evaluation = evaluateMastery(evidence)
    const lastPracticedAt = evaluation.lastPracticedAt ?? node.lastPracticedAt
    const hasRecentMistake = evidence.some(
      (attempt) =>
        !attempt.correct &&
        now.getTime() - timestampOf(attempt.createdAt) <= 3 * DAY_MS,
    )
    const latestEvidence = evidence
      .slice()
      .sort((a, b) => timestampOf(b.createdAt) - timestampOf(a.createdAt))[0]
    const lastActivityAt = latestEvidence?.createdAt ?? lastPracticedAt
    // 修复：有有效作答证据时，始终依据最新活动时间重算下次复习；
    // 若节点已有外部计划的更晚复习日期则取更晚者，绝不沿用过期旧 nextReviewAt 导致刚复习完仍亮 urgent。
    const freshNextReviewAt = lastActivityAt
      ? new Date(
          timestampOf(lastActivityAt) + reviewIntervalDays(evaluation.level) * DAY_MS,
        ).toISOString()
      : undefined
    const nextReviewAt =
      freshNextReviewAt &&
      node.nextReviewAt &&
      timestampOf(node.nextReviewAt) > timestampOf(freshNextReviewAt)
        ? node.nextReviewAt
        : freshNextReviewAt ?? node.nextReviewAt

    return {
      ...node,
      masteryScore: evaluation.score,
      isWeak: evaluation.level === 'weak',
      masteryLevel: evaluation.level,
      evidenceCount: evaluation.evidenceCount,
      masteryBasis: evaluation.basis,
      isStableMastered: evaluation.isStableMastered,
      lastPracticedAt: lastActivityAt,
      nextReviewAt,
      reviewUrgency: computeReviewUrgency(lastActivityAt, nextReviewAt, hasRecentMistake, now),
      daysSincePractice: lastActivityAt
        ? Math.max(0, Math.floor((now.getTime() - timestampOf(lastActivityAt)) / DAY_MS))
        : undefined,
    }
  })
}

export interface OverallMastery {
  /** 仅统计已形成结论（weak / basic / mastered）的知识点均分；无结论时为 null */
  average: number | null
  assessedCount: number
  evaluatingCount: number
  unassessedCount: number
  weakCount: number
  masteredCount: number
}

/** 整体掌握度口径：只统计已具备评估结论的知识点，杜绝 4/100 误导数字 */
export function computeOverallMastery(nodes: KnowledgeNode[]): OverallMastery {
  let assessed = 0
  let evaluating = 0
  let unassessed = 0
  let weak = 0
  let mastered = 0
  let sum = 0
  for (const node of nodes) {
    const level = node.masteryLevel ?? 'unassessed'
    if (level === 'weak' || level === 'basic' || level === 'mastered') {
      assessed += 1
      sum += node.masteryScore
      if (level === 'weak') weak += 1
      if (level === 'mastered') mastered += 1
    } else if (level === 'evaluating') {
      evaluating += 1
    } else {
      unassessed += 1
    }
  }
  return {
    average: assessed > 0 ? Math.round(sum / assessed) : null,
    assessedCount: assessed,
    evaluatingCount: evaluating,
    unassessedCount: unassessed,
    weakCount: weak,
    masteredCount: mastered,
  }
}

/** 薄弱知识点（严格取需要加强） */
export function filterWeakNodes(nodes: KnowledgeNode[]): KnowledgeNode[] {
  return nodes.filter((node) => (node.masteryLevel ?? 'unassessed') === 'weak')
}

/** 到期复习提醒（紧迫或建议尽快） */
export function filterReviewDueNodes(nodes: KnowledgeNode[]): KnowledgeNode[] {
  return nodes.filter(
    (node) => node.reviewUrgency === 'urgent' || node.reviewUrgency === 'recommended',
  )
}
