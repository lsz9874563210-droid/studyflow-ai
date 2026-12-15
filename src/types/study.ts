/**
 * 极简 AI 学习助手 · 核心闭环数据结构契约
 * 所有模块共用同一真相源，定义于 src/types/study.ts
 * 严格遵循 AGENTS.md 第 4 节。
 */

/* ===================== 枚举与基础类型 ===================== */

/** 学段与年级：仅限本科大一~大四 / 研究生研一~研三（强制枚举） */
export type GradeLevel =
  | 'undergrad_1'
  | 'undergrad_2'
  | 'undergrad_3'
  | 'undergrad_4'
  | 'grad_1'
  | 'grad_2'
  | 'grad_3'

export const GRADE_LABELS: Record<GradeLevel, string> = {
  undergrad_1: '本科 大一',
  undergrad_2: '本科 大二',
  undergrad_3: '本科 大三',
  undergrad_4: '本科 大四',
  grad_1: '研究生 研一',
  grad_2: '研究生 研二',
  grad_3: '研究生 研三',
}

/** 三大固定内置学科 */
export type SubjectId = 'finance' | 'advanced_math' | 'english'

export const SUBJECT_LABELS: Record<SubjectId, string> = {
  finance: '金融学',
  advanced_math: '高等数学',
  english: '英语',
}

/** 英语子方向：四六级 CET-4/6 与雅思 IELTS */
export type EnglishDirection = 'cet4' | 'cet6' | 'ielts'

export const ENGLISH_DIRECTION_LABELS: Record<EnglishDirection, string> = {
  cet4: '大学英语四级 CET-4',
  cet6: '大学英语六级 CET-6',
  ielts: '雅思 IELTS',
}

/** 目标程度 */
export type GoalLevel = 'pass' | 'proficient' | 'master'

export const GOAL_LABELS: Record<GoalLevel, string> = {
  pass: '通过 / 及格',
  proficient: '熟练掌握',
  master: '精通 / 冲高分',
}

/** 单个模型的 OpenAI 兼容配置 */
export interface ModelConfig {
  /** 服务商展示名 */
  provider: string
  /** OpenAI 兼容 Base URL，需含 /v1 */
  baseUrl: string
  /** 模型名 */
  model: string
  /** 本地加密后的 API Key（密文，非明文） */
  encryptedApiKey: string
  /** 是否启用 */
  enabled: boolean
}

/** 双模型配置：文本推理 DeepSeek + 多模态视觉 Qwen-VL */
export interface AIConfig {
  deepseek: ModelConfig
  qwenVision: ModelConfig
  /** 视觉模型是否强制走本地模拟演示模式（未填 Key 时自动为 true） */
  qwenVisionDemoMode: boolean
}

/* ===================== 账号档案 ===================== */

export interface AccountProfile {
  id: string
  nickname: string
  /** 是否游客体验模式 */
  isGuest: boolean
  /** 学段与年级 */
  grade: GradeLevel
  /** 本地加密存储的双模型配置 */
  aiConfig: AIConfig
  /** 绑定的 Supabase 云端账号 id（可选） */
  cloudUserId?: string
  /** 绑定的云端账号邮箱（可选，仅用于展示） */
  cloudEmail?: string
  /** 学习数据最后更新时间（仅学习数据变更时刷新，避免改 API Key 误判为学习数据更新） */
  studyUpdatedAt?: string
  createdAt: string
  updatedAt: string
}

/* ===================== 五态证据驱动掌握度 ===================== */

/**
 * 掌握度五态：
 * - unassessed 待测评：尚无有效作答；
 * - evaluating 正在评估：已测 1~2 次，尚未形成结论；
 * - weak 需要加强：证据充分但表现偏低，或最近连续两次遇阻；
 * - basic 基本掌握：证据充分、表现中等，或缺少进阶题独立答对；
 * - mastered 熟练掌握：证据充分、分数达标且存在进阶题独立答对。
 */
export type MasteryLevel = 'unassessed' | 'evaluating' | 'weak' | 'basic' | 'mastered'

export const MASTERY_LEVEL_LABELS: Record<MasteryLevel, string> = {
  unassessed: '待测评',
  evaluating: '正在评估',
  weak: '需要加强',
  basic: '基本掌握',
  mastered: '熟练掌握',
}

/** 复习紧迫度（与历史掌握度彻底分离，时间流逝绝不下调分数与等级） */
export type ReviewUrgency = 'normal' | 'upcoming' | 'recommended' | 'urgent'

