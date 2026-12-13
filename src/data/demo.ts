import { getAllKnowledge, getChapters } from '@/data/curriculum'
import { recomputeKnowledgeNodes } from '@/lib/mastery'
import type {
  AttemptRecord,
  EnglishDirection,
  KnowledgeNode,
  QuizDifficulty,
  StudyPlan,
  StudyTask,
  SubjectId,
} from '@/types/study'

/** 由字符串生成稳定的 0-1 哈希，用于演示数据的确定性 */
function hash01(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 1000) / 1000
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * 生成游客模式某学科（可选子方向）的示例作答证据（确定性）。
 * 与 getDemoMastery 共用同一真相源：游客首次在该学科 recordAttempt 时，
 * 若尚无该学科基础演示证据，先合并这些 attempts 作为基线，
 * 避免游客答 1 题就把原本演示的熟练节点刷回 evaluating。
 */
export function getDemoAttempts(
  subjectId: SubjectId,
  direction?: EnglishDirection,
  nowMs: number = Date.now(),
): AttemptRecord[] {
  const nodes = getAllKnowledge(subjectId, direction)
  const attempts: AttemptRecord[] = []
  const push = (
    knowledgeId: string,
    daysAgo: number,
    difficulty: QuizDifficulty,
    correct: boolean,
    usedHint = false,
  ) => {
    attempts.push({
      attemptId: `demo_${knowledgeId}_${daysAgo}_${difficulty}_${correct ? 'c' : 'w'}`,
      subjectId,
      direction,
      knowledgeId,
      difficulty,
      correct,
      usedHint,
      source: 'quiz',
      createdAt: new Date(nowMs - daysAgo * DAY_MS).toISOString(),
    })
  }

  nodes.forEach((node, index) => {
    const bucket = Math.floor(hash01(node.id) * 10) // 0~9
    if (bucket <= 2) {
      // 熟练掌握：进阶题独立答对；隔天复习形成稳定掌握徽章
      if (index % 2 === 0) {
        push(node.id, 7, 'intermediate', true)
        push(node.id, 5, 'basic', true)
        push(node.id, 3, 'challenge', true)
      } else {
        push(node.id, 16, 'intermediate', true)
        push(node.id, 12, 'basic', true)
        push(node.id, 9, 'challenge', true)
      }
    } else if (bucket <= 5) {
      // 基本掌握：仅基础题独立答对
      push(node.id, 3, 'basic', true)
      push(node.id, 2, 'basic', true)
      push(node.id, 1, 'basic', true)
    } else if (bucket <= 7) {
      // 需要加强：最近两次作答遇阻
      push(node.id, 6, 'intermediate', false)
      push(node.id, 4, 'basic', true)
      push(node.id, 2, 'basic', false)
    } else if (bucket === 8) {
      // 正在评估：仅 1 次有效作答
      push(node.id, 1, 'basic', true)
    }
    // bucket === 9：待测评，无任何作答证据
  })

  return attempts
}

/**
 * 为游客模式生成某学科（可选子方向）的示例掌握度画像（确定性）。
 * V1.1 起改为“示例作答证据 + 五态派生”，天然呈现熟练掌握 / 基本掌握 /
 * 需要加强 / 正在评估 / 待测评，并附带 1~2 个到期复习提醒。
 */
export function getDemoMastery(subjectId: SubjectId, direction?: EnglishDirection): KnowledgeNode[] {
  const nodes = getAllKnowledge(subjectId, direction)
  const nowMs = Date.now()
  const baseNodes: KnowledgeNode[] = nodes.map((node) => ({
    ...node,
    isLearned: true,
    masteryScore: 0,
    isWeak: false,
    masteryLevel: 'unassessed',
    evidenceCount: 0,
  }))
  const attempts = getDemoAttempts(subjectId, direction, nowMs)
  return recomputeKnowledgeNodes(baseNodes, attempts, { now: new Date(nowMs) })
}

/** 为游客模式生成示例每日课表（7 天） */
export function getDemoStudyPlan(subjectId: SubjectId, direction?: EnglishDirection): StudyPlan {
  const chapters = getChapters(subjectId, direction)
  const tasks: StudyTask[] = []
  const totalDays = 7

  for (let day = 1; day <= totalDays; day++) {
    const chapter = chapters[(day - 1) % chapters.length]
    const knowledge = chapter?.knowledge[0]
    const type = day % 3 === 0 ? 'practice' : day % 2 === 0 ? 'review' : 'new_chapter'
    tasks.push({
      id: `demo_task_${direction ?? subjectId}_${day}`,
      dayIndex: day,
      type,
      title:
        type === 'practice'
          ? `薄弱点专项练习（${chapter?.title ?? '综合'}）`
          : type === 'review'
            ? `复盘：${knowledge?.name ?? chapter?.title ?? '已学内容'}`
            : `新课：${chapter?.title ?? '下一章节'}`,
      chapterId: chapter?.id,
      chapterTitle: chapter?.title,
      knowledgeId: knowledge?.id,
      knowledgeName: knowledge?.name,
      description: '结合示例任务完成学习并打卡，掌握度与首页概览会实时联动。',
      minutes: 60 + (day % 3) * 15,
      completed: day <= 2,
    })
  }

  return {
    id: `demo_plan_${direction ?? subjectId}`,
    accountId: 'guest',
    subjectId,
    direction,
    totalDays,
    dailyMinutes: 90,
    goal: 'proficient',
    tasks,
    source: 'demo',
    strategyNote: '游客示例课表：复盘、专项练习与新课推进交替进行，可调整参数生成专属动态课表。',
    currentChapterTitle: '游客演示画像',
    createdAt: new Date().toISOString(),
  }
}
