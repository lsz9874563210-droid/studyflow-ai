/**
 * 三大学科口碑 B 站公开课快搜库 + 知识点 / 错因驱动的精准推荐引擎（V1.2.4）。
 *
 * 合规与防死链红线：
 * - 全部推荐要么是用户自己保存过的真实 B 站视频，要么是纯前端确定性站内检索直达链接；
 * - 绝不让 AI 凭空编造 BV 号（避免 404 死链或张冠李戴），0 AI 额度消耗；
 * - 不抓取 B 站音视频流 / 字幕接口，不引入任何视频下载或解析依赖。
 */
import { buildBilibiliLecturePath, buildBilibiliSearchUrl } from '@/lib/bilibili'
import { ERROR_TYPE_CONFIG } from '@/lib/errorTypes'
import type { EnglishDirection, ErrorType, LectureNote, SubjectId } from '@/types/study'

export interface BilibiliCourseCard {
  id: string
  /** 课程名 */
  title: string
  /** 适配人群 / 特色短句 */
  audience: string
  /** 站内检索关键词 */
  keyword: string
  /** B 站站内直达检索链接（免死链） */
  searchUrl: string
}

interface CourseSeed {
  title: string
  audience: string
  keyword: string
}

const COURSE_LIBRARY: Record<string, CourseSeed[]> = {
  advanced_math: [
    {
      title: '宋浩老师高等数学系统课',
      audience: '零基础跟学首选，概念到例题一条龙',
      keyword: '宋浩 高等数学 系统课',
    },
    {
      title: '微积分重点题型精讲',
      audience: '极限、导数、积分高频题型逐类拆解',
      keyword: '高等数学 微积分 重点题型 精讲',
    },
    {
      title: '高数期末速成与易错题梳理',
      audience: '考前 7 天冲刺，易错点集中排雷',
      keyword: '高等数学 期末 速成 易错题',
    },
    {
      title: '同济版高数同步精讲',
      audience: '按教材章节同步跟课，配套课后题',
      keyword: '同济 高等数学 同步 课程',
    },
  ],
  finance: [
    {
      title: '高校金融学系统公开课（货币银行与利率）',
      audience: '货币、利率与金融体系完整框架',
      keyword: '金融学 货币银行学 公开课',
    },
    {
      title: '公司金融 NPV / IRR / WACC 计算精讲',
      audience: '资本预算三大指标手把手带算',
      keyword: '公司金融 NPV IRR WACC 计算 精讲',
    },
    {
      title: '投资学 CAPM 与债券定价',
      audience: '资产定价与固收估值的核心考点',
      keyword: '投资学 CAPM 债券定价 讲解',
    },
    {
      title: '金融学期末重点串讲',
      audience: '高频考点与典型题集中复盘',
      keyword: '金融学 期末 重点 串讲',
    },
  ],
  'english:cet4': [
    {
      title: '四级听力高分技巧',
      audience: '短对话到篇章听力的抓分套路',
      keyword: '英语四级 听力 技巧',
    },
    {
      title: '四级阅读真题精讲',
      audience: '仔细阅读与信息匹配逐题带练',
      keyword: '英语四级 阅读 真题 精讲',
    },
    {
      title: '四级写作翻译模板',
      audience: '议论文框架与汉译英高频句式',
      keyword: '英语四级 写作 翻译 模板',
    },
    {
      title: '四级核心词汇速记',
      audience: '词根词缀 + 高频词一周过一轮',
      keyword: '英语四级 核心词汇 速记',
    },
  ],
  'english:cet6': [
    {
      title: '六级听力长对话与讲座精讲',
      audience: '长对话、新闻与讲座听力专项',
      keyword: '英语六级 听力 长对话 讲座',
    },
    {
      title: '六级阅读长篇匹配技巧',
      audience: '长篇阅读匹配与深度阅读提速',
      keyword: '英语六级 阅读 长篇 匹配 技巧',
    },
    {
      title: '六级写作翻译提分课',
      audience: '图表作文与翻译难点表达升级',
      keyword: '英语六级 写作 翻译 提分',
    },
    {
      title: '六级真题逐套精讲',
      audience: '按年份刷真题，错题当场拆解',
      keyword: '英语六级 真题 精讲',
    },
  ],
  'english:ielts': [
    {
      title: '雅思听力 Section 1-4 题型精讲',
      audience: '笔记填空与同义替换识别',
      keyword: '雅思 听力 Section 题型 技巧',
    },
    {
      title: '雅思阅读 Heading 与匹配题',
      audience: '判断、匹配与 Heading 题解题路径',
      keyword: '雅思 阅读 Heading 匹配 技巧',
    },
    {
      title: '雅思写作 Task 1 & Task 2 精讲',
      audience: '图表描述与议论文评分标准拆解',
      keyword: '雅思 写作 Task 1 Task 2 精讲',
    },
    {
      title: '雅思口语 Part 1-3 高分示范',
      audience: '话题陈述与深度讨论表达升级',
      keyword: '雅思 口语 Part 高分 示范',
    },
  ],
}

/** 学科 / 子方向对应的检索主关键词 */
export function bilibiliSubjectKeyword(
  subjectId: SubjectId,
  direction?: EnglishDirection,
): string {
  if (subjectId === 'advanced_math') return '高等数学'
  if (subjectId === 'finance') return '金融学'
  if (direction === 'cet6') return '英语六级'
  if (direction === 'ielts') return '雅思'
  return '英语四级'
}