export const REVIEW_URGENCY_LABELS: Record<ReviewUrgency, string> = {
  normal: '无需额外复习',
  upcoming: '可以安排复习',
  recommended: '建议尽快复习',
  urgent: '建议立即复习',
}

/**
 * 6 大标准错因分类（学生可手改确认，AI 识错 / 针对性再练 / 画像统计共用同一枚举）。
 * 配套中文名、短描述与教学策略见 src/lib/errorTypes.ts。
 */
export type ErrorType =
  | 'concept_gap'
  | 'formula_error'
  | 'strategy_missing'
  | 'calculation_error'
  | 'reading_error'
  | 'prerequisite_gap'

/** 单次作答证据来源 */
export type AttemptSource = 'diagnostic' | 'quiz' | 'mistake' | 'review'

/**
 * 争议题标记原因（学生认为 AI 题目 / 答案 / 解析不可信或超纲）。
 * 标记后该次作答立即从掌握度统计中排除，撤销标记后恢复计入。
 */
export type DisputeReason = 'question_error' | 'answer_error' | 'unclear_explanation' | 'out_of_scope'

export const DISPUTE_REASON_LABELS: Record<DisputeReason, string> = {
  question_error: '题目有误',
  answer_error: '答案有误',
  unclear_explanation: '解析看不懂',
  out_of_scope: '超出学习范围',
}

/** 单次作答记录：全站掌握度计算的唯一证据，attemptId 为幂等去重主键 */
export interface AttemptRecord {
  attemptId: string
  subjectId: SubjectId
  direction?: EnglishDirection
  knowledgeId: string
  difficulty: QuizDifficulty
  correct: boolean
  /** 是否查看过提示后作答 */
  usedHint: boolean
  source: AttemptSource
  /** 预留给争议题撤分：计算时自动排除 disputed === true */
  disputed?: boolean
  /** 争议原因（仅 disputed === true 时有效） */
  disputeReason?: DisputeReason
  /** 标记争议的时间（ISO） */
  disputedAt?: string
  /** 对应题目 id，便于从题目快速定位作答记录 */
  questionId?: string
  /** 6 大标准错因分类（AI 识别或学生手改确认） */
  errorType?: ErrorType
  createdAt: string
}

/* ===================== 学科大纲与知识点 ===================== */

/** 知识点节点 */
export interface KnowledgeNode {
  id: string
  subjectId: SubjectId
  chapterId: string
  name: string
  /** 是否已学（依据 LearningProgress 派生，可被覆盖） */
  isLearned: boolean
  /** 掌握度 0-100（证据驱动，无证据时为 0） */
  masteryScore: number
  /** 是否薄弱（恒等于 masteryLevel === 'weak'） */
  isWeak: boolean
  /** 最近练习时间（ISO） */
  lastPracticedAt?: string
  /** 下次建议复习时间（ISO） */
  nextReviewAt?: string
  /** 五态掌握等级 */
  masteryLevel?: MasteryLevel
  /** 有效作答证据条数 */
  evidenceCount?: number
  /** 面向学生的自然语言判断依据 */
  masteryBasis?: string
  /** 跨天再次独立答对后的稳定掌握徽章 */
  isStableMastered?: boolean
  /** 复习紧迫度 */
  reviewUrgency?: ReviewUrgency
  /** 距上次练习天数 */
  daysSincePractice?: number
}

/** 章节节点 */
export interface ChapterNode {
  id: string
  subjectId: SubjectId
  /** 章节序号，从 1 开始 */
  order: number
  title: string
  /** 可选子方向（英语） */
  direction?: EnglishDirection
  /** 该章节下的知识点 */
  knowledge: KnowledgeNode[]
}

/** 固定内置学科的完整有序教学大纲 */
export interface SubjectCurriculum {
  id: SubjectId
  name: string
  /** 学科简介 */
  description: string
  /** 英语学科可选子方向，其他学科为 undefined */
  directions?: EnglishDirection[]
  /** 有序章节列表 */
  chapters: ChapterNode[]
}

/* ===================== 学习进度 ===================== */

/**
 * 用户在某学科总大纲中的学习进度。
 * V1.2 起支持精确到知识点的已学列表与“老师今天讲到这里”锚点：
 * - 若 learnedKnowledgeIds 存在，以它为精确已学范围（优先于 currentChapterId）；
 * - 否则按旧 currentChapterId 展开该章及之前所有知识点（旧账号 / 旧快照 100% 平滑兼容）。
 */
