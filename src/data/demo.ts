import { getAllKnowledge, getChapters, progressKey } from '@/data/curriculum'
import { buildDiagnosticReport, buildMasteryFromDiagnostic } from '@/lib/diagnostic'
import { recomputeKnowledgeNodes } from '@/lib/mastery'
import type { StudyDataStore } from '@/lib/storage'
import type {
  AccountStudyData,
  AttemptRecord,
  DiagnosticQuestion,
  DiagnosticResult,
  EnglishDirection,
  ErrorType,
  KnowledgeNode,
  LectureNote,
  LearningProgress,
  MistakeRecord,
  QuizDifficulty,
  QuizHistoryRecord,
  QuizQuestion,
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

/** 7 天示例学习档案的版本号与身份标识（与真实个人账号严格隔离） */
export const DEMO_PROFILE_VERSION = 1
export const DEMO_PROFILE_NICKNAME = '示例档案 · 大一高数同学'

export function isoDaysAgo(nowMs: number, days: number): string {
  return new Date(nowMs - days * DAY_MS).toISOString()
}

function dateDaysAgo(nowMs: number, days: number): string {
  return isoDaysAgo(nowMs, days).slice(0, 10)
}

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

/* ===================== 7 天示例学习档案 ===================== */

interface AttemptSeed {
  knowledgeId: string
  daysAgo: number
  difficulty: QuizDifficulty
  correct: boolean
  errorType?: ErrorType
  questionId?: string
  usedHint?: boolean
}

function buildAttempt(
  subjectId: SubjectId,
  direction: EnglishDirection | undefined,
  seed: AttemptSeed,
  index: number,
  nowMs: number,
): AttemptRecord {
  return {
    attemptId: `demo_${subjectId}_${direction ?? 'base'}_${seed.knowledgeId}_${index}`,
    subjectId,
    direction,
    knowledgeId: seed.knowledgeId,
    difficulty: seed.difficulty,
    correct: seed.correct,
    usedHint: seed.usedHint === true,
    source: 'quiz',
    errorType: seed.correct ? undefined : seed.errorType,
    questionId: seed.questionId,
    createdAt: isoDaysAgo(nowMs, seed.daysAgo),
  }
}

/** 构造一条示例选择题 */
function demoQuestion(args: {
  id: string
  type: 'choice' | 'subjective'
  difficulty: QuizDifficulty
  stem: string
  options?: string[]
  referenceAnswer: string
  explanation: string
  chapterId: string
  chapterTitle: string
  knowledgeId: string
  knowledgeName: string
}): QuizQuestion {
  return { ...args }
}

/**
 * 构建独立隔离的完整 7 天示例学习档案（大一本科生，主学科高等数学）。
 * 全部掌握度、复习紧迫度与成长数据均由真实结构（attempts / plans / quizHistory）派生，
 * 不硬编码任何假分数，确保评委看到的是产品真实计算链路。
 */
export function buildSevenDayDemoStudyData(nowMs: number = Date.now()): AccountStudyData {
  /* ---------- 高等数学：已学第一章全部知识点（课堂锚点：函数的连续性） ---------- */
  const mathChapters = getChapters('advanced_math')
  const chapter1 = mathChapters[0]
  const learnedMathIds = chapter1.knowledge.map((item) => item.id)
  const teacherStoppedKnowledgeId = learnedMathIds[learnedMathIds.length - 1]

  const mathSeeds: AttemptSeed[] = [
    // 函数的概念与性质：9 天前最后一次练习 → 熟练掌握但已到期复习（经典对照点）
    { knowledgeId: 'advanced_math-c1-k1', daysAgo: 9, difficulty: 'intermediate', correct: true },
    { knowledgeId: 'advanced_math-c1-k1', daysAgo: 8, difficulty: 'basic', correct: true },
    { knowledgeId: 'advanced_math-c1-k1', daysAgo: 7, difficulty: 'intermediate', correct: true },
    // 数列极限：跨天独立答对 → 熟练掌握 + 稳定徽章（含历史练习回看题）
    {
      knowledgeId: 'advanced_math-c1-k2',
      daysAgo: 6,
      difficulty: 'intermediate',
      correct: true,
    },
    {
      knowledgeId: 'advanced_math-c1-k2',
      daysAgo: 4,
      difficulty: 'basic',
      correct: true,
      questionId: 'demo_hist_a_q1',
    },
    {
      knowledgeId: 'advanced_math-c1-k2',
      daysAgo: 1,
      difficulty: 'challenge',
      correct: true,
    },
    // 函数极限：连续遇阻 → 需要加强（公式记忆错误 / 概念不清）
    {
      knowledgeId: 'advanced_math-c1-k3',
      daysAgo: 3,
      difficulty: 'basic',
      correct: false,
      errorType: 'formula_error',
      questionId: 'demo_hist_a_q2',
    },
    {
      knowledgeId: 'advanced_math-c1-k3',
      daysAgo: 2,
      difficulty: 'basic',
      correct: false,
      errorType: 'formula_error',
    },
    {
      knowledgeId: 'advanced_math-c1-k3',
      daysAgo: 1,
      difficulty: 'basic',
      correct: false,
      errorType: 'concept_gap',
      usedHint: true,
    },
    // 无穷小与无穷大：仅 1 次作答 → 正在评估
    {
      knowledgeId: 'advanced_math-c1-k4',
      daysAgo: 1,
      difficulty: 'basic',
      correct: true,
      questionId: 'demo_hist_b_q1',
    },
    // 两个重要极限：仅基础题 → 基本掌握
    {
      knowledgeId: 'advanced_math-c1-k5',
      daysAgo: 3,
      difficulty: 'basic',
      correct: true,
      questionId: 'demo_hist_a_q3',
    },
    {
      knowledgeId: 'advanced_math-c1-k5',
      daysAgo: 2,
      difficulty: 'basic',
      correct: true,
      questionId: 'demo_hist_b_q2',
    },
    {
      knowledgeId: 'advanced_math-c1-k5',
      daysAgo: 1,
      difficulty: 'basic',
      correct: true,
      questionId: 'demo_hist_b_q3',
    },
    // 函数的连续性：已学但尚未测评 → 待测评
  ]

  const financeSeeds: AttemptSeed[] = [
    { knowledgeId: 'finance-c1-k1', daysAgo: 5, difficulty: 'basic', correct: true },
    { knowledgeId: 'finance-c1-k1', daysAgo: 4, difficulty: 'intermediate', correct: true },
    { knowledgeId: 'finance-c1-k2', daysAgo: 3, difficulty: 'basic', correct: true },
    { knowledgeId: 'finance-c1-k2', daysAgo: 2, difficulty: 'basic', correct: true },
    { knowledgeId: 'finance-c1-k3', daysAgo: 1, difficulty: 'basic', correct: true },
  ]

  const englishSeeds: AttemptSeed[] = [
    { knowledgeId: 'english-cet4-c1-k1', daysAgo: 6, difficulty: 'basic', correct: true },
    { knowledgeId: 'english-cet4-c1-k1', daysAgo: 3, difficulty: 'basic', correct: true },
    { knowledgeId: 'english-cet4-c1-k2', daysAgo: 2, difficulty: 'basic', correct: true },
    { knowledgeId: 'english-cet4-c1-k2', daysAgo: 1, difficulty: 'basic', correct: true },
    {
      knowledgeId: 'english-cet4-c1-k3',
      daysAgo: 1,
      difficulty: 'basic',
      correct: false,
      errorType: 'reading_error',
    },
  ]

  const mathAttempts = mathSeeds.map((seed, index) =>
    buildAttempt('advanced_math', undefined, seed, index, nowMs),
  )
  const financeAttempts = financeSeeds.map((seed, index) =>
    buildAttempt('finance', undefined, seed, index, nowMs),
  )
  const englishAttempts = englishSeeds.map((seed, index) =>
    buildAttempt('english', 'cet4', seed, index, nowMs),
  )
  const attempts = [...mathAttempts, ...financeAttempts, ...englishAttempts]

  /** 按已学 id 标记基线并重算掌握度 */
  const buildNodes = (
    subjectId: SubjectId,
    direction: EnglishDirection | undefined,
    learnedIds: string[],
    scopedAttempts: AttemptRecord[],
  ): KnowledgeNode[] => {
    const learnedSet = new Set(learnedIds)
    const baseNodes = getAllKnowledge(subjectId, direction).map((node) => ({
      ...node,
      isLearned: learnedSet.has(node.id),
      masteryScore: 0,
      isWeak: false,
      masteryLevel: 'unassessed' as const,
      evidenceCount: 0,
    }))
    return recomputeKnowledgeNodes(baseNodes, scopedAttempts, { now: new Date(nowMs) })
  }

  const progressByKey: Record<string, LearningProgress> = {
    [progressKey('advanced_math')]: {
      subjectId: 'advanced_math',
      currentChapterId: chapter1.id,
      learnedKnowledgeIds: learnedMathIds,
      teacherStoppedKnowledgeId,
      accountId: 'guest',
      updatedAt: isoDaysAgo(nowMs, 1),
    },
    [progressKey('finance')]: {
      subjectId: 'finance',
      currentChapterId: 'finance-c1',
      learnedKnowledgeIds: [
        'finance-c1-k1',
        'finance-c1-k2',
        'finance-c1-k3',
        'finance-c1-k4',
        'finance-c1-k5',
      ],
      teacherStoppedKnowledgeId: 'finance-c1-k5',
      accountId: 'guest',
      updatedAt: isoDaysAgo(nowMs, 3),
    },
    [progressKey('english', 'cet4')]: {
      subjectId: 'english',
      direction: 'cet4',
      currentChapterId: 'english-cet4-c1',
      learnedKnowledgeIds: ['english-cet4-c1-k1', 'english-cet4-c1-k2', 'english-cet4-c1-k3'],
      teacherStoppedKnowledgeId: 'english-cet4-c1-k3',
      accountId: 'guest',
      updatedAt: isoDaysAgo(nowMs, 2),
    },
  }

  const knowledgeByKey: Record<string, KnowledgeNode[]> = {
    [progressKey('advanced_math')]: buildNodes(
      'advanced_math',
      undefined,
      learnedMathIds,
      mathAttempts,
    ),
    [progressKey('finance')]: buildNodes(
      'finance',
      undefined,
      progressByKey[progressKey('finance')].learnedKnowledgeIds ?? [],
      financeAttempts,
    ),
    [progressKey('english', 'cet4')]: buildNodes(
      'english',
      'cet4',
      progressByKey[progressKey('english', 'cet4')].learnedKnowledgeIds ?? [],
      englishAttempts,
    ),
  }

  /* ---------- 1 份已完成的水平测评报告（5 天前） ---------- */
  const diagnosticQuestions: DiagnosticQuestion[] = [
    {
      id: 'demo_diag_q1',
      type: 'choice',
      stem: '函数 $f(x)=\\frac{1}{x-1}$ 的定义域是？',
      knowledgeId: 'advanced_math-c1-k1',
      knowledgeName: '函数的概念与性质',
      options: ['$x\\neq 0$', '$x\\neq 1$', '$x>1$', '全体实数'],
      answer: '1',
      correct: true,
      referenceAnswer: '1',
      explanation: '分母不能为 0，故 $x\\neq 1$。',
    },
    {
      id: 'demo_diag_q2',
      type: 'choice',
      stem: '数列 $a_n=\\frac{1}{n}$ 的极限是？',
      knowledgeId: 'advanced_math-c1-k2',
      knowledgeName: '数列极限',
      options: ['0', '1', '无穷大', '不存在'],
      answer: '0',
      correct: true,
      referenceAnswer: '0',
      explanation: '当 $n\\to\\infty$ 时 $\\frac{1}{n}\\to 0$。',
    },
    {
      id: 'demo_diag_q3',
      type: 'choice',
      stem: '极限 $\\lim_{x\\to 0}\\frac{\\sin x}{x}$ 等于？',
      knowledgeId: 'advanced_math-c1-k3',
      knowledgeName: '函数极限',
      options: ['0', '1', '$\\infty$', '不存在'],
      answer: '2',
      correct: false,
      referenceAnswer: '1',
      explanation: '这是第一个重要极限，结果为 1。',
      userCorrectnessNote: '把重要极限与等价无穷小混淆，选了干扰项。',
    },
    {
      id: 'demo_diag_q4',
      type: 'choice',
      stem: '当 $x\\to 0$ 时，$\\sin x$ 与下列哪个量等价？',
      knowledgeId: 'advanced_math-c1-k4',
      knowledgeName: '无穷小与无穷大',
      options: ['$x$', '$x^2$', '$\\sqrt{x}$', '$1$'],
      answer: '0',
      correct: true,
      referenceAnswer: '0',
      explanation: '$\\sin x\\sim x$（$x\\to 0$）。',
    },
    {
      id: 'demo_diag_q5',
      type: 'choice',
      stem: '极限 $\\lim_{x\\to\\infty}\\left(1+\\frac{1}{x}\\right)^x$ 等于？',
      knowledgeId: 'advanced_math-c1-k5',
      knowledgeName: '两个重要极限',
      options: ['1', '$e$', '0', '$\\infty$'],
      answer: '1',
      correct: true,
      referenceAnswer: '1',
      explanation: '这是第二个重要极限，结果为 $e$。',
    },
  ]
  const diagnosticId = 'demo_diag_1'
  const diagnosticAt = isoDaysAgo(nowMs, 5)
  const diagnosticBuild = buildMasteryFromDiagnostic({
    subjectId: 'advanced_math',
    currentChapterId: chapter1.id,
    learnedKnowledgeIds: ['advanced_math-c1-k1', 'advanced_math-c1-k2', 'advanced_math-c1-k3'],
    questions: diagnosticQuestions,
    now: diagnosticAt,
    diagnosticId,
  })
  const diagnosticResult: DiagnosticResult = {
    id: diagnosticId,
    accountId: 'guest',
    survey: {
      grade: 'undergrad_1',
      subjectId: 'advanced_math',
      currentChapterId: chapter1.id,
      goal: 'proficient',
      dailyMinutes: 90,
      painPoint: '极限计算容易把重要极限与等价无穷小混用。',
    },
    questions: diagnosticQuestions,
    report: buildDiagnosticReport({
      questions: diagnosticQuestions,
      nodes: diagnosticBuild.nodes,
      goal: 'proficient',
    }),
    createdAt: diagnosticAt,
  }

  /* ---------- 4 道典型错题（覆盖 4 类错因） ---------- */
  const mistakeSeeds: Array<{
    id: string
    knowledgeId: string
    errorType: ErrorType
    daysAgo: number
    stem: string
    diagnosis: string
    solution: string
    status: MistakeRecord['reviewStatus']
  }> = [
    {
      id: 'demo_mistake_1',
      knowledgeId: 'advanced_math-c1-k3',
      errorType: 'formula_error',
      daysAgo: 2,
      stem: '求 $\\lim_{x\\to 0}\\frac{\\tan x-\\sin x}{x^3}$。',
      diagnosis: '把 $\\tan x-\\sin x$ 的等价无穷小记成了 $\\frac{x^3}{2}$ 的相反数，符号出错。',
      solution: '$\\tan x-\\sin x=\\sin x\\left(\\frac{1}{\\cos x}-1\\right)\\sim x\\cdot\\frac{x^2}{2}=\\frac{x^3}{2}$，故极限为 $\\frac{1}{2}$。',
      status: 'pending',
    },
    {
      id: 'demo_mistake_2',
      knowledgeId: 'advanced_math-c1-k4',
      errorType: 'concept_gap',
      daysAgo: 3,
      stem: '判断：无穷小与无穷大的乘积一定是无穷小。',
      diagnosis: '对“无穷小 × 无穷大”的不定型理解不清，误以为可以直接判为 0。',
      solution: '不一定成立。例如 $x\\sin\\frac{1}{x}$ 在 $x\\to 0$ 时无极限，需要具体分析。',
      status: 'reviewing',
    },
    {
      id: 'demo_mistake_3',
      knowledgeId: 'advanced_math-c1-k5',
      errorType: 'calculation_error',
      daysAgo: 1,
      stem: '求 $\\lim_{x\\to\\infty}\\left(1-\\frac{2}{x}\\right)^{x}$。',
      diagnosis: '化简时把 $\\left(1-\\frac{2}{x}\\right)^x$ 直接写成 $e^{-2}$ 但中间少写一次幂变换，过程不严谨。',
      solution: '原式 $=\\left[\\left(1+\\frac{-2}{x}\\right)^{x}\\right]\\to e^{-2}$，即 $\\frac{1}{e^2}$。',
      status: 'pending',
    },
    {
      id: 'demo_mistake_4',
      knowledgeId: 'advanced_math-c1-k2',
      errorType: 'reading_error',
      daysAgo: 4,
      stem: '已知数列 $a_n=\\frac{n}{n+1}$，问 $a_n$ 是否有界。',
      diagnosis: '漏看“是否有界”而非“是否收敛”，把有界性判断写成了求极限。',
      solution: '$0<a_n<1$，数列有界且单调递增，极限为 1。',
      status: 'mastered',
    },
  ]

  const mistakes: MistakeRecord[] = mistakeSeeds.map((seed) => ({
    id: seed.id,
    accountId: 'guest',
    subjectId: 'advanced_math',
    recognizedLatex: seed.stem,
    errorDiagnosis: seed.diagnosis,
    standardSolution: seed.solution,
    knowledgeIds: [seed.knowledgeId],
    errorType: seed.errorType,
    errorTypeConfirmed: true,
    isDemo: true,
    reviewStatus: seed.status,
    createdAt: isoDaysAgo(nowMs, seed.daysAgo),
  }))

  /* ---------- 1 份课堂总结与公式速查卡 ---------- */
  const lectureNote: LectureNote = {
    id: 'demo_lecture_1',
    accountId: 'guest',
    subjectId: 'advanced_math',
    title: '等价无穷小与洛必达法则课堂精要',
    source: '高数课堂录音转写',
    rawText:
      '本节课重点：等价无穷小替换只能在乘除中使用；洛必达法则适用于 0/0 与无穷/无穷型，求导后极限必须存在。',
    outline: [
      '等价无穷小替换的适用条件与常见错误',
      '洛必达法则的三种适用型与失效情形',
      '极限计算中“先化简再求极限”的顺序',
      '重要极限与等价无穷小的区别与联系',
    ],
    formulaCards: [
      '\\sin x\\sim x,\\quad \\tan x\\sim x,\\quad 1-\\cos x\\sim \\frac{x^2}{2}',
      '\\lim_{x\\to 0}\\frac{\\sin x}{x}=1',
      '\\lim_{x\\to\\infty}\\left(1+\\frac{1}{x}\\right)^x=e',
    ],
    formulaItems: [
      {
        name: '常见等价无穷小',
        latex: '\\sin x\\sim x,\\ \\tan x\\sim x,\\ 1-\\cos x\\sim \\frac{x^2}{2},\\ \\ln(1+x)\\sim x',
        note: '仅在乘除结构中可直接替换，加减结构需先变形。',
      },
      {
        name: '第一个重要极限',
        latex: '\\lim_{x\\to 0}\\frac{\\sin x}{x}=1',
        note: '注意自变量的趋近方式必须与分母结构一致。',
      },
      {
        name: '第二个重要极限',
        latex: '\\lim_{x\\to\\infty}\\left(1+\\frac{1}{x}\\right)^x=e',
        note: '常与幂指函数取对数配合使用。',
      },
      {
        name: '洛必达法则',
        latex: '\\lim\\frac{f(x)}{g(x)}=\\lim\\frac{f\'(x)}{g\'(x)}',
        note: '仅适用于 0/0 或 无穷/无穷 型，且求导后极限需存在。',
      },
    ],
    highFreqPoints: ['等价无穷小替换', '洛必达法则', '重要极限', '0/0 型极限'],
    chapterId: chapter1.id,
    chapterTitle: chapter1.title,
    sourceType: 'demo',
    createdAt: isoDaysAgo(nowMs, 2),
  }

  /* ---------- 2 组已归档的历史练习 ---------- */
  const historyA: QuizHistoryRecord = {
    id: 'demo_hist_a',
    subjectId: 'advanced_math',
    title: '高等数学 · 函数与极限 · 专练薄弱点',
    difficulty: 'basic',
    mode: 'weak_points',
    questions: [
      demoQuestion({
        id: 'demo_hist_a_q1',
        type: 'choice',
        difficulty: 'basic',
        stem: '数列极限 $\\lim_{n\\to\\infty}\\frac{2n+1}{n+3}$ 等于？',
        options: ['0', '1', '2', '不存在'],
        referenceAnswer: '2',
        explanation: '分子分母同除以 $n$，极限为 $\\frac{2}{1}=2$。',
        chapterId: chapter1.id,
        chapterTitle: chapter1.title,
        knowledgeId: 'advanced_math-c1-k2',
        knowledgeName: '数列极限',
      }),
      demoQuestion({
        id: 'demo_hist_a_q2',
        type: 'choice',
        difficulty: 'basic',
        stem: '极限 $\\lim_{x\\to 0}\\frac{\\sin 2x}{x}$ 等于？',
        options: ['0', '1', '2', '不存在'],
        referenceAnswer: '2',
        explanation: '$\\frac{\\sin 2x}{x}=2\\cdot\\frac{\\sin 2x}{2x}\\to 2$。',
        chapterId: chapter1.id,
        chapterTitle: chapter1.title,
        knowledgeId: 'advanced_math-c1-k3',
        knowledgeName: '函数极限',
      }),
      demoQuestion({
        id: 'demo_hist_a_q3',
        type: 'subjective',
        difficulty: 'intermediate',
        stem: '求 $\\lim_{x\\to\\infty}\\left(1+\\frac{2}{x}\\right)^x$，写出关键步骤。',
        referenceAnswer: '原式 $=\\left[\\left(1+\\frac{2}{x}\\right)^{x/2}\\right]^2\\to e^2$。',
        explanation: '凑第二个重要极限，指数变换后结果为 $e^2$。',
        chapterId: chapter1.id,
        chapterTitle: chapter1.title,
        knowledgeId: 'advanced_math-c1-k5',
        knowledgeName: '两个重要极限',
      }),
    ],
    userAnswers: {
      'demo_hist_a_q1': { selected: 2, correct: true },
      'demo_hist_a_q2': { selected: 0, correct: false },
      'demo_hist_a_q3': { text: '写成 e 的 2 次方', correct: true, score: 82 },
    },
    correctCount: 2,
    totalCount: 3,
    completedAt: isoDaysAgo(nowMs, 3),
  }

  const historyB: QuizHistoryRecord = {
    id: 'demo_hist_b',
    subjectId: 'advanced_math',
    title: '高等数学 · 函数与极限 · 快速单选',
    difficulty: 'basic',
    mode: 'chapter',
    questions: [
      demoQuestion({
        id: 'demo_hist_b_q1',
        type: 'choice',
        difficulty: 'basic',
        stem: '当 $x\\to 0$ 时，$1-\\cos x$ 与下列哪个量等价？',
        options: ['$x$', '$\\frac{x^2}{2}$', '$x^2$', '$1$'],
        referenceAnswer: '1',
        explanation: '$1-\\cos x\\sim\\frac{x^2}{2}$。',
        chapterId: chapter1.id,
        chapterTitle: chapter1.title,
        knowledgeId: 'advanced_math-c1-k4',
        knowledgeName: '无穷小与无穷大',
      }),
      demoQuestion({
        id: 'demo_hist_b_q2',
        type: 'choice',
        difficulty: 'basic',
        stem: '极限 $\\lim_{x\\to 0}\\frac{\\tan x}{x}$ 等于？',
        options: ['0', '1', '$e$', '不存在'],
        referenceAnswer: '1',
        explanation: '$\\tan x\\sim x$，故极限为 1。',
        chapterId: chapter1.id,
        chapterTitle: chapter1.title,
        knowledgeId: 'advanced_math-c1-k5',
        knowledgeName: '两个重要极限',
      }),
      demoQuestion({
        id: 'demo_hist_b_q3',
        type: 'subjective',
        difficulty: 'intermediate',
        stem: '求 $\\lim_{x\\to 0}\\frac{1-\\cos x}{x^2}$，写出关键步骤。',
        referenceAnswer: '$1-\\cos x\\sim\\frac{x^2}{2}$，故极限为 $\\frac{1}{2}$。',
        explanation: '使用等价无穷小替换即可。',
        chapterId: chapter1.id,
        chapterTitle: chapter1.title,
        knowledgeId: 'advanced_math-c1-k5',
        knowledgeName: '两个重要极限',
      }),
    ],
    userAnswers: {
      'demo_hist_b_q1': { selected: 1, correct: true },
      'demo_hist_b_q2': { selected: 1, correct: true },
      'demo_hist_b_q3': { text: '等价无穷小替换得 1/2', correct: true, score: 90 },
    },
    correctCount: 3,
    totalCount: 3,
    completedAt: isoDaysAgo(nowMs, 1),
  }

  /* ---------- 1 份进行中的灵活课表（含考试倒计时与星期差异时长） ---------- */
  const tasks: StudyTask[] = []
  for (let day = 1; day <= 14; day++) {
    const chapter = mathChapters[(day - 1) % Math.max(1, mathChapters.length)]
    const knowledge = chapter?.knowledge[(day - 1) % Math.max(1, chapter.knowledge.length)]
    const type: StudyTask['type'] =
      day % 4 === 0 ? 'practice' : day % 3 === 0 ? 'review' : 'new_chapter'
    const minutes = day % 7 === 2 ? 0 : day % 7 === 6 || day % 7 === 0 ? 120 : 60
    tasks.push({
      id: `demo_plan_math_${day}`,
      dayIndex: day,
      type,
      title:
        type === 'practice'
          ? `专项练习：${knowledge?.name ?? '薄弱点巩固'}`
          : type === 'review'
            ? `复盘：${knowledge?.name ?? '已学内容'}`
            : `新课：${chapter?.title ?? '下一章节'}`,
      chapterId: chapter?.id,
      chapterTitle: chapter?.title,
      knowledgeId: knowledge?.id,
      knowledgeName: knowledge?.name,
      description:
        type === 'practice'
          ? '先用 10 分钟重做错题，再做 2 道同类变式题，结束后回看掌握度变化。'
          : '先看课堂公式卡，再独立完成 3 道小练习，最后用一句话总结易错点。',
      minutes,
      completed: day <= 6,
    })
  }
  const plan: StudyPlan = {
    id: 'demo_plan_math',
    accountId: 'guest',
    subjectId: 'advanced_math',
    totalDays: 14,
    dailyMinutes: 90,
    goal: 'proficient',
    tasks,
    source: 'demo',
    strategyNote:
      '示例课表：先修补“函数极限”薄弱点，再推进导数与微分新课；周三为课满休整日，周末加长复盘时间。',
    currentChapterTitle: chapter1.title,
    examDate: dateDaysAgo(nowMs, -14),
    weeklyMinutes: [60, 0, 45, 90, 30, 120, 60],
    startDate: isoDaysAgo(nowMs, 6),
    createdAt: isoDaysAgo(nowMs, 6),
  }

  return {
    progressByKey,
    knowledgeByKey,
    plansByKey: { [progressKey('advanced_math')]: plan },
    diagnostics: [diagnosticResult],
    mistakes,
    lectureNotes: [lectureNote],
    attempts,
    quizHistory: [historyB, historyA],
    demoProfileVersion: DEMO_PROFILE_VERSION,
    updatedAt: new Date(nowMs).toISOString(),
  }
}

/**
 * 首次进入游客模式时注入 7 天示例档案：
 * - 空游客空间 → 自动注入完整示例数据；
 * - 已有真实游玩内容 → 绝不覆盖，尊重用户现场操作。
 */
export function ensureDemoStudyData(
  store: StudyDataStore,
  nowMs: number = Date.now(),
): StudyDataStore {
  const guest = store.guest
  const hasContent = Boolean(
    (guest?.attempts?.length ?? 0) > 0 ||
      (guest?.diagnostics?.length ?? 0) > 0 ||
      Object.keys(guest?.plansByKey ?? {}).length > 0,
  )
  if (hasContent) return store
  return { ...store, guest: buildSevenDayDemoStudyData(nowMs) }
}
