import { CURRICULUM_LIST, getAllKnowledge } from '@/data/curriculum'
import { genId } from '@/data/defaults'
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
export function getDemoStudyPlan(subjectId: SubjectId): StudyPlan {
  const subjects = CURRICULUM_LIST.find((s) => s.id === subjectId)
  const chapters = subjects?.chapters ?? []
  const tasks: StudyTask[] = []
  const totalDays = 7

  for (let day = 1; day <= totalDays; day++) {
    const chapter = chapters[(day - 1) % chapters.length]
    tasks.push({
      id: genId('task'),
      dayIndex: day,
      type: day % 3 === 0 ? 'practice' : day % 2 === 0 ? 'review' : 'new_chapter',
      title:
        day % 3 === 0
          ? `薄弱点专项练习（${chapter?.title ?? '综合'}）`
          : day % 2 === 0
            ? `复盘：${chapter?.title ?? '已学内容'}`
            : `新课：${chapter?.title ?? '下一章节'}`,
      chapterId: chapter?.id,
      knowledgeId: chapter?.knowledge[0]?.id,
      minutes: 60 + (day % 3) * 15,
      completed: day <= 2,
    })
  }

  return {
    id: 'demo_plan',
    accountId: 'guest',
    subjectId,
    totalDays,
    dailyMinutes: 90,
    goal: 'proficient',
    tasks,
    createdAt: new Date().toISOString(),
  }
}
