/**
 * 模块 5 高保真本地演示数据（零外部依赖）：
 * - 三大学科 / 英语三子方向 × 三档难度 × 选择与主观推导演示题库；
 * - 与主观题强匹配的逐行批改 Mock（含典型易错步骤、KaTeX 标准推导）；
 * - 各学科“示例手写推导”矢量文本，方便无手写笔的评委一键体验闭环。
 *
 * 题库以“章节序号 + 知识点名称”引用大纲，运行时解析真实知识点 id，
 * 避免与 curriculum 的 id 硬耦合。
 */
import { getChapters } from '@/data/curriculum'
import type {
  EnglishDirection,
  HandwritingGradeResult,
  HandwritingStepFeedback,
  QuizDifficulty,
  QuizQuestion,
  QuizTypePreset,
  SubjectId,
} from '@/types/study'
import { QUIZ_DIFFICULTY_LABELS } from '@/types/study'

export interface QuizTarget {
  id: string
  name: string
  chapterId: string
  chapterTitle: string
}

interface DemoGrading {
  isCorrect: boolean
  score: number
  steps: HandwritingStepFeedback[]
  errorSummary: string
}

interface DemoSeed {
  key: string
  type: 'choice' | 'subjective'
  difficulty: QuizDifficulty
  chapterOrder: number
  knowledgeName: string
  stem: string
  options?: string[]
  answerIndex?: number
  referenceAnswer?: string
  explanation: string
  hint?: string
  grading?: DemoGrading
}

