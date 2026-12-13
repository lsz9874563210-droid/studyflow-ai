import type {
  AttemptRecord,
  KnowledgeNode,
  MistakeRecord,
  StudyPlan,
} from '@/types/study'

const MS_PER_DAY = 86400000

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / MS_PER_DAY)
}

export interface GrowthSummary {
  /** 最近 7 天答对题数 */
  weekCorrect: number
  /** 最近 7 天新达到“已掌握”的知识点数量 */
  newlyMastered: number
  /** 连续打卡天数（今天或昨天仍有活动） */
  streakDays: number
  /** 用于展示的正向短句 */
  highlights: string[]
}

export function computeGrowthSummary(input: {
  attempts: AttemptRecord[]
  mistakes: MistakeRecord[]
  nodes: KnowledgeNode[]
  plan?: StudyPlan | null
}): GrowthSummary {
  const { attempts, nodes } = input
  const today = startOfDay(new Date())
  const sevenDaysAgo = new Date(today.getTime() - 6 * MS_PER_DAY)

  const weekCorrect = attempts.filter(
    (attempt) =>
      attempt.correct && new Date(attempt.createdAt).getTime() >= sevenDaysAgo.getTime(),
  ).length

  const newlyMastered = nodes.filter((node) => {
    if ((node.masteryLevel ?? 'unassessed') !== 'mastered' || !node.lastPracticedAt) return false
    return daysBetween(new Date(node.lastPracticedAt), today) <= 6
  }).length

  // 连续打卡：取“有作答记录”的日期集合，从今天往回数连续天数
  const activeDays = new Set<number>()
  for (const attempt of attempts) {
    activeDays.add(daysBetween(new Date(attempt.createdAt), today))
  }
  // 计划打卡也计入（已完成任务所在的 dayIndex 映射到日期）
  if (input.plan?.startDate) {
    const planStart = startOfDay(new Date(input.plan.startDate))
    for (const task of input.plan.tasks) {
      if (!task.completed) continue
      const taskDate = new Date(planStart.getTime() + (task.dayIndex - 1) * MS_PER_DAY)
      activeDays.add(daysBetween(taskDate, today))
    }
  }
  let streak = 0
  // 允许今天还没打卡、从昨天起算
  let cursor = activeDays.has(0) ? 0 : 1
  while (activeDays.has(cursor)) {
    streak += 1
    cursor += 1
  }

  const highlights: string[] = []
  if (weekCorrect > 0) highlights.push(`本周答对 ${weekCorrect} 道题，继续保持手感。`)
  if (newlyMastered > 0) highlights.push(`本周新掌握 ${newlyMastered} 个知识点，雪球正在滚起来。`)
  if (streak > 0) highlights.push(`已连续打卡 ${streak} 天，今天也别断。`)
  if (highlights.length === 0) {
    highlights.push('完成第一次练习，就能在这里看到你的成长轨迹。')
  }

  return { weekCorrect, newlyMastered, streakDays: streak, highlights }
}