export interface LearningProgress {
  subjectId: SubjectId
  /** 英语学科的子方向 */
  direction?: EnglishDirection
  /** 当前已学到的章节 id（旧字段，保留兼容） */
  currentChapterId: string | null
  /** 精确到知识点的已学列表（存在时优先于 currentChapterId） */
  learnedKnowledgeIds?: string[]
  /** 用户点击“老师今天讲到这里”的锚点知识点 id */
  teacherStoppedKnowledgeId?: string
  /** 账号 id */
  accountId: string
  updatedAt: string
}

/* ===================== 摸底诊断 ===================== */

export interface DiagnosticQuestion {
  id: string
  /** 题型：单选 / 简答（摸底默认全部单选以保证自动批改稳定） */
  type: 'choice' | 'short'
  /** 题干（可含 LaTeX 公式） */
  stem: string
  /** 关联知识点 id */
  knowledgeId: string
  /** 关联知识点名称（便于展示与追溯） */
  knowledgeName?: string
  /** 选择题选项（单选时为 4 项） */
  options?: string[]
  /** 学生作答（单选存选中项索引字符串，简答存文本） */
  answer: string
  /** 是否正确 */
  correct: boolean
  /** 标准答案（单选存正确项索引字符串，简答存参考答案） */
  referenceAnswer: string
  /** 解析（可含 LaTeX 公式） */
  explanation?: string
  /** 可选的逐题对错说明 */
  userCorrectnessNote?: string
  /** 对应作答证据 id，便于在摸底报告中标记争议题并撤分 */
  attemptId?: string
}

export interface DiagnosticReport {
  /** 整体掌握度 0-100 */
  overallScore: number
  /** 各知识点掌握度 {knowledgeId: score} */
  knowledgeScores: Record<string, number>
  /** 薄弱知识点 id 列表 */
  weakKnowledgeIds: string[]
  /** 文字评估 */
  summary: string
}

export interface DiagnosticSurvey {
  grade: GradeLevel
  subjectId: SubjectId
  direction?: EnglishDirection
  currentChapterId: string | null
  /** 学习目标 */
  goal: GoalLevel
  /** 每日可用分钟数（摸底时预填） */
  dailyMinutes: number
  /** 学生自述薄弱点或备考痛点（可选） */
  painPoint?: string
}

export interface DiagnosticResult {
  id: string
  accountId: string
  survey: DiagnosticSurvey
  /** 5 道摸底题 */
  questions: DiagnosticQuestion[]
  report: DiagnosticReport
  createdAt: string
}

/* ===================== 学习计划 ===================== */

export type TaskType = 'review' | 'new_chapter' | 'practice'

export interface StudyTask {
  id: string
  /** 第几天，从 1 开始 */
  dayIndex: number
  type: TaskType
  title: string
  /** 关联章节 id */
  chapterId?: string
  /** 关联知识点 id */
  knowledgeId?: string
  /** 关联章节名称 */
  chapterTitle?: string
  /** 关联知识点名称 */
  knowledgeName?: string
  /** 一句话具体学习建议 */
  description?: string
  /** 本次打卡实际反哺的掌握度分值，取消打卡时据此对称回退 */
  masteryDeltaApplied?: number
  /** 计划时长（分钟） */
  minutes: number
  /** 是否已打卡完成 */
  completed: boolean
}

export interface StudyPlan {
  id: string
  accountId: string
  subjectId: SubjectId
  direction?: EnglishDirection
  totalDays: number
  dailyMinutes: number
  goal: GoalLevel
  tasks: StudyTask[]
  /** 课表来源 */
  source?: 'deepseek' | 'public' | 'demo'
  /** 排课策略说明 */
  strategyNote?: string
  /** 排课时的已学进度基准 */
  currentChapterTitle?: string
  /** 考试日期（YYYY-MM-DD），存在时展示倒计时并可据此推算建议总天数 */
  examDate?: string
  /** 周一~周日每日可用分钟数；缺省时沿用统一 dailyMinutes */
  weeklyMinutes?: [number, number, number, number, number, number, number]
  /** 课表第 1 天对应的日期（ISO），用于把 dayIndex 映射到星期与考试倒计时 */
  startDate?: string
  createdAt: string
}

/* ===================== 错题记录 ===================== */

export type MistakeReviewStatus = 'pending' | 'reviewing' | 'mastered'