/** 按学科 / 英语子方向组织演示题库 */
const POOLS: Record<string, DemoSeed[]> = {
  /* ===================== 高等数学 ===================== */
  advanced_math: [
    {
      key: 'am_choice_1',
      type: 'choice',
      difficulty: 'basic',
      chapterOrder: 1,
      knowledgeName: '两个重要极限',
      stem: '求极限 $\\lim\\limits_{x\\to 0}\\dfrac{\\sin 3x}{x}$ 的值。',
      options: ['$0$', '$1$', '$3$', '极限不存在'],
      answerIndex: 2,
      explanation:
        '利用第一个重要极限 $\\lim\\limits_{t\\to 0}\\dfrac{\\sin t}{t}=1$：$\\dfrac{\\sin 3x}{x}=3\\cdot\\dfrac{\\sin 3x}{3x}\\to 3$。',
    },
    {
      key: 'am_choice_2',
      type: 'choice',
      difficulty: 'basic',
      chapterOrder: 2,
      knowledgeName: '求导法则与基本公式',
      stem: '设 $f(x)=x^{3}-3x$，求 $f\'(1)$。',
      options: ['$-3$', '$0$', '$3$', '$6$'],
      answerIndex: 1,
      explanation: '$f\'(x)=3x^{2}-3$，代入 $x=1$ 得 $f\'(1)=3-3=0$。',
    },
    {
      key: 'am_choice_3',
      type: 'choice',
      difficulty: 'intermediate',
      chapterOrder: 4,
      knowledgeName: '分部积分法',
      stem: '求不定积分 $\\displaystyle\\int x e^{x}\\,dx$。',
      options: ['$(x+1)e^{x}+C$', '$(x-1)e^{x}+C$', '$x e^{x}+C$', '$\\dfrac{x^{2}}{2}e^{x}+C$'],
      answerIndex: 1,
      explanation:
        '取 $u=x,\\ dv=e^{x}dx$，则 $\\int xe^{x}dx=xe^{x}-\\int e^{x}dx=(x-1)e^{x}+C$。验算：$(x-1)e^{x}+C$ 求导得 $xe^{x}$。',
    },
    {
      key: 'am_choice_4',
      type: 'choice',
      difficulty: 'challenge',
      chapterOrder: 9,
      knowledgeName: '二阶常系数线性微分方程',
      stem: '求微分方程 $y\'\'-3y\'+2y=0$ 的通解。',
      options: [
        '$y=C_{1}e^{x}+C_{2}e^{2x}$',
        '$y=C_{1}e^{-x}+C_{2}e^{-2x}$',
        '$y=(C_{1}+C_{2}x)e^{x}$',
        '$y=C_{1}\\cos x+C_{2}\\sin 2x$',
      ],
      answerIndex: 0,
      explanation:
        '特征方程 $r^{2}-3r+2=0$ 得 $r_{1}=1,\\ r_{2}=2$，两相异实根，故通解为 $y=C_{1}e^{x}+C_{2}e^{2x}$。',
    },
    {
      key: 'am_sub_1',
      type: 'subjective',
      difficulty: 'basic',
      chapterOrder: 4,
      knowledgeName: '分部积分法',
      stem: '用分部积分法求 $\\displaystyle\\int x\\cos x\\,dx$，写出完整推导过程。',
      referenceAnswer:
        '取 $u=x,\\ dv=\\cos x\\,dx$，则 $du=dx,\\ v=\\sin x$，故 $\\int x\\cos x\\,dx=x\\sin x-\\int\\sin x\\,dx=x\\sin x+\\cos x+C$。',
      explanation:
        '$$\\int x\\cos x\\,dx=x\\sin x-\\int\\sin x\\,dx=x\\sin x+\\cos x+C$$\n验算：$\\dfrac{d}{dx}(x\\sin x+\\cos x)=\\sin x+x\\cos x-\\sin x=x\\cos x$，与原被积函数一致。',
      hint: '先确定 $u$ 与 $dv$：多项式取 $u$，三角函数取 $dv$；算完记得回代验算符号。',
      grading: {
        isCorrect: false,
        score: 68,
        steps: [
          {
            step: '设 $u=x,\\quad dv=\\cos x\\,dx$',
            status: 'correct',
            comment: '分部积分的 $u$ 与 $dv$ 选取正确，多项式取 $u$ 可以逐次降幂。',
          },
          {
            step: '$\\int x\\cos x\\,dx=x\\sin x-\\int\\sin x\\,dx$',
            status: 'correct',
            comment: '分部积分公式套用正确，减号与积分顺序无误。',
          },
          {
            step: '$\\int \\sin x\\,dx=\\cos x$',
            status: 'error',
            comment: '这里漏掉了负号：$\\int\\sin x\\,dx=-\\cos x$，符号错误会让最终结果整体反号。',
          },
          {
            step: '$=x\\sin x+\\cos x+C$',
            status: 'warning',
            comment: '结论形式正确，但需回代验算：求导后应还原为 $x\\cos x$，建议养成验算习惯。',
          },
        ],
        errorSummary:
          '主要失误在第 3 行符号处理：$\\int\\sin x\\,dx=-\\cos x$ 的负号被漏掉。复盘时请把“分部积分后逐项整理符号”单独练 3 遍。',
      },
    },
    {
      key: 'am_sub_2',
      type: 'subjective',
      difficulty: 'intermediate',
      chapterOrder: 3,
      knowledgeName: '泰勒公式',
      stem: '求极限 $\\lim\\limits_{x\\to 0}\\dfrac{\\tan x-x}{x^{3}}$，并说明所用方法。',
      referenceAnswer:
        '由 $\\tan x=x+\\dfrac{x^{3}}{3}+o(x^{3})$，代入得 $\\dfrac{\\tan x-x}{x^{3}}=\\dfrac{x^{3}/3+o(x^{3})}{x^{3}}\\to\\dfrac{1}{3}$。',
      explanation:
        '$$\\tan x=x+\\dfrac{x^{3}}{3}+o(x^{3})\\ \\Longrightarrow\\ \\lim_{x\\to 0}\\dfrac{\\tan x-x}{x^{3}}=\\dfrac{1}{3}$$\n也可用洛必达法则连续求导三次得到同一结果。',
      hint: '先写出 $\\tan x$ 的三阶泰勒展开，再用 $o(x^{3})$ 吸收高阶项。',
      grading: {
        isCorrect: false,
        score: 62,
        steps: [
          {
            step: '将 $\\tan x$ 展开为 $x+\\dfrac{x^{3}}{3}+o(x^{3})$',
            status: 'correct',
            comment: '泰勒展开阶数选择恰当，分母是 $x^{3}$，展开到三阶即可。',
          },
          {
            step: '$\\tan x-x=\\dfrac{x^{3}}{3}$',
            status: 'error',
            comment: '漏写了 $o(x^{3})$：$\\tan x-x=\\dfrac{x^{3}}{3}+o(x^{3})$，直接丢余项会导致极限论证不严谨。',
          },
          {
            step: '$\\lim=\\dfrac{1}{3}$',
            status: 'warning',
            comment: '结论正确，但需要补充“除以 $x^{3}$ 后余项 $o(1)\\to 0$”这一步说明。',
          },
        ],
        errorSummary:
          '结论 $\\dfrac{1}{3}$ 正确，但泰勒展开丢了余项 $o(x^{3})$，属于过程不严谨的典型扣分点。',
      },
    },
  ],

  /* ===================== 金融学 ===================== */
  finance: [
    {
      key: 'fi_choice_1',
      type: 'choice',
      difficulty: 'basic',
      chapterOrder: 1,
      knowledgeName: '货币层次 M0 / M1 / M2',
      stem: '在货币层次划分中，流动性最强的口径是（　）。',
      options: ['$M_{0}$', '$M_{1}$', '$M_{2}$', '准货币'],
      answerIndex: 0,
      explanation:
        '$M_{0}$ 为流通中的现金，流动性最强；$M_{1}=M_{0}+$ 活期存款，$M_{2}=M_{1}+$ 准货币，流动性依次减弱。',
    },
    {
      key: 'fi_choice_2',
      type: 'choice',
      difficulty: 'basic',
      chapterOrder: 2,
      knowledgeName: '单利与复利',
      stem: '本金 1000 元，年利率 $5\\%$，按单利计息 3 年，到期利息为（　）。',
      options: ['$50$ 元', '$100$ 元', '$150$ 元', '$157.63$ 元'],
      answerIndex: 2,
      explanation: '单利利息 $I=P\\cdot r\\cdot n=1000\\times 5\\%\\times 3=150$ 元。',
    },
    {
      key: 'fi_choice_3',
      type: 'choice',
      difficulty: 'intermediate',
      chapterOrder: 6,
      knowledgeName: '债券定价',
      stem:
        '某债券面值 100 元，票面利率 $6\\%$，期限 3 年，每年付息一次，当前市场利率 $8\\%$。其价格最接近（　）。',
      options: ['$90.00$ 元', '$94.76$ 元', '$100.00$ 元', '$105.15$ 元'],
      answerIndex: 1,
      explanation:
        '$$P=\\dfrac{6}{1.08}+\\dfrac{6}{1.08^{2}}+\\dfrac{106}{1.08^{3}}\\approx 94.76\\ \\text{元}$$\n票面利率低于市场利率，债券折价发行。',
    },
    {
      key: 'fi_choice_4',
      type: 'choice',
      difficulty: 'challenge',
      chapterOrder: 4,
      knowledgeName: '加权平均资本成本 WACC',
      stem:
        '企业权益市值 600 万元、债务市值 400 万元，权益成本 $12\\%$、债务成本 $6\\%$，所得税率 $25\\%$。其 WACC 为（　）。',
      options: ['$7.2\\%$', '$8.4\\%$', '$9.0\\%$', '$10.2\\%$'],
      answerIndex: 2,
      explanation:
        '$$WACC=\\dfrac{600}{1000}\\times 12\\%+\\dfrac{400}{1000}\\times 6\\%\\times(1-25\\%)=7.2\\%+1.8\\%=9.0\\%$$\n注意债务成本需乘以 $(1-T)$ 体现税盾。',
    },
    {
      key: 'fi_sub_1',
      type: 'subjective',
      difficulty: 'basic',
      chapterOrder: 2,
      knowledgeName: '单利与复利',
      stem: '本金 10000 元，年利率 $5\\%$，期限 3 年。分别按单利与复利计算到期本息和，并说明两者差额的来源。',
      referenceAnswer:
        '单利：$10000\\times(1+5\\%\\times 3)=11500$ 元；复利：$10000\\times(1.05)^{3}=11576.25$ 元；差额 $76.25$ 元来自利息的再投资收益。',
      explanation:
        '单利本息和 $F=P(1+r n)=11500$ 元；复利本息和 $F=P(1+r)^{n}=10000\\times1.157625=11576.25$ 元。\n差额 $=11576.25-11500=76.25$ 元，本质是前两年利息在第 3 年继续生息。',
      hint: '先分别写出单利与复利本息和公式，再作差解释“利滚利”。',
      grading: {
        isCorrect: false,
        score: 70,
        steps: [
          {
            step: '单利本息和 $=10000\\times(1+5\\%\\times3)=11500$ 元',
            status: 'correct',
            comment: '单利公式 $F=P(1+rn)$ 使用正确。',
          },
          {
            step: '复利本息和 $=10000\\times(1+1.05)^{3}=11576.25$ 元',
            status: 'error',
            comment: '复利底数写错：应为 $(1+5\\%)^{3}=1.05^{3}$，写成 $(1+1.05)$ 会把利率放大成 $105\\%$。',
          },
          {
            step: '差额 $=76.25$ 元，来自利息再投资',
            status: 'warning',
            comment: '差额结论依赖上一步计算，底数改正后差额才会是 $76.25$ 元，需同步复核数值。',
          },
        ],
        errorSummary:
          '复利公式底数把 $1+5\\%$ 误写成 $1+1.05$，是利率百分数换算的典型失误，注意 $5\\%=0.05$。',
      },
    },
    {
      key: 'fi_sub_2',
      type: 'subjective',
      difficulty: 'intermediate',
      chapterOrder: 6,
      knowledgeName: '久期与凸性',
      stem:
        '某债券价格 94.76 元，麦考利久期为 2.83 年，到期收益率 $8\\%$。求修正久期，并解释利率上升 $1\\%$ 时价格如何变化。',
      referenceAnswer:
        '$D^{*}=\\dfrac{D_{Mac}}{1+y}=\\dfrac{2.83}{1.08}\\approx 2.62$；$\\dfrac{\\Delta P}{P}\\approx -D^{*}\\Delta y=-2.62\\%$，价格约下跌 $2.62\\%$。',
      explanation:
        '$$D^{*}=\\dfrac{D_{Mac}}{1+y}=\\dfrac{2.83}{1.08}\\approx 2.62$$\n$$\\dfrac{\\Delta P}{P}\\approx -D^{*}\\Delta y=-2.62\\times 1\\%=-2.62\\%$$\n利率上升时债券价格下跌，久期越长价格对利率越敏感。',
      hint: '先除以 $(1+y)$ 得到修正久期，再用价格变动近似公式。',
      grading: {
        isCorrect: false,
        score: 65,
        steps: [
          {
            step: '$D^{*}=2.83$',
            status: 'error',
            comment: '直接用了麦考利久期，忘记除以 $(1+y)$：$D^{*}=\\dfrac{2.83}{1.08}\\approx 2.62$。',
          },
          {
            step: '$\\dfrac{\\Delta P}{P}\\approx -2.83\\%$',
            status: 'warning',
            comment: '公式方向正确，但代入的久期应为修正久期 $2.62$，修正后价格约下跌 $2.62\\%$。',
          },
        ],
        errorSummary:
          '核心错因是混淆麦考利久期与修正久期，务必记住 $D^{*}=\\dfrac{D_{Mac}}{1+y}$，价格近似只使用修正久期。',
      },
    },
  ],

  /* ===================== 英语 CET-4 ===================== */
  'english:cet4': [
    {
      key: 'c4_choice_1',
      type: 'choice',
      difficulty: 'basic',
      chapterOrder: 1,
      knowledgeName: '高频词汇与词根词缀',
      stem: 'The prefix "un-" in the word "unfair" means ____.',
      options: ['again', 'not', 'before', 'together'],
      answerIndex: 1,
      explanation:
        '前缀 un- 表示否定“不、非”，unfair 即“不公平的”。同类词：unable、unhappy、unclear。',
    },
    {
      key: 'c4_choice_2',
      type: 'choice',
      difficulty: 'basic',
      chapterOrder: 3,
      knowledgeName: '选词填空',
      stem: 'The manager insisted that the report ____ before Friday.',
      options: ['is finished', 'be finished', 'will finish', 'finishing'],
      answerIndex: 1,
      explanation:
        'insist 表示“坚持要求”时，其后宾语从句用虚拟语气 $(should)+$ 动词原形；被动语态为 be finished。',
    },
    {
      key: 'c4_choice_3',
      type: 'choice',
      difficulty: 'intermediate',
      chapterOrder: 3,
      knowledgeName: '仔细阅读',
      stem: 'Not until midnight ____ the lost keys in the drawer.',
      options: ['did he find', 'he found', 'he did find', 'found he'],
      answerIndex: 0,
      explanation:
        'Not until 置于句首时主句需部分倒装：did he find。还原语序为 He did not find the lost keys until midnight。',
    },
    {
      key: 'c4_choice_4',
      type: 'choice',
      difficulty: 'challenge',
      chapterOrder: 4,
      knowledgeName: '段落汉译英',
      stem: '下列哪一句最恰当地翻译了“中国传统文化源远流长，对世界文明产生了深远影响”？',
      options: [
        'Chinese traditional culture has a long history, it influenced world civilization deeply.',
        'Chinese traditional culture, which dates back to ancient times, has exerted a profound influence on world civilization.',
        'Chinese traditional culture is very long, and it has deep influence to world civilization.',
        'China traditional culture long history, influence world civilization very much.',
      ],
      answerIndex: 1,
      explanation:
        'B 用 which 引导非限制性定语从句合并两个分句，避免逗号粘连，并用 exerted a profound influence on 替换生硬的直译。',
    },
    {
      key: 'c4_sub_1',
      type: 'subjective',
      difficulty: 'basic',
      chapterOrder: 4,
      knowledgeName: '段落汉译英',
      stem: '把下面这句话翻译成英文，注意避免逗号粘连：中国传统文化源远流长，对世界文明产生了深远影响。',
      referenceAnswer:
        'Chinese traditional culture, which dates back to ancient times, has exerted a profound influence on world civilization.',
      explanation:
        '参考译文：Chinese traditional culture, which dates back to ancient times, has exerted a profound influence on world civilization.\n技巧：用 which 引导的非限制性定语从句合并两个分句，主句谓语用现在完成时 has exerted。',
      hint: '两个中文分句不要只用逗号连接，可考虑用 which 从句或分词结构合并。',
      grading: {
        isCorrect: false,
        score: 71,
        steps: [
          {
            step: 'Chinese traditional culture has a long history',
            status: 'correct',
            comment: '主句表达基本达意，用词正确。',
          },
          {
            step: 'it has a deep influence on world civilization',
            status: 'error',
            comment: '两个完整句仅用逗号连接，属于 run-on sentence；应改为 which 从句或分号连接，并用 has exerted a profound influence on。',
          },
          {
            step: 'Chinese traditional culture has a long history, it has a deep influence on world civilization.',
            status: 'warning',
            comment: '时态前后虽一致，但整句仍为逗号粘连，需合并为一句。',
          },
        ],
        errorSummary:
          '典型中式翻译问题：逗号粘连 + 直译。建议积累“dates back to ancient times”“exert a profound influence on”等固定表达。',
      },
    },
    {
      key: 'c4_sub_2',
      type: 'subjective',
      difficulty: 'intermediate',
      chapterOrder: 4,
      knowledgeName: '议论文写作',
      stem: 'Write a topic sentence with two supporting points for the topic: Should college students take part-time jobs?',
      referenceAnswer:
        'Topic sentence: College students should take part-time jobs because such experience builds practical skills and teaches time management. Supporting points: 1) real working experience; 2) balancing study and work.',
      explanation:
        '参考结构：Topic sentence（明确立场）+ Supporting point 1（实践能力）+ Supporting point 2（时间管理）+ 一句总结。\n注意主谓一致与段落主题句单一论点原则。',
      hint: '先写一句明确的立场句，再给两个可展开的理由，不必展开完整段落。',
      grading: {
        isCorrect: false,
        score: 66,
        steps: [
          {
            step: 'College students should take part-time jobs because it is good.',
            status: 'warning',
            comment: '有立场但理由空泛，good 无法支撑论证，建议改写为具体收益（practical skills / time management）。',
          },
          {
            step: 'First, students can get money. Second, they can get money too.',
            status: 'error',
            comment: '两个分论点重复，且未体现论证层次；第二点应改为时间管理或职业认知。',
          },
        ],
        errorSummary:
          '主要问题是论点空泛与分论点重复。用“主题句 + 两个不重复的具体理由”即可快速提升 Task Response。',
      },
    },
  ],

  /* ===================== 英语 CET-6 ===================== */
  'english:cet6': [
    {
      key: 'c6_choice_1',
      type: 'choice',
      difficulty: 'basic',
      chapterOrder: 1,
      knowledgeName: '熟词僻义',
      stem: 'In "The committee will address the issue tomorrow", the word "address" means ____.',
      options: ['to write an address', 'to deal with', 'to speak to', 'to send a letter'],
      answerIndex: 1,
      explanation: 'address 的熟词僻义为“处理、应对（问题）”，相当于 deal with / tackle。',
    },
    {
      key: 'c6_choice_2',
      type: 'choice',
      difficulty: 'basic',
      chapterOrder: 1,
      knowledgeName: '学术词汇',
      stem: 'Which word is closest in meaning to "significant" in academic writing?',
      options: ['important', 'beautiful', 'sudden', 'expensive'],
      answerIndex: 0,
      explanation: 'significant 在学术语境中表示“重要的、显著的”，与 important 最接近。',
    },
    {
      key: 'c6_choice_3',
      type: 'choice',
      difficulty: 'intermediate',
      chapterOrder: 3,
      knowledgeName: '深度阅读',
      stem: 'Not only ____ the theory, but he also proved it with experiments.',
      options: ['did he propose', 'he proposed', 'he did propose', 'proposed he'],
      answerIndex: 0,
      explanation:
        'Not only 置于句首时前一分句部分倒装：did he propose；后半句 but he also 保持陈述语序。',
    },
    {
      key: 'c6_choice_4',
      type: 'choice',
      difficulty: 'challenge',
      chapterOrder: 4,
      knowledgeName: '翻译技巧',
      stem: '“保护环境不仅关乎当代人的福祉，也决定着子孙后代的未来。”最恰当的译文是（　）。',
      options: [
        'Protect environment concerns people welfare, also decide next generations future.',
        'Protecting the environment not only concerns the well-being of the present generation but also determines the future of generations to come.',
        'Environment protection is very important for people and future.',
        'The environment protects people welfare and future generations.',
      ],
      answerIndex: 1,
      explanation:
        'B 用动名词短语作主语，not only ... but also ... 前后结构对称，well-being 与 generations to come 为地道表达。',
    },
    {
      key: 'c6_sub_1',
      type: 'subjective',
      difficulty: 'basic',
      chapterOrder: 4,
      knowledgeName: '段落汉译英',
      stem: '翻译：保护环境不仅关乎当代人的福祉，也决定着子孙后代的未来。',
      referenceAnswer:
        'Protecting the environment not only concerns the well-being of the present generation but also determines the future of generations to come.',
      explanation:
        '参考译文：Protecting the environment not only concerns the well-being of the present generation but also determines the future of generations to come.\n技巧：动名词作主语，not only ... but also ... 保持结构对称。',
      hint: '中文无主句可用动名词短语作主语，并注意 not only 与 but also 的呼应。',
      grading: {
        isCorrect: false,
        score: 68,
        steps: [
          {
            step: 'Protect environment not only concerns people welfare',
            status: 'error',
            comment: '主语应为动名词 Protecting the environment；people welfare 应改为 people’s well-being 或 the well-being of the present generation。',
          },
          {
            step: 'also decide the future of next generations',
            status: 'error',
            comment: 'not only 结构缺少 but also 呼应，且 decide 应为第三人称单数 determines。',
          },
        ],
        errorSummary:
          '两个典型失误：动名词作主语缺失、not only ... but also ... 结构不完整，另需注意主谓一致。',
      },
    },
    {
      key: 'c6_sub_2',
      type: 'subjective',
      difficulty: 'intermediate',
      chapterOrder: 4,
      knowledgeName: '议论文与图表作文',
      stem: 'Describe the trend in one sentence: the number of online course users rose from 20 million in 2020 to 65 million in 2024.',
      referenceAnswer:
        'The number of online course users more than tripled from 20 million in 2020 to 65 million in 2024, indicating a rapid growth in demand for digital learning.',
      explanation:
        '参考句型：The number of ... rose/increased from ... to ..., indicating ....\n注意 by 表示幅度、to 表示终值；可补充 more than tripled 提升表达层次。',
      hint: '抓住 from ... to ... 的时间区间，并补一个趋势总结词（rapid growth / steady rise）。',
      grading: {
        isCorrect: false,
        score: 72,
        steps: [
          {
            step: 'The number of online course users increased from 20 million to 65 million.',
            status: 'correct',
            comment: '数据引用准确，from ... to ... 使用正确。',
          },
          {
            step: 'in 2020 to 2024, it increased by 45 million.',
            status: 'warning',
            comment: 'increase by 45 million 表示增量，表达正确但略平；可改为 more than tripled 并补充趋势总结。',
          },
        ],
        errorSummary:
          '数据描述基本正确，缺少趋势总结句（indicating ...）会让 Task 1 的概述分（Overview）拿不满。',
      },
    },
  ],

  /* ===================== 英语 IELTS ===================== */
  'english:ielts': [
    {
      key: 'ie_choice_1',
      type: 'choice',
      difficulty: 'basic',
      chapterOrder: 1,
      knowledgeName: '学术场景词汇',
      stem: 'In Task 1, "The chart illustrates the proportion of ..." The word "illustrates" is closest to ____.',
      options: ['shows', 'hides', 'changes', 'limits'],
      answerIndex: 0,
      explanation: 'illustrate 在图表描述中意为“展示、说明”，与 show 同义，是 Task 1 高频动词。',
    },
    {
      key: 'ie_choice_2',
      type: 'choice',
      difficulty: 'basic',
      chapterOrder: 1,
      knowledgeName: '冠词与时态',
      stem: 'The number of students ____ increased sharply since 2020.',
      options: ['has', 'have', 'is', 'were'],
      answerIndex: 0,
      explanation:
        '主语中心词是 the number（单数），谓语用 has increased；since 2020 提示现在完成时。',
    },
    {
      key: 'ie_choice_3',
      type: 'choice',
      difficulty: 'intermediate',
      chapterOrder: 2,
      knowledgeName: '同义替换识别',
      stem: 'In listening, "a rise in living costs" is most likely paraphrased as ____.',
      options: ['an increase in the cost of living', 'a fall in house prices', 'a change in lifestyle', 'a drop in income'],
      answerIndex: 0,
      explanation: 'rise ≈ increase，living costs ≈ the cost of living，同义替换是雅思听力定位答案的核心。',
    },
    {
      key: 'ie_choice_4',
      type: 'choice',
      difficulty: 'challenge',
      chapterOrder: 3,
      knowledgeName: '判断 / 选择 / 填空',
      stem:
        '原文：The museum is closed on Mondays. 题目：The museum opens every day. 判断结果为（　）。',
      options: ['True', 'False', 'Not Given', '无法判断'],
      answerIndex: 1,
      explanation:
        '原文明确“周一闭馆”，与题目“每天都开放”直接矛盾，因此为 False；Not Given 指原文未提及。',
    },
    {
      key: 'ie_sub_1',
      type: 'subjective',
      difficulty: 'basic',
      chapterOrder: 4,
      knowledgeName: 'Task 1 图表描述',
      stem:
        'Write one sentence describing this trend: the percentage of households with internet access rose from 40% in 2010 to 90% in 2024.',
      referenceAnswer:
        'The percentage of households with internet access more than doubled from 40% in 2010 to 90% in 2024, reflecting a dramatic expansion of digital connectivity.',
      explanation:
        '参考句型：The percentage of ... rose from ... to ..., reflecting ....\nTask 1 描述趋势时可使用 more than doubled / soared / climbed steadily 等表达，并补一个概述性结论。',
      hint: '注意 percentage 作主语，搭配 rise from ... to ...；结尾加 reflecting 概括趋势。',
      grading: {
        isCorrect: false,
        score: 70,
        steps: [
          {
            step: 'The percentage of households with internet access rise from 40% to 90%.',
            status: 'error',
            comment: '时态与主谓一致错误：应改为 rose（过去）或 has risen（现在完成）；percentage 为单数主语。',
          },
          {
            step: 'in 2010 and 2024',
            status: 'warning',
            comment: '时间区间应写成 from 2010 to 2024，and 无法体现起止关系。',
          },
        ],
        errorSummary:
          'Task 1 数据句的两个高频扣分点：时态与主谓一致、from ... to ... 区间表达，另建议补充趋势概述。',
      },
    },
    {
      key: 'ie_sub_2',
      type: 'subjective',
      difficulty: 'intermediate',
      chapterOrder: 4,
      knowledgeName: 'Task 2 议论文',
      stem:
        'Write an introduction (2-3 sentences) for: Some people believe universities should only offer courses that lead to well-paid jobs. To what extent do you agree or disagree?',
      referenceAnswer:
        'While employment prospects are an important consideration, I partly disagree that universities should only offer job-oriented courses, because basic research and the humanities also create long-term social value.',
      explanation:
        '参考结构：背景改写 + 明确立场（partly disagree）+ 限定条件（long-term social value）。\n注意立场必须清晰，不能只写 it is a controversial topic。',
      hint: '引言包含三件事：改写题目、表明立场、预告两个主体段方向。',
      grading: {
        isCorrect: false,
        score: 64,
        steps: [
          {
            step: 'Nowadays, this is a controversial topic. I agree.',
            status: 'error',
            comment: '只有套话且立场模糊，没有改写题目，也没有给出理由，Task Response 会明显失分。',
          },
          {
            step: 'Universities should teach useful courses.',
            status: 'warning',
            comment: '观点过于笼统，useful 需具体化为 well-paid / job-oriented，并补一句让步或限定条件。',
          },
        ],
        errorSummary:
          '引言缺少题目改写与明确立场，属于 Task 2 最常见的低分结构。建议套用“背景 + 立场 + 理由预告”三步模板。',
      },
    },
  ],
}

