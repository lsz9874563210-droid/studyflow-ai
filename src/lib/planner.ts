import { genId } from '@/data/defaults'
import { GOAL_LABELS } from '@/types/study'
import type {
  ChapterNode,
  EnglishDirection,
  GoalLevel,
  GradeLevel,
  KnowledgeNode,
  StudyPlan,
  StudyTask,
  SubjectId,
} from '@/types/study'

export interface StudyPlanParams {
  grade: GradeLevel
  gradeLabel: string
  subjectId: SubjectId
  subjectLabel: string
  direction?: EnglishDirection
  directionLabel?: string
  totalDays: number
  dailyMinutes: number
  goal: GoalLevel
  currentChapterId: string | null
  currentChapterTitle: string
  learnedWeakNodes: KnowledgeNode[]
  unlearnedChapters: ChapterNode[]
  allChapters: ChapterNode[]
  /** 考试日期（YYYY-MM-DD），存在时按倒计时推算总天数并展示倒计时 */
  examDate?: string
  /** 周一~周日每日可用分钟数；缺省时沿用统一 dailyMinutes */
  weeklyMinutes?: [number, number, number, number, number, number, number]
  /** 15 分钟快刷模式：每天只安排 15 分钟的轻量任务 */
  fastMode?: boolean
  /** 课表第 1 天对应的日期（ISO），用于把 dayIndex 映射到星期与倒计时 */
  startDate?: string
}

type TaskDraft = Omit<StudyTask, 'id' | 'dayIndex' | 'minutes' | 'completed'>

function clampInteger(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min)))
}

const MS_PER_DAY = 86400000

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/** 周一 = 0 … 周日 = 6 */
function monFirstWeekday(date: Date): number {
  return (date.getDay() + 6) % 7
}

/** 某一天（dayIndex 从 1 开始）可用的学习分钟数：15 分钟模式 / 按星期分配 / 统一时长。
 *  V1.2.2：导出供 aiClient 的 AI 课表校验与本地引擎同源使用，fastMode 恒为 15，weeklyMinutes 允许 0（休整日）。 */
export function minutesForDay(dayIndex: number, params: StudyPlanParams): number {
  if (params.fastMode) return 15
  const start = params.startDate ? startOfDay(new Date(params.startDate)) : startOfDay(new Date())
  const target = new Date(start.getTime() + (dayIndex - 1) * MS_PER_DAY)
  return params.weeklyMinutes?.[monFirstWeekday(target)] ?? params.dailyMinutes
}

/**
 * 统一计算本次排课的有效总天数：与本地引擎同源。
 * 填了 examDate 则按倒计时推算（1~30 天），否则按 totalDays（3~30 天）。
 */
export function effectiveTotalDays(params: StudyPlanParams): number {
  let totalDays = clampInteger(params.totalDays, 3, 30)
  if (params.examDate) {
    const start = startOfDay(new Date(params.startDate ?? new Date().toISOString()))
    const exam = startOfDay(new Date(params.examDate))
    const diff = Math.round((exam.getTime() - start.getTime()) / MS_PER_DAY) + 1
    totalDays = clampInteger(diff, 1, 30)
  }
  return totalDays
}

/** 统一计算每日基础时长（与本地引擎同源，夹取 20~240 分钟），fastMode / weeklyMinutes 仍由 minutesForDay 决定 */
export function effectiveDailyMinutes(params: StudyPlanParams): number {
  return clampInteger(params.dailyMinutes, 20, 240)
}

/** 把一组任务分钟数平滑缩放到严格等于 target（每条至少 5 分钟），用于修正 AI 任务总时长偏差 */
export function scaleTaskMinutes(values: number[], target: number): number[] {
  const n = values.length
  if (n === 0) return []
  const minPerTask = 5
  const total = values.reduce((sum, v) => sum + (Number.isFinite(v) ? v : 0), 0)
  if (total <= 0) {
    const base = Math.max(minPerTask, Math.floor(target / n))
    // 保底分布：若 base*n 超过 target，则退化为平均分配并允许单条低于 5（仅极端 target 过小时）
    if (base * n > target) {
      const b = Math.floor(target / n)
      const rem = target - b * n
      return values.map((_, i) => b + (i < rem ? 1 : 0))
    }
    const rem = target - base * n
    return values.map((_, i) => base + (i < rem ? 1 : 0))
  }
  const scaled = values.map((v) => Math.max(minPerTask, Math.round((Math.max(0, v) / total) * target)))
  let sum = scaled.reduce((a, b) => a + b, 0)
  let i = 0
  // 修正四舍五入漂移，直到严格等于 target 或无可调空间
  while (sum !== target && i < n * 8) {
    const idx = i % n
    if (sum < target) {
      scaled[idx] += 1
      sum += 1
    } else if (scaled[idx] > minPerTask) {
      scaled[idx] -= 1
      sum -= 1
    }
    i += 1
  }
  if (sum !== target) {
    const base = Math.max(1, Math.floor(target / n))
    const rem = target - base * n
    return values.map((_, idx) => base + (idx < rem ? 1 : 0))
  }
  return scaled
}

