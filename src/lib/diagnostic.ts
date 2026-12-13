/**
 * 摸底诊断的纯前端确定性计算：自动批改 + 掌握度画像初始化 + 诊断报告生成。
 * 不依赖任何大模型请求，保证游客 / 无 Key 场景下闭环可用。
 */
import { getChapters } from '@/data/curriculum'
import { GOAL_LABELS } from '@/types/study'
import type {
  DiagnosticQuestion,
  DiagnosticReport,
  EnglishDirection,
  GoalLevel,
  GradeLevel,
  KnowledgeNode,
  SubjectId,
} from '@/types/study'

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

/* ===================== 工具 ===================== */

/** 由字符串生成稳定的伪随机整数（保证同一知识点得分在刷新后不变） */
function hashInt(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function hashRange(seed: string, min: number, max: number): number {
  return min + (hashInt(seed) % (max - min + 1))
}

/* ===================== 掌握度画像初始化 ===================== */

export interface BuildMasteryArgs {
  subjectId: SubjectId
  direction?: EnglishDirection
  currentChapterId: string | null
  questions: DiagnosticQuestion[]
  now: string
}

/**
 * 依据已学进度与 5 题作答结果，生成该学科（子方向）完整的 KnowledgeNode[]：
 * - 未学章节：isLearned=false，mastery=0，isWeak=false；
 * - 已学章节：isLearned=true；
 *   - 被抽中且答对 → 82~90 分；
 *   - 被抽中且答错 → 35~45 分并标记薄弱；
 *   - 已学但未被抽中 → 按本次整体正确率估算 50~80 分，低于 60 标记薄弱；
 * - 所有已学节点记录 lastPracticedAt。
 */
export function buildMasteryFromDiagnostic(args: BuildMasteryArgs): KnowledgeNode[] {
  const { subjectId, direction, currentChapterId, questions, now } = args
  const chapters = getChapters(subjectId, direction)
  const current = chapters.find((c) => c.id === currentChapterId)
  const learnedOrder = current ? current.order : 0

  const total = questions.length
  const correctCount = questions.filter((q) => q.correct).length
  const accuracy = total > 0 ? correctCount / total : 0

  // 以知识 id 聚合作答结果
  const correctByK = new Map<string, { correct: number; total: number }>()
  for (const q of questions) {
    const rec = correctByK.get(q.knowledgeId) ?? { correct: 0, total: 0 }
    rec.total += 1
    if (q.correct) rec.correct += 1
    correctByK.set(q.knowledgeId, rec)
  }

  const nodes: KnowledgeNode[] = []
  for (const chapter of chapters) {
    const isLearned = chapter.order <= learnedOrder
    for (const k of chapter.knowledge) {
      if (!isLearned) {
        nodes.push({
          ...k,
          isLearned: false,
          masteryScore: 0,
          isWeak: false,
        })
        continue
      }
      const rec = correctByK.get(k.id)
      let score: number
      let isWeak = false
      if (rec && rec.total > 0) {
        if (rec.correct === rec.total) {
          // 被抽中且全部答对
          score = hashRange(k.id, 82, 90)
        } else {
          // 被抽中但有答错
          score = hashRange(k.id, 35, 45)
          isWeak = true
        }
      } else {
        // 已学但未被抽中：按整体正确率估算
        score = 50 + Math.round(accuracy * 30) // 50 ~ 80
        if (score < 60) isWeak = true
      }
      nodes.push({
        ...k,
        isLearned: true,
        masteryScore: score,
        isWeak,
        lastPracticedAt: now,
      })
    }
  }
  return nodes
}

/* ===================== 诊断报告生成 ===================== */

export interface BuildReportArgs {
  questions: DiagnosticQuestion[]
  nodes: KnowledgeNode[]
  goal: GoalLevel
}

function summarize(score: number, weakCount: number, goal: GoalLevel): string {
  const goalText = GOAL_LABELS[goal]
  const level =
    score >= 85 ? '扎实' : score >= 70 ? '良好' : score >= 60 ? '及格' : '薄弱'
  const weakText =
    weakCount > 0
      ? `识别出 ${weakCount} 个薄弱知识点，建议优先安排复盘。`
      : '暂未发现明显薄弱点，继续保持。'
  return `本次定向摸底得分 ${score} 分，已学范围掌握程度${level}。${weakText}当前目标为“${goalText}”，已为你生成专属知识点掌握度画像，可据此制定每日课表。`
}

/** 生成诊断报告：整体得分、各知识点得分、薄弱点列表与文字评估 */
export function buildDiagnosticReport(args: BuildReportArgs): DiagnosticReport {
  const { questions, nodes, goal } = args
  const total = questions.length
  const correctCount = questions.filter((q) => q.correct).length
  const overallScore = total > 0 ? Math.round((correctCount / total) * 100) : 0

  const learnedNodes = nodes.filter((n) => n.isLearned)
  const knowledgeScores: Record<string, number> = {}
  for (const n of learnedNodes) knowledgeScores[n.id] = n.masteryScore
  const weakKnowledgeIds = learnedNodes.filter((n) => n.isWeak).map((n) => n.id)

  const summary = summarize(overallScore, weakKnowledgeIds.length, goal)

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