function poolKey(subjectId: SubjectId, direction?: EnglishDirection): string {
  return direction ? `${subjectId}:${direction}` : subjectId
}

interface ResolvedSeed extends DemoSeed {
  chapterId: string
  chapterTitle: string
  knowledgeId: string
}

/** 把演示种子解析到大纲中的真实章节 / 知识点，解析失败则丢弃 */
function resolveSeeds(subjectId: SubjectId, direction?: EnglishDirection): ResolvedSeed[] {
  const seeds = POOLS[poolKey(subjectId, direction)] ?? POOLS.advanced_math
  const chapters = getChapters(subjectId, direction)
  const resolved: ResolvedSeed[] = []
  for (const seed of seeds) {
    const chapter = chapters.find((item) => item.order === seed.chapterOrder)
    const knowledge = chapter?.knowledge.find((item) => item.name === seed.knowledgeName)
    if (!chapter || !knowledge) continue
    resolved.push({
      ...seed,
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      knowledgeId: knowledge.id,
    })
  }
  return resolved
}

const DIFFICULTY_ORDER: QuizDifficulty[] = ['basic', 'intermediate', 'challenge']

export interface DemoQuizParams {
  subjectId: SubjectId
  direction?: EnglishDirection
  difficulty: QuizDifficulty
  typePreset: QuizTypePreset
  /** 本次目标知识点（薄弱点或指定章节知识点） */
  targets: QuizTarget[]
}

