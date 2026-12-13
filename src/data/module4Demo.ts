/**
 * 模块 4 高保真本地演示数据：
 * - 错题视觉分析兜底（按三大学科 / 英语子方向定制，含真实 LaTeX 与知识点 id）；
 * - 课堂文本总结兜底（知识大纲 + 公式速查卡 + 高频考点）；
 * - 示例课堂文本，方便评委零准备体验完整闭环。
 *
 * 知识点 id 通过“知识点名称”在运行时解析到 curriculum 中的真实节点，
 * 避免与大纲 id 硬耦合；大纲调整时只需同步名称即可。
 */
import { getChapters } from '@/data/curriculum'
import type { EnglishDirection, FormulaItem, SubjectId } from '@/types/study'

function resolveKnowledgeIds(
  subjectId: SubjectId,
  direction: EnglishDirection | undefined,
  names: string[],
): string[] {
  const all = getChapters(subjectId, direction).flatMap((chapter) => chapter.knowledge)
  return names
    .map((name) => all.find((node) => node.name === name)?.id)
    .filter((id): id is string => Boolean(id))
}

function resolveChapterId(
  subjectId: SubjectId,
  direction: EnglishDirection | undefined,
  order: number,
): string | undefined {
  return getChapters(subjectId, direction).find((chapter) => chapter.order === order)?.id
}

/* ===================== 错题视觉分析演示 ===================== */

export interface DemoMistakeAnalysis {
  recognizedLatex: string
  errorDiagnosis: string
  standardSolution: string
  knowledgeIds: string[]
}

interface DemoMistakeSeed {
  recognizedLatex: string
  errorDiagnosis: string
  standardSolution: string
  knowledgeNames: string[]
}

const MISTAKE_SEEDS: Record<string, DemoMistakeSeed> = {
  advanced_math: {
    recognizedLatex: '求不定积分：$\\displaystyle\\int x\\cos x\\,dx$',
    errorDiagnosis:
      '1. 分部积分选区不当：应取 $u=x,\\ dv=\\cos x\\,dx$，作答中把 $u$ 与 $dv$ 取反，导致积分越算越复杂。\n2. 整理符号时漏掉 $\\int\\sin x\\,dx=-\\cos x$ 前面的负号，最终结果多了一个负号。',
    standardSolution:
      '令 $u=x,\\ dv=\\cos x\\,dx$，则 $du=dx,\\ v=\\sin x$。\n$$\\int x\\cos x\\,dx = x\\sin x-\\int\\sin x\\,dx = x\\sin x+\\cos x+C$$\n验算：对结果求导得 $\\sin x+x\\cos x-\\sin x=x\\cos x$，与原被积函数一致。',
    knowledgeNames: ['分部积分法', '换元积分法'],
  },
  finance: {
    recognizedLatex:
      '某债券面值 100 元，票面利率 $6\\%$，期限 3 年，每年付息一次，当前市场利率 $8\\%$。求债券价格与修正久期。',
    errorDiagnosis:
      '1. 计算久期时直接使用了麦考利久期，忘记除以 $(1+y)$ 得到修正久期。\n2. 各期现金流贴现时把第 3 年的本金 100 元漏加，导致价格偏低。',
    standardSolution:
      '债券价格：$$P=\\dfrac{6}{1.08}+\\dfrac{6}{1.08^{2}}+\\dfrac{106}{1.08^{3}}\\approx 94.76\\ \\text{元}$$\n麦考利久期 $D_{Mac}\\approx 2.83$ 年，修正久期 $D^{*}=\\dfrac{D_{Mac}}{1.08}\\approx 2.62$ 年，表示利率每上升 1%，价格约下降 2.62%。',
    knowledgeNames: ['债券定价', '久期与凸性'],
  },
  'english:cet4': {
    recognizedLatex: '翻译：中国传统文化源远流长，对世界文明产生了深远影响。',
    errorDiagnosis:
      '1. 两个完整句只用逗号连接，形成 run-on sentence（逗号粘连）。\n2. “源远流长”直译为 has a long history，缺少更贴切的 dates back to ancient times。\n3. 两个分句时态不统一，前半句用现在完成时、后半句却用一般现在时。',
    standardSolution:
      '参考译文：Chinese traditional culture, which dates back to ancient times, has exerted a profound influence on world civilization.\n结构提示：用 which 引导的非限制性定语从句合并两个分句，主句谓语统一为现在完成时 has exerted。',
    knowledgeNames: ['段落汉译英', '近义词辨析'],
  },
  'english:cet6': {
    recognizedLatex: '翻译：保护环境不仅关乎当代人的福祉，也决定着子孙后代的未来。',
    errorDiagnosis:
      '1. 无主句直接逐字对译，缺少主语。\n2. not only 结构不完整，缺少 but also 的呼应。\n3. 词性误用：people welfare 应为 people’s well-being。',
    standardSolution:
      '参考译文：Protecting the environment not only concerns the well-being of the present generation but also determines the future of generations to come.\n结构提示：用动名词短语作主语，not only ... but also ... 保持前后结构对称。',
    knowledgeNames: ['翻译技巧', '议论文与图表作文'],
  },
  'english:ielts': {
    recognizedLatex:
      'Some people believe that universities should only offer courses that lead to well-paid jobs. To what extent do you agree or disagree?',
    errorDiagnosis:
      '1. 立场句模糊：写了 partly agree，但没有说明在什么条件下同意。\n2. 主体段只给例子、没有解释因果，Task Response 得分受限。\n3. 结尾段重复开头原句，没有做观点收束或给出平衡方案。',
    standardSolution:
      '改进结构：引言明确立场（部分同意并给出限定条件）→ 主体段 1 论证就业导向课程的现实意义 → 主体段 2 说明人文与基础学科的社会价值 → 结论给出平衡方案（政府补贴 + 校企合作）。\n句式升级：用 Not only does ... but it also ... 强化论证层次。',
    knowledgeNames: ['Task 2 议论文', '复杂句式分析'],
  },
}

