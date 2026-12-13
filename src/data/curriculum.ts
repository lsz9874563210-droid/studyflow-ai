import type {
  ChapterNode,
  EnglishDirection,
  KnowledgeNode,
  SubjectCurriculum,
  SubjectId,
} from '@/types/study'

/** 构造单个知识点（默认未学、掌握度 0，由诊断/练习动态写入） */
function kn(subjectId: SubjectId, chapterId: string, order: number, name: string): KnowledgeNode {
  return {
    id: `${chapterId}-k${order}`,
    subjectId,
    chapterId,
    name,
    isLearned: false,
    masteryScore: 0,
    isWeak: false,
  }
}

/** 构造章节 */
function ch(
  subjectId: SubjectId,
  order: number,
  title: string,
  knowledgeNames: string[],
  direction?: EnglishDirection,
): ChapterNode {
  const chapterId = direction ? `${subjectId}-${direction}-c${order}` : `${subjectId}-c${order}`
  return {
    id: chapterId,
    subjectId,
    order,
    title,
    direction,
    knowledge: knowledgeNames.map((name, i) => kn(subjectId, chapterId, i + 1, name)),
  }
}

/* ---------------- 金融学（8 章，覆盖本科与研究生高频考点） ---------------- */
const finance: SubjectCurriculum = {
  id: 'finance',
  name: '金融学',
  description: '覆盖货币、利率、金融市场、公司金融、投资学、衍生品、银行与货币政策的核心知识框架。',
  chapters: [
    ch('finance', 1, '货币与货币制度', [
      '货币的职能',
      '货币层次 M0 / M1 / M2',
      '货币制度与本位币',
      '格雷欣法则',
      '货币演变与数字货币',
    ]),
    ch('finance', 2, '利率、现值与收益率曲线', [
      '单利与复利',
      '现值与终值',
      '到期收益率 YTM',
      '利率风险结构与期限结构',
      '收益率曲线',
    ]),
    ch('finance', 3, '金融市场与金融工具', [
      '直接融资与间接融资',
      '货币市场与资本市场',
      '一级市场与二级市场',
      '金融工具的特征与分类',
    ]),
    ch('finance', 4, '公司金融与资本结构', [
      '净现值 NPV 与内部收益率 IRR',
      '资本预算决策',
      '加权平均资本成本 WACC',
      'MM 定理',
      '股利政策',
    ]),
    ch('finance', 5, '投资学与资产组合', [
      '均值—方差模型',
      '资产配置与有效前沿',
      '资本资产定价模型 CAPM',
      '套利定价理论 APT',
      '有效市场假说',
    ]),
    ch('finance', 6, '固定收益与衍生品基础', [
      '债券定价',
      '久期与凸性',
      '远期与期货',
      '期权定价基础',
      '利率互换',
    ]),
    ch('finance', 7, '商业银行与风险管理', [
      '商业银行业务（负债 / 资产 / 表外）',
      '资产负债管理',
      '信用风险与市场风险',
      '巴塞尔协议与资本充足率',
    ]),
    ch('finance', 8, '中央银行、货币政策与国际金融', [
      '中央银行职能与独立性',
      '货币政策最终目标与中介目标',
      '货币政策三大工具',
      '货币政策传导机制',
      '汇率决定理论与国际收支',
    ]),
  ],
}

/* ---------------- 高等数学（9 章，覆盖本科与研究生高频考点） ---------------- */
const advancedMath: SubjectCurriculum = {
  id: 'advanced_math',
  name: '高等数学',
  description: '以微积分为主线，覆盖极限、导数、积分、级数与微分方程的完整知识体系。',
  chapters: [
    ch('advanced_math', 1, '函数与极限', [
      '函数的概念与性质',
      '数列极限',
      '函数极限',
      '无穷小与无穷大',
      '两个重要极限',
      '函数的连续性',
    ]),
    ch('advanced_math', 2, '导数与微分', [
      '导数的定义',
      '求导法则与基本公式',
      '高阶导数',
      '隐函数与参数方程求导',
      '微分及其应用',
    ]),
    ch('advanced_math', 3, '微分中值定理与导数应用', [
      '罗尔与拉格朗日中值定理',
      '洛必达法则',
      '泰勒公式',
      '函数单调性与极值',
      '曲线凹凸性与拐点',
    ]),
    ch('advanced_math', 4, '不定积分', [
      '原函数与不定积分概念',
      '换元积分法',
      '分部积分法',
      '有理函数积分',
      '可化为有理函数的积分',
    ]),
    ch('advanced_math', 5, '定积分', [
      '定积分的概念与性质',
      '微积分基本定理',
      '定积分的换元与分部积分',
      '反常积分',
    ]),
    ch('advanced_math', 6, '定积分的应用', [
      '平面图形面积',
      '旋转体体积',
      '曲线弧长',
      '物理应用（做功、压力、质心）',
    ]),
    ch('advanced_math', 7, '多元函数微积分', [
      '多元函数的极限与连续',
      '偏导数',
      '全微分',
      '多元复合函数求导',
      '二重积分',
    ]),
    ch('advanced_math', 8, '无穷级数', [
      '常数项级数的概念与性质',
      '正项级数判敛',
      '交错级数与绝对收敛',
      '幂级数',
      '泰勒展开',
    ]),
    ch('advanced_math', 9, '常微分方程', [
      '一阶微分方程',
      '可降阶的高阶方程',
      '二阶线性微分方程解的结构',
      '二阶常系数线性微分方程',
    ]),
  ],
}