function quotaOf(typePreset: QuizTypePreset): { choice: number; subjective: number } {
  if (typePreset === 'subjective') return { choice: 0, subjective: 2 }
  if (typePreset === 'choice') return { choice: 4, subjective: 0 }
  return { choice: 2, subjective: 1 }
}

/** 生成演示题库题目：优先命中目标知识点，其次贴近所选难度 */
export function generateDemoQuiz(params: DemoQuizParams): QuizQuestion[] {
  const resolved = resolveSeeds(params.subjectId, params.direction)
  const targetIds = new Set(params.targets.map((target) => target.id))
  const targetIndex = DIFFICULTY_ORDER.indexOf(params.difficulty)

  const pick = (type: 'choice' | 'subjective', count: number): ResolvedSeed[] => {
    return resolved
      .filter((seed) => seed.type === type)
      .slice()
      .sort((a, b) => {
        const aTarget = targetIds.has(a.knowledgeId) ? 0 : 1
        const bTarget = targetIds.has(b.knowledgeId) ? 0 : 1
        if (aTarget !== bTarget) return aTarget - bTarget
        const aDist = Math.abs(DIFFICULTY_ORDER.indexOf(a.difficulty) - targetIndex)
        const bDist = Math.abs(DIFFICULTY_ORDER.indexOf(b.difficulty) - targetIndex)
        return aDist - bDist
      })
      .slice(0, count)
  }

  const quota = quotaOf(params.typePreset)
  const chosen = [...pick('choice', quota.choice), ...pick('subjective', quota.subjective)]

  return chosen.map((seed): QuizQuestion => {
    if (seed.type === 'choice') {
      return {
        id: `demoq_${seed.key}`,
        type: 'choice',
        difficulty: seed.difficulty,
        stem: seed.stem,
        options: seed.options,
        referenceAnswer: String(seed.answerIndex ?? 0),
        explanation: seed.explanation,
        chapterId: seed.chapterId,
        chapterTitle: seed.chapterTitle,
        knowledgeId: seed.knowledgeId,
        knowledgeName: seed.knowledgeName,
      }
    }
    return {
      id: `demoq_${seed.key}`,
      type: 'subjective',
      difficulty: seed.difficulty,
      stem: seed.stem,
      referenceAnswer: seed.referenceAnswer ?? '',
      explanation: seed.explanation,
      hint: seed.hint,
      chapterId: seed.chapterId,
      chapterTitle: seed.chapterTitle,
      knowledgeId: seed.knowledgeId,
      knowledgeName: seed.knowledgeName,
    }
  })
}

