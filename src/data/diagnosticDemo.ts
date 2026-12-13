/**
 * 高保真本地示范题库（摸底诊断兜底）。
 *
 * 触发场景：游客模式 / 未填写 DeepSeek API Key / DeepSeek 未启用 / 真实请求报错。
 * 题目严格按学科（及英语子方向）的章节组织，仅从用户已学章节中抽取，绝不超纲。
 * 知识点通过“章节序号 + 知识点名称”在运行时解析到 curriculum 中的真实 id，
 * 避免与大纲 id 硬耦合。
 */
import { getChapters } from '@/data/curriculum'
import type {
  DiagnosticQuestion,
  EnglishDirection,
  KnowledgeNode,
  SubjectId,
} from '@/types/study'
import { genId } from '@/data/defaults'

interface DemoQuestionSeed {
  /** 章节序号（1-based），对应 getChapters 返回的顺序 */
  chapterOrder: number
  /** 必须与该章节下某个知识点名称完全一致 */
  knowledgeName: string
  stem: string
  options: string[]
  /** 正确选项索引（0-based） */
  answer: number
  explanation: string
}

/* ===================== 金融学 ===================== */
const financeSeeds: DemoQuestionSeed[] = [
  {
    chapterOrder: 1, knowledgeName: '货币的职能',
    stem: '货币在商品交换中充当交易媒介，这体现了货币的哪一项基本职能？',
    options: ['价值尺度', '流通手段', '贮藏手段', '支付手段'],
    answer: 1,
    explanation: '流通手段（交易媒介）指货币在商品买卖中充当交换的媒介；价值尺度是计价单位，二者不同。',
  },
  {
    chapterOrder: 1, knowledgeName: '货币层次 M0 / M1 / M2',
    stem: '下列关于我国货币层次的说法，正确的是：',
    options: ['M0 仅指流通中现金', 'M1 = M0 + 单位定期存款', 'M2 中不包含居民储蓄存款', 'M0 的流动性弱于 M2'],
    answer: 0,
    explanation: 'M0 即流通中现金，是流动性最强的货币层次；M1 = M0 + 单位活期存款；M2 包含居民储蓄存款与单位定期存款。',
  },
  {
    chapterOrder: 2, knowledgeName: '现值与终值',
    stem: '若年利率为 $5\\%$（每年复利一次），则 1 年后的 105 元在当前的现值约为：',
    options: ['95 元', '100 元', '105 元', '110 元'],
    answer: 1,
    explanation: '现值 $PV = \\dfrac{FV}{(1+r)^n} = \\dfrac{105}{1.05} = 100$ 元。',
  },
  {
    chapterOrder: 2, knowledgeName: '到期收益率 YTM',
    stem: '债券的到期收益率（YTM）是指：',
    options: ['债券每年支付的票面利率', '使债券未来现金流现值等于当前价格的贴现率', '债券持有期内的价差收益率', '发行人承诺的最高收益率'],
    answer: 1,
    explanation: 'YTM 是令债券未来各期现金流（票息与本金）的现值等于其当前市场价格的贴现率，反映持有到期的年化回报。',
  },
  {
    chapterOrder: 3, knowledgeName: '直接融资与间接融资',
    stem: '企业通过发行股票向投资者直接募集资金，属于：',
    options: ['间接融资', '直接融资', '内部融资', '贸易融资'],
    answer: 1,
    explanation: '直接融资是资金需求方直接向资金供给方融通（如股票、债券），无需金融中介作为债务人；银行贷款属于间接融资。',
  },
  {
    chapterOrder: 3, knowledgeName: '货币市场与资本市场',
    stem: '下列属于货币市场工具的是：',
    options: ['股票', '10 年期国债', '同业拆借', '普通股'],
    answer: 2,
    explanation: '货币市场工具期限在 1 年以内，如同业拆借、回购协议、短期国库券；股票与长期债券属于资本市场工具。',
  },
  {
    chapterOrder: 4, knowledgeName: '净现值 NPV 与内部收益率 IRR',
    stem: '某项目初始投资 100 万元，1 年后回收 110 万元，资本成本为 $8\\%$。则该项目的 NPV 约为：',
    options: ['1.85 万元', '10 万元', '-1.85 万元', '0 万元'],
    answer: 0,
    explanation: '$NPV = \\dfrac{110}{1.08} - 100 \\approx 101.85 - 100 = 1.85$ 万元，NPV 大于 0 时项目可行。',
  },
  {
    chapterOrder: 4, knowledgeName: '加权平均资本成本 WACC',
    stem: '关于加权平均资本成本（WACC），下列说法正确的是：',
    options: ['只考虑债务成本', '是股权与债务资本成本按市值权重加权的平均，且债务成本通常取税后值', '等于无风险利率', '与企业税率无关'],
    answer: 1,
    explanation: '$WACC = \\dfrac{E}{V}r_E + \\dfrac{D}{V}r_D(1-T)$，债务成本因利息税盾需乘以 $(1-T)$，权重按市值计算。',
  },
  {
    chapterOrder: 5, knowledgeName: '资本资产定价模型 CAPM',
    stem: '根据 CAPM，某股票的 $\\beta=1.2$，无风险利率为 $3\\%$，市场组合预期收益率为 $8\\%$，则该股票的预期收益率为：',
    options: ['8.0%', '9.0%', '9.6%', '12.6%'],
    answer: 1,
    explanation: '$E(r_i) = r_f + \\beta_i[E(r_M)-r_f] = 3\\% + 1.2\\times(8\\%-3\\%) = 3\\% + 6\\% = 9\\%$。',
  },
  {
    chapterOrder: 5, knowledgeName: '有效市场假说',
    stem: '在半强式有效市场中，下列哪种信息无法带来超额收益？',
    options: ['内幕信息', '历史价格信息', '所有公开信息', '私人未公开信息'],
    answer: 2,
    explanation: '半强式有效市场中，证券价格已充分反映所有公开可得信息（含历史与公开信息），仅内幕信息可能带来超额收益。',
  },
  {
    chapterOrder: 6, knowledgeName: '久期与凸性',
    stem: '其他条件相同，下列哪种债券的久期通常最长？',
    options: ['票面利率高的短期债券', '票面利率低的长期债券', '零息长期债券', '浮动利率短期债券'],
    answer: 2,
    explanation: '久期随到期期限延长而增加、随票面利率提高而缩短；零息债券的久期等于其到期期限，因此长期零息债券久期最长。',
  },
  {
    chapterOrder: 6, knowledgeName: '期权定价基础',
    stem: '其他条件不变，标的资产价格波动率上升，通常会使看涨期权与看跌期权的价值：',
    options: ['均上升', '均下降', '看涨上升、看跌下降', '不受影响'],
    answer: 0,
    explanation: '波动率上升增加了期权变为实值的概率，且期权下跌损失有限（仅权利金），因此看涨与看跌期权价值均上升。',
  },
  {
    chapterOrder: 7, knowledgeName: '信用风险与市场风险',
    stem: '商业银行因借款人违约而遭受损失的风险属于：',
    options: ['市场风险', '信用风险', '操作风险', '流动性风险'],
    answer: 1,
    explanation: '信用风险是交易对手或债务人未能履行合约义务而导致损失的风险；市场风险源于利率、汇率、股价等市场价格波动。',
  },
  {
    chapterOrder: 7, knowledgeName: '巴塞尔协议与资本充足率',
    stem: '巴塞尔协议对商业银行资本充足率的核心要求，主要目的是：',
    options: ['提高银行盈利水平', '限制银行吸收存款', '以资本吸收损失、防范系统性风险', '统一银行 IT 系统'],
    answer: 2,
    explanation: '资本充足率要求银行以自有资本覆盖风险加权资产，确保在损失发生时有足够缓冲，从而维护金融体系稳定。',
  },
  {
    chapterOrder: 8, knowledgeName: '货币政策三大工具',
    stem: '下列不属于中央银行货币政策“三大法宝”的是：',
    options: ['公开市场操作', '存款准备金率', '再贴现率', '财政预算'],
    answer: 3,
    explanation: '货币政策三大工具为公开市场操作、存款准备金率、再贴现（贷款）率；财政预算属于财政政策工具。',
  },
  {
    chapterOrder: 8, knowledgeName: '汇率决定理论',
    stem: '根据购买力平价理论，两国汇率长期由什么决定？',
    options: ['两国利率之差', '两国物价水平之比', '两国 GDP 之差', '两国政府债务之比'],
    answer: 1,
    explanation: '绝对购买力平价认为汇率等于两国一般物价水平之比；利率差异是利率平价理论关注的变量。',
  },
]