function poolKey(subjectId: SubjectId, direction?: EnglishDirection): string {
  return direction ? `${subjectId}:${direction}` : subjectId
}

/** 生成按学科定制的错题分析演示结果（含大纲内真实知识点 id） */
export function getDemoMistakeAnalysis(
  subjectId: SubjectId,
  direction?: EnglishDirection,
  userNote?: string,
): DemoMistakeAnalysis {
  const seed = MISTAKE_SEEDS[poolKey(subjectId, direction)] ?? MISTAKE_SEEDS.advanced_math
  const note = userNote?.trim()
  return {
    recognizedLatex: seed.recognizedLatex,
    errorDiagnosis: note
      ? `${seed.errorDiagnosis}\n结合你补充的卡壳点：${note}。建议按上面的标准步骤独立重做一遍，再对照订正。`
      : seed.errorDiagnosis,
    standardSolution: seed.standardSolution,
    knowledgeIds: resolveKnowledgeIds(subjectId, direction, seed.knowledgeNames),
  }
}

/* ===================== 课堂总结演示 ===================== */

export interface DemoLectureSummary {
  title: string
  chapterId?: string
  outline: string[]
  formulaItems: FormulaItem[]
  highFreqPoints: string[]
}

interface DemoLectureSeed {
  title: string
  chapterOrder: number
  outline: string[]
  formulaItems: FormulaItem[]
  highFreqPoints: string[]
}