/** 通用逐行批改模板：用于真实模型出题但视觉模型未配置时的兜底 */
function genericGrading(question: QuizQuestion, subjectLabel: string): HandwritingGradeResult {
  return {
    isCorrect: false,
    score: 66,
    recognizedSteps: [
      {
        step: `已识别与“${question.knowledgeName}”相关的作答步骤`,
        status: 'correct',
        comment: '解题方向与题目要求一致，能看出你抓住了核心考点。',
      },
      {
        step: '中间推导出现符号 / 语法层面的典型失误',
        status: 'error',
        comment: `这份${subjectLabel}作答在第 2 步出现了常见失误，建议对照标准推导逐步核对。`,
      },
      {
        step: '最终结论需要回代验算',
        status: 'warning',
        comment: '结论形式基本成立，但缺少验算或收束说明，建议补一句检验。',
      },
    ],
    errorSummary: `逐行审阅发现 1 处关键失误与 1 处待完善步骤，建议对照标准推导重做一遍，并重点检查${question.knowledgeName}的相关细节。`,
    standardSolution: question.explanation || question.referenceAnswer,
    errorType: 'calculation_error',
    isDemo: true,
  }
}

/**
 * 高保真逐行批改 Mock：与演示题库中的主观题强匹配；
 * 真实模型出题时回退为学科通用批改模板。
 */