/** 取本学科（含英语子方向）高频口碑网课快搜卡片 */
export function getSubjectBilibiliPlaylists(
  subjectId: SubjectId,
  direction?: EnglishDirection,
): BilibiliCourseCard[] {
  const key =
    subjectId === 'english' ? `english:${direction ?? 'cet4'}` : subjectId
  const seeds = COURSE_LIBRARY[key] ?? COURSE_LIBRARY.advanced_math
  return seeds.map((seed, index) => ({
    id: `${key}-course-${index}`,
    title: seed.title,
    audience: seed.audience,
    keyword: seed.keyword,
    searchUrl: buildBilibiliSearchUrl(seed.keyword),
  }))
}

/** 6 大错因对应的 B 站检索后缀（对症补课） */
const ERROR_SEARCH_SUFFIX: Record<ErrorType, string> = {
  concept_gap: '概念原理与反例辨析',
  formula_error: '核心公式推导与适用条件',
  strategy_missing: '解题思路拆解与典型例题',
  calculation_error: '经典计算题带刷与避坑',
  reading_error: '审题关键词与高频陷阱题',
  prerequisite_gap: '前置基础补习与入门串讲',
}

const DEFAULT_SEARCH_SUFFIX = '典型例题与期末考法精讲'

/** 基础补课后缀（按学科微调措辞） */
function baseFocusSuffix(subjectId: SubjectId): string {
  if (subjectId === 'advanced_math') return '概念精讲'
  if (subjectId === 'finance') return '讲解'
  return '技巧'
}

export interface BilibiliRecommendArgs {
  subjectId: SubjectId
  direction?: EnglishDirection
  chapterTitle?: string
  knowledgeName: string
  errorType?: ErrorType
  /** 当前账号已保存的课堂总结，用于优先命中同章节真实视频 */
  savedNotes?: LectureNote[]
}

export interface BilibiliRecommendation {
  id: string
  /** saved：用户自己存过的真实 B 站视频；search：站内精准检索直达 */
  kind: 'saved' | 'search'
  title: string
  /** 一句话推荐理由 */
  reason: string
  /** 外链地址（B 站原页或站内搜索） */
  url: string
  /** 已存视频的站内回看路径（课堂总结页边看边记） */
  playPath?: string
  bvid?: string
  page?: number
}

/** 第一优先：从已保存课堂总结中匹配同章节 / 同知识点的真实视频 */
function matchSavedNotes(args: BilibiliRecommendArgs): BilibiliRecommendation[] {
  const name = args.knowledgeName.trim()
  const chapterTitle = args.chapterTitle?.trim()
  const items: BilibiliRecommendation[] = []
  for (const note of args.savedNotes ?? []) {
    const video = note.bilibiliVideo
    if (!video) continue
    const chapterMatch = Boolean(chapterTitle && note.chapterTitle === chapterTitle)
    const nameMatch =
      Boolean(name) &&
      ((note.title ?? '').includes(name) || note.outline.some((line) => line.includes(name)))
    if (!chapterMatch && !nameMatch) continue
    items.push({
      id: `saved-${note.id}`,
      kind: 'saved',
      title: note.title ? `我存过的课堂：${note.title}` : `我存过的课堂回看 · ${video.bvid}`,
      reason: chapterMatch
        ? '同章节已存档视频 · 可回到课堂总结边看边记'
        : '笔记中记录过该知识点 · 可回到课堂总结回看',
      url: video.url,
      playPath: buildBilibiliLecturePath(video, {
        chapterTitle: note.chapterTitle ?? chapterTitle,
        subjectId: note.subjectId,
        direction: note.direction,
      }),
      bvid: video.bvid,
      page: video.page,
    })
    if (items.length >= 2) break
  }
  return items
}

/**
 * 生成知识点 + 错因驱动的 B 站学习推荐（0 AI 额度、100% 永不死链）。
 * 顺序：已存真实视频优先 → 基础精讲检索 → 错因对症检索。
 */
export function recommendBilibiliForKnowledge(
  args: BilibiliRecommendArgs,
): BilibiliRecommendation[] {
  const subjectKeyword = bilibiliSubjectKeyword(args.subjectId, args.direction)
  const knowledge =
    args.knowledgeName.trim() || args.chapterTitle?.trim() || subjectKeyword
  const baseKeyword = `${subjectKeyword} ${knowledge} ${baseFocusSuffix(args.subjectId)}`
  const suffix = args.errorType ? ERROR_SEARCH_SUFFIX[args.errorType] : DEFAULT_SEARCH_SUFFIX
  const errorLabel = args.errorType ? ERROR_TYPE_CONFIG[args.errorType].label : ''
  const fixKeyword = `${subjectKeyword} ${knowledge} ${suffix}`

  const base: BilibiliRecommendation = {
    id: `search-base-${args.subjectId}-${knowledge}`,
    kind: 'search',
    title: `${knowledge} · 基础精讲（B 站直达）`,
    reason: `按 ${subjectKeyword} 精准站内检索，免死链、不消耗 AI 额度`,
    url: buildBilibiliSearchUrl(baseKeyword),
  }
  const fix: BilibiliRecommendation = {
    id: `search-fix-${args.subjectId}-${args.errorType ?? 'default'}`,
    kind: 'search',
    title: args.errorType
      ? `${knowledge} · ${errorLabel}专项：${suffix}`
      : `${knowledge} · ${DEFAULT_SEARCH_SUFFIX}`,
    reason: args.errorType
      ? `针对 ${errorLabel} 的 B 站对症讲解，站内直达免死链`
      : '典型例题与期末考法集中补课，站内直达免死链',
    url: buildBilibiliSearchUrl(fixKeyword),
  }

  return [...matchSavedNotes(args), base, fix]
}
