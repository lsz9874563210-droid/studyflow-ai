import { getAllKnowledge, getChapters } from '@/data/curriculum'
import type {
  EnglishDirection,
  KnowledgeNode,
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

/** 为游客模式生成某学科（可选子方向）的示例掌握度画像（确定性） */
export function getDemoMastery(subjectId: SubjectId, direction?: EnglishDirection): KnowledgeNode[] {
  const nodes = getAllKnowledge(subjectId, direction)
  return nodes.map((k) => {
    const score = Math.round(35 + hash01(k.id) * 60) // 35 - 95
    return {
      ...k,
      isLearned: true,
      masteryScore: score,
      isWeak: score < 60,
    }
  })
}

/** 计算某学科的整体掌握度均值 */
export function getOverallMastery(nodes: KnowledgeNode[]): number {
  if (nodes.length === 0) return 0
  const sum = nodes.reduce((acc, n) => acc + n.masteryScore, 0)
  return Math.round(sum / nodes.length)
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