export function getDemoHandwritingGrade(
  question: QuizQuestion,
  subjectId: SubjectId,
  direction?: EnglishDirection,
): HandwritingGradeResult {
  const seed = resolveSeeds(subjectId, direction).find(
    (item) => item.type === 'subjective' && item.stem === question.stem,
  )
  if (!seed?.grading) {
    return genericGrading(question, '手写')
  }
  return {
    isCorrect: seed.grading.isCorrect,
    score: seed.grading.score,
    recognizedSteps: seed.grading.steps,
    errorSummary: seed.grading.errorSummary,
    standardSolution: seed.explanation,
    errorType: seed.grading.isCorrect ? undefined : 'strategy_missing',
    isDemo: true,
  }
}

/* ===================== 一键示例手写推导 ===================== */

const SAMPLE_LINES: Record<string, string[]> = {
  advanced_math: [
    '解：由分部积分公式',
    '∫ x·cos x dx = x·sin x − ∫ sin x dx',
    '= x·sin x + cos x + C',
    '（注意 ∫sin x dx 前的负号）',
  ],
  finance: [
    '解：P = Σ CFt / (1+y)^t',
    '= 6/1.08 + 6/1.08² + 106/1.08³',
    '≈ 94.76（元）',
    'D* = D/(1+y) ≈ 2.62',
  ],
  'english:cet4': [
    'My translation:',
    'Traditional culture dates back to ancient times',
    'and has influenced world civilization.',
    '(avoid run-on sentences)',
  ],
  'english:cet6': [
    'My translation:',
    'Protecting the environment not only concerns',
    'the present generation but also the future.',
    '(not only ... but also ...)',
  ],
  'english:ielts': [
    'My answer:',
    'The percentage more than doubled from 40%',
    'in 2010 to 90% in 2024, reflecting rapid growth.',
    '(Task 1 overview)',
  ],
}

/** 取某学科 / 子方向的示例手写推导文本（用于画板一键填入） */
export function getSampleHandwritingLines(subjectId: SubjectId, direction?: EnglishDirection): string[] {
  return SAMPLE_LINES[poolKey(subjectId, direction)] ?? SAMPLE_LINES.advanced_math
}

/** 难度中文标签（供页面直接使用） */
export function difficultyLabel(difficulty: QuizDifficulty): string {
  return QUIZ_DIFFICULTY_LABELS[difficulty]
}