const LECTURE_SEEDS: Record<string, DemoLectureSeed> = {
  advanced_math: {
    title: '定积分的换元法与分部积分 · 课堂总结',
    chapterOrder: 5,
    outline: [
      '定积分的概念与几何意义：曲边梯形面积的极限',
      '微积分基本定理：把定积分计算转化为原函数求值',
      '定积分换元法：换元同时必须更换积分上下限',
      '定积分分部积分：适用于多项式与三角函数、指数函数相乘',
      '反常积分：用极限定义无穷区间与无界函数的积分',
    ],
    formulaItems: [
      {
        name: '牛顿—莱布尼茨公式',
        latex: String.raw`\int_a^b f(x)\,dx = F(b) - F(a)`,
        note: '前提：F(x) 是 f(x) 在 [a, b] 上的一个原函数。',
      },
      {
        name: '定积分换元公式',
        latex: String.raw`\int_a^b f(\varphi(x))\varphi'(x)\,dx = \int_{\varphi(a)}^{\varphi(b)} f(u)\,du`,
        note: '换元后务必同步把上下限换成新变量的取值。',
      },
      {
        name: '定积分分部积分',
        latex: String.raw`\int_a^b u\,dv = \Big[u v\Big]_a^b - \int_a^b v\,du`,
        note: '优先把多项式取作 u，把三角函数或指数函数取作 dv。',
      },
      {
        name: '反常积分定义',
        latex: String.raw`\int_a^{+\infty} f(x)\,dx = \lim_{b\to +\infty}\int_a^b f(x)\,dx`,
        note: '先算有限区间积分，再求极限；极限存在才称积分收敛。',
      },
    ],
    highFreqPoints: ['换元后忘记换上下限', '分部积分选取 u 与 dv 的顺序', '反常积分敛散性判断'],
  },
  finance: {
    title: '债券定价与久期 · 课堂总结',
    chapterOrder: 6,
    outline: [
      '债券现金流的构成：票息与到期本金',
      '贴现定价：用市场利率把未来现金流折现求和',
      '麦考利久期：以现值加权计算的平均回收期限',
      '修正久期：衡量利率变动 1% 时债券价格的近似变动幅度',
      '凸性修正：利率大幅变动时对久期近似的二阶补正',
    ],
    formulaItems: [
      {
        name: '债券定价一般公式',
        latex: String.raw`PV = \sum_{t=1}^{n}\dfrac{CF_t}{(1+y)^t}`,
        note: 'y 为每期市场利率，CF_t 为第 t 期现金流。',
      },
      {
        name: '麦考利久期',
        latex: String.raw`D_{Mac} = \dfrac{\sum_{t=1}^{n} t\cdot PV(CF_t)}{P}`,
        note: '以各期现金流现值占价格的比重为权重，对时间加权。',
      },
      {
        name: '修正久期',
        latex: String.raw`D^{*} = \dfrac{D_{Mac}}{1+y}`,
        note: '衡量收益率每变动 1 单位时价格变动的百分比。',
      },
      {
        name: '价格变动近似',
        latex: String.raw`\dfrac{\Delta P}{P} \approx -D^{*}\cdot \Delta y`,
        note: '利率上升时债券价格下跌，负号体现反向关系。',
      },
    ],
    highFreqPoints: ['修正久期与麦考利久期的区别', '漏算到期本金', '久期与利率风险的反向关系'],
  },
  'english:cet4': {
    title: '段落翻译与长难句处理 · 课堂总结',
    chapterOrder: 4,
    outline: [
      '翻译三步法：通读抓主干，切分意群，再润色语序',
      '中文流水句常需合并：用定语从句或分词结构连接',
      '无主句处理：补出主语或改用被动语态',
      '时态统一：同一段落内保持叙述时态一致',
      '常见中式表达替换：积累固定搭配与近义表达',
    ],
    formulaItems: [
      {
        name: '非限制性定语从句',
        latex: String.raw`N,\ \text{which} + V + O`,
        note: 'which 指代前面的名词，补充说明而不影响主句成立。',
      },
      {
        name: '强调句结构',
        latex: String.raw`\text{It is } + X + \text{ that } + \text{其余成分}`,
        note: '去掉 It is 与 that 后句子仍完整，可用于突出状语或主语。',
      },
      {
        name: '让步状语从句',
        latex: String.raw`\text{Although} + S + V,\ S + V`,
        note: 'although 与 but 不能同时出现，主句前不再加 but。',
      },
    ],
    highFreqPoints: ['逗号粘连', '无主句补主语', '固定搭配与近义词辨析'],
  },
  'english:cet6': {
    title: '六级翻译技巧与学术表达 · 课堂总结',
    chapterOrder: 4,
    outline: [
      '先确定句子主干，再挂接修饰成分',
      '中文并列结构译成英文时保持词性与结构对称',
      '多用名词化与被动语态提升学术感',
      '避免逐字对译，优先使用地道固定搭配',
      '长句可拆分，短句可合并，以逻辑清晰为准',
    ],
    formulaItems: [
      {
        name: 'not only 倒装结构',
        latex: String.raw`\text{Not only} + \text{助动词} + S + V,\ \text{but} \dots \text{also} \dots`,
        note: 'not only 置于句首时主句需部分倒装。',
      },
      {
        name: '被动语态',
        latex: String.raw`S + be + V_{ed} + (by + O)`,
        note: '无主句或强调动作承受者时优先使用被动语态。',
      },
      {
        name: '名词化表达',
        latex: String.raw`V \rightarrow N\ (\text{of} + O)`,
        note: '把动词转化为名词短语，使表达更正式紧凑。',
      },
    ],
    highFreqPoints: ['not only 倒装', '无主句与被动语态', '词性误用'],
  },
  'english:ielts': {
    title: '雅思写作 Task 2 结构与论证 · 课堂总结',
    chapterOrder: 4,
    outline: [
      '审题：识别题型（同意与否 / 讨论双方 / 利弊）并明确立场',
      '引言段：背景句 + 改写题目 + 明确立场',
      '主体段：主题句 + 解释因果 + 具体例证 + 回扣主题',
      '让步段：承认对立观点，再给出反驳或限定条件',
      '结论段：重申立场并给出可执行建议，不引入新论点',
    ],
    formulaItems: [
      {
        name: '四段式结构',
        latex: String.raw`\text{Intro} \rightarrow \text{Body 1} \rightarrow \text{Body 2} \rightarrow \text{Conclusion}`,
        note: 'Task 2 建议 270 词左右，主体段篇幅应明显大于引言与结论。',
      },
      {
        name: '让步论证结构',
        latex: String.raw`\text{Admittedly},\ S + V,\ \text{however},\ S + V`,
        note: '先承认对立观点的合理性，再转折给出更有力的论证。',
      },
      {
        name: '数据描述句式',
        latex: String.raw`\text{increase} + \text{by} + X\%`,
        note: 'by 表示变化幅度，to 表示变化后的终值，注意区分。',
      },
    ],
    highFreqPoints: ['立场不清', '主体段缺少因果解释', '结论重复开头'],
  },
}