/* ===================== 高等数学 ===================== */
const mathSeeds: DemoQuestionSeed[] = [
  {
    chapterOrder: 1, knowledgeName: '两个重要极限',
    stem: '极限 $\\lim_{x\\to 0}\\dfrac{\\sin x}{x}$ 的值为：',
    options: ['0', '1', '$\\infty$', '不存在'],
    answer: 1,
    explanation: '这是第一个重要极限：$\\lim_{x\\to 0}\\dfrac{\\sin x}{x}=1$。',
  },
  {
    chapterOrder: 1, knowledgeName: '函数的连续性',
    stem: '函数 $f(x)$ 在点 $x_0$ 处连续的充要条件是：',
    options: ['$f(x_0)$ 存在即可', '$\\lim_{x\\to x_0}f(x)$ 存在即可', '$\\lim_{x\\to x_0}f(x)=f(x_0)$', '$f(x)$ 在该点可导'],
    answer: 2,
    explanation: '连续性要求函数在该点有定义、极限存在，且极限值等于函数值，即 $\\lim_{x\\to x_0}f(x)=f(x_0)$。',
  },
  {
    chapterOrder: 2, knowledgeName: '导数的定义',
    stem: '函数 $f(x)=x^2$ 在 $x=1$ 处的导数 $f\'(1)$ 为：',
    options: ['1', '2', '0', '$2x$'],
    answer: 1,
    explanation: '$f\'(x)=2x$，故 $f\'(1)=2$。导数定义为 $f\'(x_0)=\\lim_{\\Delta x\\to 0}\\dfrac{f(x_0+\\Delta x)-f(x_0)}{\\Delta x}$。',
  },
  {
    chapterOrder: 2, knowledgeName: '求导法则与基本公式',
    stem: '设 $y=\\ln x$，则 $y\'$ 等于：',
    options: ['$\\dfrac{1}{x}$', '$x$', '$\\ln x$', '$e^x$'],
    answer: 0,
    explanation: '基本求导公式：$(\\ln x)\' = \\dfrac{1}{x}$。',
  },
  {
    chapterOrder: 3, knowledgeName: '洛必达法则',
    stem: '极限 $\\lim_{x\\to 0}\\dfrac{e^x-1}{x}$ 的值为：',
    options: ['0', '1', '$e$', '不存在'],
    answer: 1,
    explanation: '该极限为 $\\frac{0}{0}$ 型，由洛必达法则 $\\lim_{x\\to 0}\\dfrac{e^x}{1}=1$。',
  },
  {
    chapterOrder: 3, knowledgeName: '函数单调性与极值',
    stem: '设 $f\'(x_0)=0$ 且 $f\'\'(x_0)>0$，则 $f(x)$ 在 $x_0$ 处：',
    options: ['取得极大值', '取得极小值', '为拐点', '无法判断'],
    answer: 1,
    explanation: '二阶导数判别法：驻点处二阶导数大于 0，曲线凹向上，函数取得极小值。',
  },
  {
    chapterOrder: 4, knowledgeName: '换元积分法',
    stem: '不定积分 $\\int 2x\\cos(x^2)\\,dx$ 等于：',
    options: ['$\\sin(x^2)+C$', '$\\cos(x^2)+C$', '$x^2\\sin x+C$', '$2\\sin x+C$'],
    answer: 0,
    explanation: '令 $u=x^2$，则 $du=2x\\,dx$，$\\int \\cos u\\,du = \\sin u + C = \\sin(x^2)+C$。',
  },
  {
    chapterOrder: 4, knowledgeName: '分部积分法',
    stem: '不定积分 $\\int x e^x\\,dx$ 等于：',
    options: ['$x e^x - e^x + C$', '$x e^x + e^x + C$', '$e^x + C$', '$\\dfrac{x^2}{2}e^x+C$'],
    answer: 0,
    explanation: '分部积分 $\\int u\\,dv = uv - \\int v\\,du$，取 $u=x,\\ dv=e^x dx$，得 $x e^x - \\int e^x dx = x e^x - e^x + C$。',
  },
  {
    chapterOrder: 5, knowledgeName: '微积分基本定理',
    stem: '设 $F(x)=\\int_a^x f(t)\\,dt$，且 $f$ 连续，则 $F\'(x)$ 等于：',
    options: ['$f(x)$', '$F(x)$', '$f(a)$', '0'],
    answer: 0,
    explanation: '微积分基本定理（变上限积分求导）：若 $f$ 连续，则 $\\dfrac{d}{dx}\\int_a^x f(t)\\,dt = f(x)$。',
  },
  {
    chapterOrder: 5, knowledgeName: '反常积分',
    stem: '反常积分 $\\int_1^{+\\infty}\\dfrac{1}{x^2}\\,dx$ 的值为：',
    options: ['发散', '1', '$\\infty$', '0'],
    answer: 1,
    explanation: '$\\int_1^{+\\infty}x^{-2}dx = \\lim_{b\\to\\infty}\\left[-\\dfrac{1}{x}\\right]_1^b = \\lim_{b\\to\\infty}\\left(1-\\dfrac{1}{b}\\right)=1$，收敛于 1。',
  },
  {
    chapterOrder: 6, knowledgeName: '旋转体体积',
    stem: '曲线 $y=x^2$、直线 $x=1$ 与 $x$ 轴围成的图形绕 $x$ 轴旋转一周所得旋转体的体积为：',
    options: ['$\\dfrac{\\pi}{5}$', '$\\dfrac{\\pi}{3}$', '$\\dfrac{1}{3}$', '$\\pi$'],
    answer: 0,
    explanation: '圆盘法：$V = \\pi\\int_0^1 (x^2)^2 dx = \\pi\\int_0^1 x^4 dx = \\pi\\cdot\\dfrac{1}{5} = \\dfrac{\\pi}{5}$。',
  },
  {
    chapterOrder: 6, knowledgeName: '平面图形面积',
    stem: '由曲线 $y=x^2$ 与直线 $y=x$ 所围成图形的面积为：',
    options: ['$\\dfrac{1}{2}$', '$\\dfrac{1}{6}$', '$\\dfrac{1}{3}$', '1'],
    answer: 1,
    explanation: '两曲线交点为 $x=0,1$，且在 $[0,1]$ 上 $x\\ge x^2$，故面积 $S=\\int_0^1 (x-x^2)dx = \\left[\\dfrac{x^2}{2}-\\dfrac{x^3}{3}\\right]_0^1 = \\dfrac{1}{6}$。',
  },
  {
    chapterOrder: 7, knowledgeName: '偏导数',
    stem: '设 $z=x^2 y + 3x$，则 $\\dfrac{\\partial z}{\\partial x}$ 等于：',
    options: ['$2xy+3$', '$x^2$', '$2xy$', '$x^2+3$'],
    answer: 0,
    explanation: '对 $x$ 求偏导时将 $y$ 视为常数：$\\dfrac{\\partial z}{\\partial x}=2xy+3$。',
  },
  {
    chapterOrder: 7, knowledgeName: '二重积分',
    stem: '设区域 $D$ 为矩形 $[0,1]\\times[0,1]$，则 $\\iint_D 1\\,d\\sigma$ 等于：',
    options: ['1', '2', '0', '$\\dfrac{1}{2}$'],
    answer: 0,
    explanation: '被积函数为 1 时，二重积分的值等于积分区域的面积；单位正方形面积为 1。',
  },
  {
    chapterOrder: 8, knowledgeName: '正项级数判敛',
    stem: '级数 $\\sum_{n=1}^{\\infty}\\dfrac{1}{n^2}$ 的敛散性为：',
    options: ['发散', '收敛', '条件收敛', '无法判定'],
    answer: 1,
    explanation: '这是 $p=2>1$ 的 $p$ 级数，由 $p$ 级数判敛法知其收敛；而 $\\sum\\dfrac{1}{n}$（$p=1$）发散。',
  },
  {
    chapterOrder: 8, knowledgeName: '泰勒展开',
    stem: '函数 $e^x$ 在 $x=0$ 处的泰勒展开式前两项为：',
    options: ['$1+x$', '$1-x$', '$x+\\dfrac{x^2}{2}$', '$1+2x$'],
    answer: 0,
    explanation: '$e^x = \\sum_{n=0}^{\\infty}\\dfrac{x^n}{n!} = 1 + x + \\dfrac{x^2}{2!} + \\cdots$，前两项为 $1+x$。',
  },
  {
    chapterOrder: 9, knowledgeName: '一阶微分方程',
    stem: '微分方程 $\\dfrac{dy}{dx}=2x$ 的通解为：',
    options: ['$y=x^2+C$', '$y=2x+C$', '$y=x+C$', '$y=e^{2x}+C$'],
    answer: 0,
    explanation: '分离变量并积分：$y=\\int 2x\\,dx = x^2 + C$。',
  },
  {
    chapterOrder: 9, knowledgeName: '二阶常系数线性微分方程',
    stem: '微分方程 $y\'\'-3y\'+2y=0$ 的通解为：',
    options: ['$y=C_1 e^x + C_2 e^{2x}$', '$y=C_1 e^{-x}+C_2 e^{-2x}$', '$y=(C_1+C_2 x)e^x$', '$y=C_1\\cos x+C_2\\sin x$'],
    answer: 0,
    explanation: '特征方程 $r^2-3r+2=0$ 的根为 $r_1=1,\\ r_2=2$，为两个不同实根，故通解为 $y=C_1 e^x + C_2 e^{2x}$。',
  },
]