export interface MistakeRecord {
  id: string
  accountId: string
  subjectId: SubjectId
  /** 英语学科的子方向 */
  direction?: EnglishDirection
  /** 原图 / 手写图 DataURL（仅旧数据兼容，新数据只存 imageKey） */
  imageDataUrl?: string
  /** IndexedDB 图像键（大图不入 LocalStorage） */
  imageKey?: string
  /** 识别出的 LaTeX 题干 */
  recognizedLatex: string
  /** 错因诊断 */
  errorDiagnosis: string
  /** 标准解析 */
  standardSolution: string
  /** 关联知识点 id 列表 */
  knowledgeIds: string[]
  /** 是否来自视觉演示模式 */
  isDemo: boolean
  reviewStatus: MistakeReviewStatus
  /** 用户补充的卡壳点 / 自述错因 */
  userNote?: string
  /** 收录时对每个关联知识点实际扣减的分数 */
  penaltyApplied?: number
  /** 标记已掌握时对每个关联知识点回升的分数 */
  masteredBonusApplied?: number
  /** 标记已掌握时每个关联知识点实际增加的分数（封顶截断后精确回退依据） */
  masteredDeltas?: Record<string, number>
  /** 6 大标准错因分类（AI 识别或学生手改确认） */
  errorType?: ErrorType
  /** 学生是否已手动确认 / 修改过错因（避免 AI 误判反复覆盖） */
  errorTypeConfirmed?: boolean
  createdAt: string
}

/* ===================== 课堂笔记 ===================== */

/**
 * B 站学习视频引用（V1.2.4 边看边记）。
 * 只保存官方外链所需的最小信息：不保存音视频流、不保存字幕、不做任何接口抓取。
 */
export interface BilibiliVideoRef {
  /** 标准 BV 号（BV + 10 位字母数字） */
  bvid: string
  /** 分集号（P），默认 1 */
  page: number
  /** 起始播放秒数（可选） */
  startSeconds?: number
  /** 规范化的 B 站原页链接 */
  url: string
  /** B 站官方标准外链嵌入地址 */
  embedUrl: string
  /** 学生自填或从分享文案提取的标题（可选） */
  title?: string
}

/** 结构化公式速查卡片 */
export interface FormulaItem {
  /** 公式 / 结构名称 */
  name: string
  /** LaTeX 源码 */
  latex: string
  /** 适用条件或使用提示 */
  note: string
}

export interface LectureNote {
  id: string
  accountId: string
  subjectId: SubjectId
  /** 英语学科的子方向 */
  direction?: EnglishDirection
  /** 课堂总结标题 */
  title?: string
  /** 来源：字幕 / 讲义 / 音频文本 */
  source: string
  /** 原始文本 */
  rawText: string
  /** 核心知识大纲 */
  outline: string[]
  /** 重要公式速查卡片（LaTeX 数组） */
  formulaCards: string[]
  /** 结构化公式速查卡片 */
  formulaItems?: FormulaItem[]
  /** 高频考点 */
  highFreqPoints: string[]
  /** 关联学科章节 id */
  chapterId?: string
  /** 关联章节名称 */
  chapterTitle?: string
  /** 关联的 B 站学习视频（边看边记，可选） */
  bilibiliVideo?: BilibiliVideoRef
  /** 总结来源：个人 DeepSeek Key / 公共免费体验通道 / 本地演示 */
  sourceType?: 'deepseek' | 'public' | 'demo'
  createdAt: string
}

/* ===================== 出题考考我 / 手写逐行批改（模块 5） ===================== */

/** 题目难度：基础 / 进阶 / 挑战 */
export type QuizDifficulty = 'basic' | 'intermediate' | 'challenge'

export const QUIZ_DIFFICULTY_LABELS: Record<QuizDifficulty, string> = {
  basic: '基础',
  intermediate: '进阶',
  challenge: '挑战',
}

/** 出题模式：薄弱点智能出题 / 按指定章节出题 */
export type QuizMode = 'weak_points' | 'chapter'

export const QUIZ_MODE_LABELS: Record<QuizMode, string> = {
  weak_points: '专练我的薄弱点',
  chapter: '按章节出题',
}

/** 题型组合：混合测验 / 专项手写推导 / 快速单选 */
export type QuizTypePreset = 'mixed' | 'subjective' | 'choice'

export const QUIZ_TYPE_PRESET_LABELS: Record<QuizTypePreset, string> = {
  mixed: '混合测验（2 选择 + 1 主观手写）',
  subjective: '专项手写推导（2 主观）',
  choice: '快速单选（4 选择）',
}