/**
 * 为 AI 漏排的某一天本地补 1 条任务（优先薄弱点复盘，其次未学新课，最后综合练习）。
 * 仅在 normalizeStudyTasks 发现该天 0 任务时调用，绝不整份回退。
 */
export function buildFallbackTaskForDay(dayIndex: number, params: StudyPlanParams, minutes: number): StudyTask {
  const weakNodes = [...params.learnedWeakNodes]
    .filter((node) => node.isLearned)
    .sort((a, b) => a.masteryScore - b.masteryScore)
  const unlearned = [...params.unlearnedChapters].sort((a, b) => a.order - b.order)
  let draft: TaskDraft
  if (weakNodes.length > 0 && (unlearned.length === 0 || dayIndex % 2 === 1)) {
    draft = reviewDraft(weakNodes[(dayIndex - 1) % weakNodes.length], params.allChapters, 'review')
  } else if (unlearned.length > 0) {
    draft = newChapterDraft(unlearned[(dayIndex - 1) % unlearned.length], params.goal)
  } else if (weakNodes.length > 0) {
    draft = reviewDraft(weakNodes[(dayIndex - 1) % weakNodes.length], params.allChapters, 'practice')
  } else {
    const chapter = params.allChapters.length
      ? params.allChapters[(dayIndex - 1) % params.allChapters.length]
      : undefined
    draft = practiceDraft(chapter, params.goal, dayIndex - 1)
  }
  return { ...draft, id: genId('task'), dayIndex, minutes, completed: false }
}

function allocateTasks(drafts: TaskDraft[], dayIndex: number, dailyMinutes: number): StudyTask[] {
  const base = Math.floor(dailyMinutes / drafts.length)
  const remainder = dailyMinutes % drafts.length
  return drafts.map((draft, index) => ({
    ...draft,
    id: genId('task'),
    dayIndex,
    minutes: base + (index < remainder ? 1 : 0),
    completed: false,
  }))
}

function chapterTitleFor(node: KnowledgeNode, chapters: ChapterNode[]): string {
  return chapters.find((chapter) => chapter.id === node.chapterId)?.title ?? '已学章节'
}

function reviewDraft(node: KnowledgeNode, chapters: ChapterNode[], type: 'review' | 'practice'): TaskDraft {
  const chapterTitle = chapterTitleFor(node, chapters)
  return {
    type,
    title: type === 'review' ? `复盘薄弱点：${node.name}` : `薄弱点巩固练习：${node.name}`,
    chapterId: node.chapterId,
    chapterTitle,
    knowledgeId: node.id,
    knowledgeName: node.name,
    description:
      type === 'review'
        ? `回顾${node.name}的核心概念与典型例题，整理一张易错点卡片。`
        : `围绕${node.name}完成 3 道由易到难的练习，并即时订正。`,
  }
}

function newChapterDraft(chapter: ChapterNode, goal: GoalLevel): TaskDraft {
  return {
    type: 'new_chapter',
    title: `推进新课：${chapter.title}`,
    chapterId: chapter.id,
    chapterTitle: chapter.title,
    description: `按“${chapter.knowledge.map((item) => item.name).join('、')}”的顺序学习，目标为${GOAL_LABELS[goal]}。`,
  }
}

function practiceDraft(chapter: ChapterNode | undefined, goal: GoalLevel, index: number): TaskDraft {
  const title = chapter?.title ?? '已学范围综合'
  return {
    type: 'practice',
    title: `${goal === 'master' ? '全真综合冲刺' : '阶段综合自测'}：${title}`,
    chapterId: chapter?.id,
    chapterTitle: chapter?.title,
    description: `限时完成第 ${index + 1} 组综合练习，核对答案后记录错因并回归对应知识点。`,
  }
}

/**
 * 本地确定性智能排课引擎：依据画像、进度、目标和时间动态生成每天任务。
 * 每天任务分钟数之和严格等于 dailyMinutes，全程无网络依赖。
 */