/* ===================== 英语 CET-4 ===================== */
const cet4Seeds: DemoQuestionSeed[] = [
  {
    chapterOrder: 1, knowledgeName: '高频词汇与词根词缀',
    stem: 'The word "impossible" contains the prefix "im-", which is closest in meaning to:',
    options: ['again', 'not', 'before', 'between'],
    answer: 1,
    explanation: '前缀 im-（在 p/b/m 前）表示否定，相当于 not，如 impossible = not possible。',
  },
  {
    chapterOrder: 2, knowledgeName: '短对话与长对话',
    stem: '在听力短对话中，若男士说 "I have to finish the report tonight"，他最可能表达的是：',
    options: ['他今晚有空', '他今晚需要加班完成报告', '报告已完成', '他不想写报告'],
    answer: 1,
    explanation: 'have to 表示客观上必须做某事，说明他今晚得加班把报告写完。',
  },
  {
    chapterOrder: 3, knowledgeName: '仔细阅读',
    stem: '阅读理解题中，问 "What is the main idea of the passage?" 时，最佳做法是：',
    options: ['只看首段最后一句', '把握全文各段主题句并归纳中心', '只找与问题相同的关键词', '选择最长的选项'],
    answer: 1,
    explanation: '主旨题需综合各段主题句（常位于段首）归纳文章中心，而非仅凭个别句子。',
  },
  {
    chapterOrder: 4, knowledgeName: '议论文写作',
    stem: '英语四级议论文的经典结构通常是：',
    options: ['只有一个主体段', '引言—主体（分点论证）—结论', '全部列举例子', '先结论后引言'],
    answer: 1,
    explanation: '标准议论文采用三段式：引言提出观点、主体分点论证、结论总结升华。',
  },
]