/* ---------------- 英语（含四六级 / 雅思子方向） ---------------- */
const english: SubjectCurriculum = {
  id: 'english',
  name: '英语',
  description: '含大学英语四级、六级与雅思三个子方向，覆盖词汇、听力、阅读、写作与口语。',
  directions: ['cet4', 'cet6', 'ielts'],
  chapters: [
    ch('english', 1, '核心词汇', ['高频词汇与词根词缀', '近义词辨析', '词组搭配'], 'cet4'),
    ch('english', 2, '听力理解', ['短对话与长对话', '听力篇章', '听写填空'], 'cet4'),
    ch('english', 3, '阅读理解', ['仔细阅读', '信息匹配', '选词填空'], 'cet4'),
    ch('english', 4, '写作与翻译', ['议论文写作', '段落汉译英', '应用文写作'], 'cet4'),

    ch('english', 1, '核心词汇', ['六级高频词汇', '学术词汇', '熟词僻义'], 'cet6'),
    ch('english', 2, '听力理解', ['长对话与讲座', '新闻听力', '复合式听写'], 'cet6'),
    ch('english', 3, '阅读理解', ['深度阅读', '长篇阅读匹配', '选词填空'], 'cet6'),
    ch('english', 4, '写作与翻译', ['议论文与图表作文', '段落汉译英', '翻译技巧'], 'cet6'),

    ch('english', 1, '词汇与语法', ['学术场景词汇', '复杂句式分析', '冠词与时态'], 'ielts'),
    ch('english', 2, '听力', ['Section 1-4 题型', '笔记填空', '同义替换识别'], 'ielts'),
    ch('english', 3, '阅读', ['判断 / 选择 / 填空', '段落信息匹配', 'Heading 题'], 'ielts'),
    ch('english', 4, '写作', ['Task 1 图表描述', 'Task 2 议论文', '写作评分标准'], 'ielts'),
    ch('english', 5, '口语', ['Part 1 日常问答', 'Part 2 话题陈述', 'Part 3 深度讨论'], 'ielts'),
  ],
}

export const CURRICULUMS: Record<SubjectId, SubjectCurriculum> = {
  finance,
  advanced_math: advancedMath,
  english,
}

export const CURRICULUM_LIST: SubjectCurriculum[] = [finance, advancedMath, english]

/**
 * 进度与掌握度画像按“学科 / 子方向”隔离存储的统一键。
 * 金融学 / 高等数学 -> 学科 id；英语 -> 'english:cet4' 等。
 */
export function progressKey(subjectId: SubjectId, direction?: EnglishDirection): string {
  return direction ? `${subjectId}:${direction}` : subjectId
}

/** 取某学科（可选子方向）的章节列表；英语未传子方向时默认回退第一个子方向 cet4 */
export function getChapters(subjectId: SubjectId, direction?: EnglishDirection): ChapterNode[] {
  const curriculum = CURRICULUMS[subjectId]
  if (!curriculum.directions) return curriculum.chapters
  const dir = direction ?? curriculum.directions[0]
  return curriculum.chapters.filter((c) => c.direction === dir)
}

/** 取某学科所有知识点（展平） */
export function getAllKnowledge(subjectId: SubjectId, direction?: EnglishDirection): KnowledgeNode[] {
  return getChapters(subjectId, direction).flatMap((c) => c.knowledge)
}

/** 通过知识点 id 查找节点（在指定学科 / 子方向范围内） */
export function findKnowledge(
  subjectId: SubjectId,
  knowledgeId: string,
  direction?: EnglishDirection,
): KnowledgeNode | undefined {
  return getAllKnowledge(subjectId, direction).find((k) => k.id === knowledgeId)
}

/** 依据当前进度章节 id，判定某章节是否已学（当前章及之前为已学） */
export function isChapterLearned(chapter: ChapterNode, currentChapterId: string | null): boolean {
  if (!currentChapterId) return false
  const current = getChapters(chapter.subjectId, chapter.direction).find((c) => c.id === currentChapterId)
  if (!current) return false
  return chapter.order <= current.order
}
