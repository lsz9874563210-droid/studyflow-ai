/**
 * V1.2 模块 C1：跨题学习特征摘要。
 * 从同一学科的作答记录、错题与掌握度画像派生出可解释的画像，
 * 供知识地图、AI 老师引导抽屉与成长反馈共用同一真相源。
 */
import { ERROR_TYPES, ERROR_TYPE_CONFIG } from '@/lib/errorTypes'
import type { AttemptRecord, ErrorType, KnowledgeNode, MistakeRecord } from '@/types/study'

export interface LearnerProfileSummary {
  /** 6 大错因各自的累计次数（含错题本与答错作答） */
  errorTypeCounts: Record<ErrorType, number>
  /** 出现次数最多的错因（按次数降序，仅含次数 > 0） */
  topErrorTypes: ErrorType[]
  /** 累计错题数（作答错误 + 错题本收录去重） */
  totalWrong: number
  /** 累计答题正确率 0~1 */
  accuracyRate: number
  /** 提示依赖度 = 使用提示的错题数 / 总错题数（0~1） */
  hintDependencyRate: number
  /** 已学知识点平均掌握度 0~100 */
  avgLearnedMastery: number
  /** 薄弱知识点数量 */
  weakCount: number
  /** 3~6 个可解释的中文画像标签，喂给 AI 老师调整讲解深浅 */
  learnerTags: string[]
}

function zeroCounts(): Record<ErrorType, number> {
  return ERROR_TYPES.reduce((acc, key) => {
    acc[key] = 0
    return acc
  }, {} as Record<ErrorType, number>)
}

export function buildLearnerProfile(args: {
  attempts: AttemptRecord[]
  mistakes: MistakeRecord[]
  nodes: KnowledgeNode[]
}): LearnerProfileSummary {
  const { attempts, mistakes, nodes } = args

  const errorTypeCounts = zeroCounts()
  let totalWrong = 0
  let hintWrongCount = 0
  let correctCount = 0
  let totalCount = 0

  for (const attempt of attempts) {
    totalCount += 1
    if (attempt.correct) {
      correctCount += 1
    } else {
      totalWrong += 1
      if (attempt.usedHint) hintWrongCount += 1
      if (attempt.errorType) errorTypeCounts[attempt.errorType] += 1
    }
  }
  // 错题本中 AI 识别 / 学生确认的错因也计入统计（避免仅有图片错题时画像为空）
  const countedMistakeKeys = new Set<string>()
  for (const mistake of mistakes) {
    if (!mistake.errorType) continue
    // 简单去重：同一题干 + 同一错因只计一次，避免图片错题与作答重复统计
    const key = `${mistake.recognizedLatex || mistake.id}::${mistake.errorType}`
    if (countedMistakeKeys.has(key)) continue
    countedMistakeKeys.add(key)
    errorTypeCounts[mistake.errorType] += 1
  }

  const topErrorTypes = ERROR_TYPES.slice()
    .filter((key) => errorTypeCounts[key] > 0)
    .sort((a, b) => errorTypeCounts[b] - errorTypeCounts[a])

  const learnedNodes = nodes.filter((node) => node.isLearned)
  const avgLearnedMastery =
    learnedNodes.length > 0
      ? Math.round(
          learnedNodes.reduce((sum, node) => sum + (node.masteryScore ?? 0), 0) /
            learnedNodes.length,
        )
      : 0
  const weakCount = nodes.filter((node) => node.isWeak).length
  const accuracyRate = totalCount > 0 ? correctCount / totalCount : 0
  const hintDependencyRate = totalWrong > 0 ? hintWrongCount / totalWrong : 0

  const learnerTags: string[] = []
  // 错因标签（最多 2 个）
  for (const errorType of topErrorTypes.slice(0, 2)) {
    learnerTags.push(`常犯：${ERROR_TYPE_CONFIG[errorType].label}`)
  }
  // 掌握度标签
  if (learnedNodes.length > 0) {
    if (avgLearnedMastery >= 80) learnerTags.push('基础扎实')
    else if (avgLearnedMastery < 55) learnerTags.push('基础待夯实')
  }
  // 薄弱点标签
  if (weakCount >= 3) learnerTags.push(`存在 ${weakCount} 个薄弱点`)
  else if (weakCount > 0) learnerTags.push('少量薄弱点')
  // 提示依赖标签
  if (totalWrong >= 3 && hintDependencyRate >= 0.5) learnerTags.push('较依赖提示')
  else if (totalWrong >= 3 && hintDependencyRate <= 0.15) learnerTags.push('独立作答为主')
  // 正确率标签
  if (totalCount >= 5 && accuracyRate >= 0.8) learnerTags.push('作答稳健')
  else if (totalCount >= 5 && accuracyRate < 0.4) learnerTags.push('正确率偏低')

  return {
    errorTypeCounts,
    topErrorTypes,
    totalWrong,
    accuracyRate,
    hintDependencyRate,
    avgLearnedMastery,
    weakCount,
    learnerTags: learnerTags.slice(0, 6),
  }
}