/* ===================== 英语 CET-6 ===================== */
const cet6Seeds: DemoQuestionSeed[] = [
  {
    chapterOrder: 1, knowledgeName: '熟词僻义',
    stem: 'In "the novel addresses a range of social issues", the word "address" means:',
    options: ['写地址', '讨论 / 处理', '演讲', '称呼'],
    answer: 1,
    explanation: '此处 address 为熟词僻义，意为“讨论、处理（问题）”，而非“地址”。',
  },
  {
    chapterOrder: 2, knowledgeName: '新闻听力',
    stem: '六级新闻听力开头往往最重要，原因是：',
    options: ['新闻导语集中交代 5W1H 核心信息', '开头语速最慢', '结尾才出现答案', '开头没有信息量'],
    answer: 0,
    explanation: '新闻导语（lead）通常在开头集中交代 who/what/when/where/why/how，是解题关键。',
  },
  {
    chapterOrder: 3, knowledgeName: '长篇阅读匹配',
    stem: '长篇阅读信息匹配题的高效策略是：',
    options: ['逐字逐句精读全文', '先读题干划关键词，再回文定位同义替换', '只看文章标题', '凭印象选择'],
    answer: 1,
    explanation: '信息匹配应先读题干划出定位词（数字、专有名词等），再回文扫读定位并识别同义替换。',
  },
  {
    chapterOrder: 4, knowledgeName: '翻译技巧',
    stem: '汉译英中遇到无主句（如“要保护环境”），较恰当的处理是：',
    options: ['不翻译', '补充主语或使用被动语态 / 祈使句', '直接逐字对译', '改用疑问句'],
    answer: 1,
    explanation: '英语句子通常需要主语，无主句可补出主语（we / people）或改用被动语态、祈使句。',
  },
]