/** 生成按学科定制的课堂总结演示结果 */
export function getDemoLectureSummary(
  subjectId: SubjectId,
  direction?: EnglishDirection,
): DemoLectureSummary {
  const seed = LECTURE_SEEDS[poolKey(subjectId, direction)] ?? LECTURE_SEEDS.advanced_math
  return {
    title: seed.title,
    chapterId: resolveChapterId(subjectId, direction, seed.chapterOrder),
    outline: seed.outline,
    formulaItems: seed.formulaItems,
    highFreqPoints: seed.highFreqPoints,
  }
}

/* ===================== 示例课堂文本 ===================== */

const DEMO_LECTURE_TEXT: Record<string, string> = {
  advanced_math: [
    '00:00:12,000 --> 00:00:18,000',
    '同学们好，今天这节课我们继续讲定积分。',
    '',
    '00:00:18,400 --> 00:00:26,200',
    '先回顾牛顿—莱布尼茨公式：定积分的值等于原函数在上限与下限处的差。',
    '',
    '00:00:26,600 --> 00:00:35,000',
    '接下来看换元法。注意，定积分换元必须同时把积分上下限换成新变量的取值，',
    '这是考试中最容易丢分的地方。',
    '',
    '00:00:35,400 --> 00:00:44,800',
    '分部积分适用于多项式乘三角函数或指数函数，通常把多项式取作 u。',
    '',
    '00:00:45,200 --> 00:00:56,000',
    '最后补充反常积分：先算有限区间上的积分，再对上限或下限取极限，',
    '极限存在才说这个反常积分收敛。',
    '',
    '00:00:56,400 --> 00:01:02,000',
    '课后请完成课本第 5 章习题 5.3 的第 1 到 8 题。',
  ].join('\n'),
  finance: [
    '00:00:10,000 --> 00:00:16,000',
    '今天这节课我们讲债券定价与久期。',
    '',
    '00:00:16,400 --> 00:00:24,000',
    '债券的价格等于未来所有现金流按市场利率贴现后的现值之和。',
    '',
    '00:00:24,400 --> 00:00:33,500',
    '麦考利久期是以各期现金流现值的比重为权重，对时间做加权平均。',
    '修正久期则在麦考利久期基础上除以 1 加 y。',
    '',
    '00:00:33,900 --> 00:00:42,600',
    '修正久期衡量的是利率每变动一个单位，债券价格变动的百分比，',
    '所以利率上升时债券价格下跌，两者反向。',
    '',
    '00:00:43,000 --> 00:00:51,000',
    '当利率变动幅度较大时，久期近似会产生误差，需要用凸性做二阶修正。',
  ].join('\n'),
  'english:cet4': [
    '00:00:09,000 --> 00:00:15,000',
    '这节课我们讲段落翻译的三个步骤。',
    '',
    '00:00:15,400 --> 00:00:23,000',
    '第一步通读全段抓主干，第二步切分意群，第三步再调整语序润色。',
    '',
    '00:00:23,400 --> 00:00:31,000',
    '中文的流水句在英文里常常需要合并，可以用 which 引导的非限制性定语从句，',
    '也可以用分词结构。',
    '',
    '00:00:31,400 --> 00:00:39,000',
    '遇到无主句要补出主语，或者改用被动语态，千万不要逐字对译。',
    '',
    '00:00:39,400 --> 00:00:47,000',
    '另外，同一段落内时态要统一，这是阅卷老师非常看重的细节。',
  ].join('\n'),
  ielts: [
    '00:00:08,000 --> 00:00:14,500',
    '今天这节课我们来讲雅思写作 Task 2 的结构与论证。',
    '',
    '00:00:14,900 --> 00:00:22,000',
    '审题时要先判断题型，是同意与否、讨论双方观点，还是分析利弊，',
    '然后明确自己的立场。',
    '',
    '00:00:22,400 --> 00:00:30,000',
    '引言段写背景、改写题目、给出立场；主体段用主题句加解释加例证的结构。',
    '',
    '00:00:30,400 --> 00:00:38,000',
    '可以加一个让步段，先承认对立观点的合理性，再给出反驳或者限定条件。',
    '',
    '00:00:38,400 --> 00:00:45,000',
    '结论段重申立场并给出可执行建议，不要再引入新的论点。',
  ].join('\n'),
}

/** 取某学科的示例课堂文本（可直接填入文本框体验） */
export function getDemoLectureText(subjectId: SubjectId, direction?: EnglishDirection): string {
  return DEMO_LECTURE_TEXT[poolKey(subjectId, direction)] ?? DEMO_LECTURE_TEXT.advanced_math
}