export function buildLocalStudyPlan(params: StudyPlanParams, accountId: string): StudyPlan {
  const startDate = params.startDate ?? new Date().toISOString()
  // V1.2.2：与 AI 排课校验共用同一套有效参数计算（examDate 倒计时 / fastMode / weeklyMinutes 0 休整日）
  const totalDays = effectiveTotalDays(params)
  const dailyMinutes = effectiveDailyMinutes(params)
  const weakNodes = [...params.learnedWeakNodes]
    .filter((node) => node.isLearned)
    .sort((a, b) => a.masteryScore - b.masteryScore)
  const unlearnedChapters = [...params.unlearnedChapters].sort((a, b) => a.order - b.order)
  const reviewRatio = params.goal === 'master' ? 0.45 : params.goal === 'pass' ? 0.35 : 0.4
  const reviewDays = weakNodes.length
    ? Math.min(
        unlearnedChapters.length ? totalDays - 1 : totalDays,
        Math.max(1, Math.round(totalDays * reviewRatio)),
      )
    : 0
  const newChapterDays = totalDays - reviewDays
  const tasks: StudyTask[] = []

  for (let day = 1; day <= totalDays; day++) {
    let drafts: TaskDraft[] = []

    if (day <= reviewDays) {
      const node = weakNodes[(day - 1) % weakNodes.length]
      drafts = [reviewDraft(node, params.allChapters, 'review'), reviewDraft(node, params.allChapters, 'practice')]
    } else if (unlearnedChapters.length > 0) {
      const offset = day - reviewDays - 1
      const chaptersForDay = unlearnedChapters.filter(
        (_, index) => Math.floor((index * newChapterDays) / unlearnedChapters.length) === offset,
      )
      drafts = chaptersForDay.map((chapter) => newChapterDraft(chapter, params.goal))

      if (chaptersForDay.length > 0) {
        const coveredCount = unlearnedChapters.filter(
          (_, index) => Math.floor((index * newChapterDays) / unlearnedChapters.length) <= offset,
        ).length
        if (coveredCount % 2 === 0 || coveredCount === unlearnedChapters.length) {
          drafts.push(practiceDraft(chaptersForDay[chaptersForDay.length - 1], params.goal, day - 1))
        }
      } else if (weakNodes.length > 0) {
        drafts = [reviewDraft(weakNodes[(day - 1) % weakNodes.length], params.allChapters, 'practice')]
      } else {
        drafts = [practiceDraft(params.allChapters[(day - 1) % params.allChapters.length], params.goal, day - 1)]
      }
    } else {
      const chapter = params.allChapters.length
        ? params.allChapters[(day - reviewDays - 1) % params.allChapters.length]
        : undefined
      drafts = [practiceDraft(chapter, params.goal, day - 1)]
      if (weakNodes.length > 0 && day % 3 === 0) {
        drafts.unshift(reviewDraft(weakNodes[(day - 1) % weakNodes.length], params.allChapters, 'review'))
      }
    }

    const dayMinutes = minutesForDay(day, params)
    if (dayMinutes > 0) {
      tasks.push(...allocateTasks(drafts, day, dayMinutes))
    }
  }

  const scope = params.directionLabel ? `${params.subjectLabel} ${params.directionLabel}` : params.subjectLabel
  const reviewNote = weakNodes.length
    ? `前 ${reviewDays} 天优先修补掌握度最低的 ${Math.min(weakNodes.length, reviewDays)} 个已学薄弱点（共识别 ${weakNodes.length} 个）`
    : '当前画像未标记已学薄弱点，直接进入目标学习'
  const progressNote = unlearnedChapters.length
    ? `${weakNodes.length ? `第 ${reviewDays + 1}～${totalDays} 天` : '按章节顺序'}顺延推进${unlearnedChapters[0].title}至${unlearnedChapters[unlearnedChapters.length - 1].title}`
    : '后续按目标程度安排薄弱点攻坚与全真章节综合冲刺'
  const flexibilityNote = [
    params.examDate ? `考试倒计时 ${totalDays} 天` : '',
    params.fastMode ? '15 分钟快刷模式' : '',
    params.weeklyMinutes ? '按星期分配每日时长' : '',
  ]
    .filter(Boolean)
    .join('、')
  const strategyNote = `已针对${params.gradeLabel}${scope}画像：${reviewNote}，${progressNote}，每日约 ${dailyMinutes} 分钟${flexibilityNote ? `（${flexibilityNote}）` : ''}。`

  return {
    id: genId('plan'),
    accountId,
    subjectId: params.subjectId,
    direction: params.direction,
    totalDays,
    dailyMinutes,
    goal: params.goal,
    tasks,
    source: 'demo',
    strategyNote,
    currentChapterTitle: params.currentChapterTitle,
    examDate: params.examDate,
    weeklyMinutes: params.weeklyMinutes,
    startDate,
    createdAt: new Date().toISOString(),
  }
}

/**
 * 未完任务顺延：把今天之前仍未完成的复盘 / 练习 / 新课任务挪到今天，
 * 已完成任务保留在原日期。返回新的 plan（不可变），无变化时返回原引用。
 */
export function rolloverUnfinishedTasks(plan: StudyPlan, now: Date = new Date()): StudyPlan {
  if (!plan.startDate) return plan
  const start = startOfDay(new Date(plan.startDate))
  const todayIndex = Math.max(1, Math.min(plan.totalDays, Math.round((startOfDay(now).getTime() - start.getTime()) / MS_PER_DAY) + 1))
  let changed = false
  const tasks = plan.tasks.map((task) => {
    if (
      !task.completed &&
      task.dayIndex < todayIndex &&
      (task.type === 'review' || task.type === 'practice' || task.type === 'new_chapter')
    ) {
      changed = true
      return { ...task, dayIndex: todayIndex }
    }
    return task
  })
  if (!changed) return plan
  tasks.sort((a, b) => a.dayIndex - b.dayIndex)
  return { ...plan, tasks }
}

/** 距考试还有多少天（基于 plan.startDate 与 examDate）；无考试日返回 null */
export function examCountdownDays(plan: StudyPlan, now: Date = new Date()): number | null {
  if (!plan.examDate) return null
  const exam = startOfDay(new Date(plan.examDate))
  const diff = Math.round((exam.getTime() - startOfDay(now).getTime()) / MS_PER_DAY)
  return diff
}