/* ===================== 英语 IELTS ===================== */
const ieltsSeeds: DemoQuestionSeed[] = [
  {
    chapterOrder: 1, knowledgeName: '学术场景词汇',
    stem: 'In an academic context, "hypothesis" most likely refers to:',
    options: ['a proven conclusion', 'a proposed explanation to be tested', 'a statistical error', 'a research method'],
    answer: 1,
    explanation: 'hypothesis 指“假设、假说”，是有待检验的命题，而非已证明的结论。',
  },
  {
    chapterOrder: 2, knowledgeName: '同义替换识别',
    stem: '雅思听力中，题干的 "expensive" 在音频里最可能被替换为：',
    options: ['cheap', 'costly', 'free', 'cheaply'],
    answer: 1,
    explanation: '雅思听力大量使用同义替换，expensive 常替换为 costly / pricey / high-priced。',
  },
  {
    chapterOrder: 3, knowledgeName: '判断 / 选择 / 填空',
    stem: '雅思阅读 True / False / Not Given 中，"Not Given" 表示：',
    options: ['文中明确错误', '文中未提及相关信息，无法判断', '与原文一致', '选项本身错误'],
    answer: 1,
    explanation: 'Not Given 指原文未提供可判断的信息；False 是与原文明确矛盾，True 是与原文一致。',
  },
  {
    chapterOrder: 4, knowledgeName: 'Task 2 议论文',
    stem: '雅思写作 Task 2 的评分不包含以下哪一项？',
    options: ['Task Response', 'Coherence and Cohesion', 'Speaking Fluency', 'Grammatical Range and Accuracy'],
    answer: 2,
    explanation: 'Task 2 四项评分：Task Response、Coherence & Cohesion、Lexical Resource、Grammatical Range & Accuracy；口语流利度是口语评分项。',
  },
  {
    chapterOrder: 5, knowledgeName: 'Part 2 话题陈述',
    stem: '雅思口语 Part 2 要求考生：',
    options: ['只回答一句话', '围绕卡片话题连续陈述约 2 分钟', '与考官辩论', '朗读一篇文章'],
    answer: 1,
    explanation: 'Part 2 给考生一张话题卡和 1 分钟准备时间，要求围绕话题连续陈述约 1 到 2 分钟。',
  },
]

