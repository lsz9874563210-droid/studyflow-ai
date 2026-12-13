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
}

type TaskDraft = Omit<StudyTask, 'id' | 'dayIndex' | 'minutes' | 'completed'>

function clampInteger(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min)))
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
  const totalDays = clampInteger(params.totalDays, 3, 30)
  const dailyMinutes = clampInteger(params.dailyMinutes, 20, 240)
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

    tasks.push(...allocateTasks(drafts, day, dailyMinutes))
  }

  const scope = params.directionLabel ? `${params.subjectLabel} ${params.directionLabel}` : params.subjectLabel
  const reviewNote = weakNodes.length
    ? `前 ${reviewDays} 天优先修补掌握度最低的 ${Math.min(weakNodes.length, reviewDays)} 个已学薄弱点（共识别 ${weakNodes.length} 个）`
    : '当前画像未标记已学薄弱点，直接进入目标学习'
  const progressNote = unlearnedChapters.length
    ? `${weakNodes.length ? `第 ${reviewDays + 1}～${totalDays} 天` : '按章节顺序'}顺延推进${unlearnedChapters[0].title}至${unlearnedChapters[unlearnedChapters.length - 1].title}`
    : '后续按目标程度安排薄弱点攻坚与全真章节综合冲刺'
  const strategyNote = `已针对${params.gradeLabel}${scope}画像：${reviewNote}，${progressNote}，每日约 ${dailyMinutes} 分钟。`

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
    createdAt: new Date().toISOString(),
  }
}