/** 单道自适应题目 */
export interface QuizQuestion {
  id: string
  type: 'choice' | 'subjective'
  difficulty: QuizDifficulty
  /** 题干（支持 KaTeX） */
  stem: string
  /** 选择题 4 个选项 */
  options?: string[]
  /** 选择题为正确选项索引字符串 '0'..'3'；主观题为标准答案与核心步骤 LaTeX */
  referenceAnswer: string
  /** 完整解析（支持 KaTeX） */
  explanation: string
  /** 主观题可选解题提示 */
  hint?: string
  chapterId: string
  chapterTitle: string
  knowledgeId: string
  knowledgeName: string
}

export type HandwritingStepStatus = 'correct' | 'error' | 'warning'

export const HANDWRITING_STEP_LABELS: Record<HandwritingStepStatus, string> = {
  correct: '正确',
  error: '错误定位',
  warning: '需完善',
}

/** 逐行推导批改的单个步骤 */
export interface HandwritingStepFeedback {
  /** 识别出的该行表达式 / 句子（支持 KaTeX） */
  step: string
  status: HandwritingStepStatus
  /** 该行点评 */
  comment: string
}

/** 手写稿 / 文本作答的逐行批改结果 */
export interface HandwritingGradeResult {
  isCorrect: boolean
  /** 综合得分 0-100 */
  score: number
  recognizedSteps: HandwritingStepFeedback[]
  errorSummary: string
  standardSolution: string
  /** V1.2：6 大标准错因分类（仅答错时给出，用于针对性再练） */
  errorType?: ErrorType
  /** 是否来自视觉演示模式 */
  isDemo: boolean
  /** 是否来自公共免费体验通道（而非个人 API Key） */
  isPublic?: boolean
  /** 已配置模型但真实调用失败时的中文原因（页面据此提示，而非静默降级） */
  fallbackReason?: string
}

/* ===================== 历史练习记录（离线免费回看） ===================== */

/** 历史练习中单题的作答快照 */
export interface QuizHistoryAnswer {
  /** 选择题选中的选项索引 */
  selected?: number
  /** 主观题文本作答 */
  text?: string
  correct: boolean
  /** 主观题得分 */
  score?: number
  /** 主观题逐行批改结果 */
  grade?: HandwritingGradeResult
  /** 该题是否已标记争议（争议题暂不计入掌握度） */
  disputed?: boolean
  /** 争议原因 */
  disputeReason?: DisputeReason
}

/** 一组已完成练习的归档记录（不重复消耗 AI 额度即可回看原题与解析） */
export interface QuizHistoryRecord {
  id: string
  subjectId: SubjectId
  direction?: EnglishDirection
  title: string
  difficulty: QuizDifficulty
  mode: QuizMode
  questions: QuizQuestion[]
  userAnswers: Record<string, QuizHistoryAnswer>
  correctCount: number
  totalCount: number
  completedAt: string
}

/* ===================== 按账号隔离的学习状态存储 ===================== */

/**
 * 单个账号的学习状态（LocalStorage 持久化，按账号 id 隔离）。
 * - progressByKey / knowledgeByKey 的 key 由 curriculum.progressKey 生成。
 * - diagnostics 仅保留最近 10 次摸底记录，便于复盘与查看上次报告。
 */
export interface AccountStudyData {
  progressByKey: Record<string, LearningProgress>
  knowledgeByKey: Record<string, KnowledgeNode[]>
  /** 每个学科 / 英语子方向的最新课表 */
  plansByKey: Record<string, StudyPlan>
  diagnostics: DiagnosticResult[]
  /** 错题本（图片存 IndexedDB，此处只存元数据） */
  mistakes: MistakeRecord[]
  /** 课堂总结与公式速查卡 */
  lectureNotes: LectureNote[]
  /** 全站作答证据（掌握度唯一真相源） */
  attempts?: AttemptRecord[]
  /** 历史练习记录（每账号最多保留最近 10 组） */
  quizHistory?: QuizHistoryRecord[]
  /** 7 天示例学习档案版本号（仅游客示例档案使用，便于一键重置与升级） */
  demoProfileVersion?: number
  /** 学习数据最后更新时间（ISO），用于云端时间戳对比同步 */
  updatedAt?: string
}

export function createEmptyAccountStudyData(): AccountStudyData {
  return {
    progressByKey: {},
    knowledgeByKey: {},
    plansByKey: {},
    diagnostics: [],
    mistakes: [],
    lectureNotes: [],
    attempts: [],
    quizHistory: [],
  }
}

/* ===================== 本地账号存储 ===================== */

/** 存于 localStorage 的全部账号档案 */
export interface AccountStore {
  /** 当前激活账号 id */
  activeAccountId: string
  accounts: AccountProfile[]
}