const SEED_POOL: Record<string, DemoQuestionSeed[]> = {
  finance: financeSeeds,
  advanced_math: mathSeeds,
  'english:cet4': cet4Seeds,
  'english:cet6': cet6Seeds,
  'english:ielts': ieltsSeeds,
}

function poolKey(subjectId: SubjectId, direction?: EnglishDirection): string {
  return direction ? `${subjectId}:${direction}` : subjectId
}

/** 解析种子对应的真实知识点（名称精确匹配） */
function resolveKnowledge(
  subjectId: SubjectId,
  direction: EnglishDirection | undefined,
  seed: DemoQuestionSeed,
): KnowledgeNode | undefined {
  const chapter = getChapters(subjectId, direction).find((c) => c.order === seed.chapterOrder)
  return chapter?.knowledge.find((k) => k.name === seed.knowledgeName)
}

/** 将种子转换为 DiagnosticQuestion（作答前状态：answer 为空、correct 为 false） */
function toQuestion(
  subjectId: SubjectId,
  direction: EnglishDirection | undefined,
  seed: DemoQuestionSeed,
): DiagnosticQuestion {
  const k = resolveKnowledge(subjectId, direction, seed)
  return {
    id: genId('dq'),
    type: 'choice',
    stem: seed.stem,
    knowledgeId: k?.id ?? `unknown-${seed.chapterOrder}-${seed.knowledgeName}`,
    knowledgeName: k?.name ?? seed.knowledgeName,
    options: seed.options,
    answer: '',
    correct: false,
    referenceAnswer: String(seed.answer),
    explanation: seed.explanation,
  }
}

/** Fisher–Yates 洗牌 */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * 从本地示范题库中为已学章节生成 5 道摸底题。
 * 若已学章节题目不足 5 道，允许循环补足，保证始终产出 5 题。
 */
export function generateDemoQuiz(
  subjectId: SubjectId,
  direction: EnglishDirection | undefined,
  learnedChapterOrders: number[],
  count = 5,
): DiagnosticQuestion[] {
  const seeds = SEED_POOL[poolKey(subjectId, direction)] ?? []
  const learned = new Set(learnedChapterOrders)
  const filtered = seeds.filter((s) => learned.has(s.chapterOrder))

  // 已学范围内的题目：先打乱，不足时循环补足
  if (filtered.length === 0) {
    // 极端兜底：若已学章节尚无题目，取该学科前 count 题（仍在大纲范围内）
    return shuffle(seeds)
      .slice(0, count)
      .map((s) => toQuestion(subjectId, direction, s))
  }

  const shuffled = shuffle(filtered)
  const picked: DemoQuestionSeed[] = []
  let i = 0
  while (picked.length < count) {
    picked.push(shuffled[i % shuffled.length])
    i++
  }
  return picked.map((s) => toQuestion(subjectId, direction, s))
}
