# V1.2 阶段任务单：个性化私人家教（知识掌握地图、精确进度、AI 分层引导、错因再练、灵活课表与讲义出题）

> **版本定位**：V3 赛前升级最终冻结方案 —— 第 2 个迭代版本（对应排期：2026-12-16 ~ 12-18）
> **基线提交**：`e79e04f`（V1.1 已验收通过，见 `docs/collab/REVIEW_NOTES.md`）
> **核心价值主线**：让学生每一次做题暴露出的问题，都能真正改变下一次学习的内容。
> **合规红线**：全部业务代码修改、类型更新、自检构建与文档交接必须在 TRAE CN 中完成；严禁硬编码 API Key、严禁引入 `pdfjs-dist`、严禁做全局深色模式、所有文本严禁出现直角引号。

---

## 0. TRAE 省积分建议与 V1.1 前置微修复项（先做）

### 0.1 省积分建议（3500 积分预算）
- 本轮是核心差异化功能重头戏，建议**新开一个干净的 TRAE 会话**，使用**主力强编程档模型**先拉通类型/工具库（`learnerProfile.ts`、错因枚举、知识点级进度）与核心交互组件（知识地图、AI 引导抽屉、错因再练、灵活课表），最后如有样式微调再切轻量档。
- **本阶段仍不重打 122MB Windows `.exe` 安装包**（待 V1.2.1 回归测试后统一封包，节省时间）。
- **严禁越界提前做 V1.2.1 功能**：本轮**不做** AI 答案争议纠错按钮 UI、不修改 `docs/supabase_schema.sql`、不重塑独立的“7 天模拟示例档案”（留待 V1.2.1 集中打磨）。

### 0.2 V1.1 审查发现的 5 处轻量前置微修复（约 30 行代码）
1. **`src/lib/mastery.ts`（L266~272）**：修复复习后 `nextReviewAt` 不刷新的隐藏 Bug —— 当知识点已有作答证据时，依据最新 `lastActivityAt + reviewIntervalDays(evaluation.level) * DAY_MS` 刷新 `nextReviewAt`（若已有外部计划日期晚于该时间可取更晚者，绝不继续沿用过期的旧 `nextReviewAt` 导致刚复习完还亮 `urgent`）。
2. **`src/store/AppContext.tsx`（L530）+ `src/data/demo.ts`**：
   - `recordAttempt` 更新 `setStudyStore` 时，对 `currentNodes` 同样确保 `attempt.knowledgeId` 标记 `isLearned: true`；
   - 在 `src/data/demo.ts` 导出 `getDemoAttempts(subjectId, direction)`，游客账号首次在该学科调用 `recordAttempt` 若尚无该学科基础演示证据，先合并演示 `attempts`，避免游客做 1 题把演示熟练点刷回 `evaluating`。
3. **`src/lib/mastery.ts`（L139~144）**：清理 `evaluating` 中不可达的 `lastTwoWrong` 分支，改为对 `evidenceCount === 1 && !sortedDesc[0].correct` 返回温和提示“初测遇阻（已测 1/3 次），建议再练 1 题确认”。
4. **清理两处残留技术文案**：`src/pages/DailyPlan.tsx` L262（将“设置与模型配置 / Base URL、API Key”改为学生语言“AI 服务设置”）、`src/pages/QuizMe.tsx` L416（将“已填 Key”改为“已启用个人 AI 服务”）。
5. **`src/pages/Settings.tsx`（L550）**：在默认折叠的“高级设置”标题旁补一句轻提示“普通学习无需修改”。

---

## 模块 A：个人“轻量知识掌握地图”（核心视觉亮点，P1）

目标：把后台的五态掌握度算法与错因画像变成评委和学生一眼看懂的可视化主画面，不引入重型 3D / 图谱第三方库，保持极简 Notion / Apple 编辑风。

### A1. 新增可复用组件 `src/components/KnowledgeMap.tsx`
- **布局与视觉**：
  - 顶部栏：学科切换（支持切换金融学、高等数学、英语各方向）、五态色块图例（灰=待测评、蓝=正在评估、橙红=需要加强、蓝紫=基本掌握、绿=熟练掌握，另加“稳定掌握”星标与橙色到期复习小圆点），以及当前学科统计摘要（已学数 / 已评估数 / 需加强数 / 到期复习数）；
  - 主体树状/分层章节矩阵：以极简左侧树线或清晰卡片层级展示 **学科根节点 → 各章节分组（带章节序号、已学进度徽标与三学科克制辅色点缀）→ 知识点五态交互胶囊**；未学知识点以淡虚线柔和区分“未学”；
  - 点击任意知识点胶囊，打开右侧抽屉（移动端为底部弹出面板）展示**知识点学习详情**：
    1. 五态等级徽标 + 历史掌握度（未形成结论时不给误导百分制）+ **独立复习紧迫度提示条**（如“已有 9 天未复习，建议进行 3 分钟快测”）；
    2. 自然语言判断依据（`masteryBasis`）；
    3. 该知识点最近 5 条作答记录（时间、难度、独立/提示、对错、来源、错因标签）；
    4. 该知识点高频错因统计（基于已有 `attempts` 与 `mistakes` 聚合）；
    5. 建议下次复习时间（`nextReviewAt` 友好日期）；
    6. 主操作按钮：**“立即针对性练习 →”**（点击跳转 `/quiz`，通过路由 state 或查询参数自动选中该学科、对应章节与该知识点，一键准备出题）。
- **页面挂载**：
  - 嵌入 `src/pages/Overview.tsx`（紧跟首屏四态任务卡下方，作为首页核心可视化看板，支持收起/展开或默认展示当前主学科）；
  - 在 `src/pages/SubjectDiagnostic.tsx` 的第 4 步报告下方同步提供“在知识地图中查看全景”入口或内嵌视图。

---

## 模块 B：知识点级精确进度选择 + “老师今天讲到这里”（P0/P1）

核心痛点：目前点击某章节会把该章全部知识点标为已学，容易出现超出老师实际课堂进度的超纲题。

### B1. 扩展学习进度结构（`src/types/study.ts` + `src/lib/diagnostic.ts` + `src/lib/snapshot.ts`）
- 在 `LearningProgress` 中新增可选字段（完全兼容旧数据）：
  - `learnedKnowledgeIds?: string[]`（精确到知识点的已学列表）
  - `teacherStoppedKnowledgeId?: string`（用户点击“老师今天讲到这里”的锚点知识点 ID）
- 提供统一辅助函数 `resolveLearnedKnowledgeIds(subjectId, direction, progress)`：
  - 若 `progress?.learnedKnowledgeIds` 存在，直接以它为准；
  - 否则按旧 `progress?.currentChapterId` 展开该章及之前所有知识点 ID（确保旧账号与旧快照 100% 平滑兼容）。
- `src/lib/diagnostic.ts` 中 `buildLearnedBaseNodes` 与摸底范围筛选升级为按 `learnedKnowledgeIds` 精确标记每个节点的 `isLearned`，同步更新 `AppContext` 的 `saveProgress`（更新进度后立刻同步 `knowledgeByKey` 中各节点的 `isLearned`，且保留已有 `attempts` 派生的掌握度不丢失）。

### B2. 升级 `src/pages/SubjectDiagnostic.tsx` 第 2 步进度选择交互
- 每个章节卡片支持展开/折叠查看内部全部知识点勾选列表（带清晰勾选图标与选中底色）；
- 每章头部保留“全选本章 / 取消本章”快捷勾选，并显示 `已学 X / Y 个知识点`；
- 每个知识点行右侧提供轻量快捷按钮 **“老师今天讲到这里”**：
  - 点击后，按课程大纲顺序自动把截至该知识点（含）的全部知识点勾选为已学，之后全部取消勾选；
  - 高亮标注“课堂进度锚点”，顶部摘要实时显示“当前学至：第 X 章 · 某知识点（共 N 个已学知识点）”；
- 摸底测试抽题、动态排课与知识掌握地图全部严格遵守此精确已学范围，绝不超纲出题。

---

## 模块 C：跨题学习特征摘要 + AI 老师三层分层引导（核心护城河，P1）

核心目标：让学生真实感受到“这个 AI 记得我之前卡在哪里，而且不会一上来就直接剧透答案”。

### C1. 轻量化跨题学习特征摘要（新增 `src/lib/learnerProfile.ts`）
- 实现纯函数 `buildLearnerProfileSummary(args)`，无需额外部署向量库，直接从当前账号已有真实记录汇总出结构化对象 + 精炼中文提示词片段（约 120~180 字）：
  - 学生学段年级（如“本科大一”）
  - 当前学科与课堂锚点进度（如“高等数学 · 已学至函数极限”）
  - 近期薄弱知识点（最多列前 3 个 `masteryLevel === 'weak'`）
  - 高频错因统计（聚合该学科 `mistakes` 与 `attempts` 中的 `errorType`，列前 2 项及次数）
  - 近期表现特征（如“基础题正确率较高，进阶综合题偏弱”或“近期多题依赖提示完成”）
  - 最近偏好讲解方式（如“换种讲法 / 拆步引导 / 公式推导”，可由用户最近在抽屉中的交互自动记录）
- 把该摘要自动注入 `src/services/aiClient.ts` 的 AI 老师引导/追问、错因分析与针对性再练 Prompt 中。

### C2. AI 老师三层分层引导抽屉（新增 `src/components/AiTutorDrawer.tsx` + `src/services/aiClient.ts` 新增 `askAiTutor`）
- **交互入口（`src/pages/QuizMe.tsx`，常规模式与专注模式均可用）**：
  - **提交答案之前即可使用**（关键体验！）：在每道题作答区下方提供三模式入口按钮：
    - **提示我**（仅给 1~2 句关键切入提示，Prompt 硬性约束绝不泄露最终选项或最终结果）；
    - **引导我**（苏格拉底式逐问引导：每次只问 1 个关键小问题，等学生回复后再推进下一步）；
    - **讲给我听**（完整步骤、原理与易错点讲解；提交前点击给予一句温和确认提示“完整讲解会展示解题过程，本题将记为参考讲解后作答”）；
  - **联动掌握度独立系数**：只要学生在提交该题前使用了“提示我 / 引导我 / 讲给我听”任一模式，即把当前题草稿的 `usedHint` 置为 `true`（在提交判分调用 `recordAttempt` 时真实传入 `usedHint: true`，与 V1.1 提示系数 0.85 严密闭环！）。
  - **提交答案 / 查看解析之后**：在解析区下方展示快捷追问芯片 **“没看懂” / “换一种讲法” / “再练一道同款” / “自由追问”**，点击直接拉起抽屉围绕当前题目连续对话。
- **抽屉设计与成本/离线护航**：
  - 顶部展示一行紧凑特征胶囊：“AI 已结合你的学习档案（薄弱点 / 高频错因）”，可展开查看具体发给 AI 的学习特征摘要（透明可信，评委答辩极加分）；
  - 单题对话上下文最多保留最近 6 轮消息，避免长对话 token 暴涨；
  - 抽屉内清晰标注当前模式与通道；若走公共免费体验通道，发问前直观显示剩余次数；
  - 若公共额度用尽或纯离线，平滑走**本地分层引导兜底**（自动拆解当前题目的解析为“第一步关键提示 / 思路追问 / 完整解析”分段展示，绝不报错卡死，且本地兜底 0 额度消耗）。

---

## 模块 D：6 大错因分类与“针对这个错误再练一道”（P1）

### D1. 标准 6 大错因模型（`src/types/study.ts` + `src/lib/errorTypes.ts`）
新增 `ErrorType` 联合类型与配套配置表（含中文名、短描述、对应教学策略）：
- `concept_gap`：概念不清 → 重新讲解核心概念与反例辨析
- `formula_error`：公式记忆错误 → 回顾核心公式与适用条件辨析
- `strategy_missing`：解题思路缺失 → 分步骤拆解解题路径引导
- `calculation_error`：计算错误 → 短计算专项训练与符号核查
- `reading_error`：审题错误 → 提取题干关键条件与隐藏限制训练
- `prerequisite_gap`：知识前置不足 → 回归前置知识点夯实基础

在 `MistakeRecord` 中新增可选字段 `errorType?: ErrorType`、`errorTypeConfirmed?: boolean`（兼容旧错题），在 `AttemptRecord` 中把 `errorType?: ErrorType` 统一到同一类型。

### D2. 错因识别、人工确认修改与针对性再练
- **升级 `src/services/aiClient.ts`**：
  - 错题识别分析（`analyzeMistakeImage`）与手写逐行批改（`gradeHandwritingAnswer`）的返回结构中新增 `errorType: ErrorType`（AI Prompt 明确要求从上述 6 项枚举选一；本地演示兜底也返回贴合题目的合理 `errorType`）；
  - 新增 `generateTargetedFollowUpQuestion(params, config)`：接收“目标知识点 + 学生确认的 `errorType` + 对应教学策略 + 原错题干摘要 + 跨题学习特征摘要”，精准生成 **1 道专治该错因的新练习题**（无额度/离线走本地针对性模板题库）。
- **升级 `src/pages/Mistakes.tsx` 与 `src/pages/QuizMe.tsx`**：
  - 在错题分析结果页与错题本每张卡片上，展示醒目的错因胶囊；提供 **“修改/确认错因”** 交互（点击可直接切换 6 大错因并保存，`AppContext` 新增 `updateMistakeErrorType(mistakeId, errorType)`，同时更新对应 `AttemptRecord` 或聚合统计，避免 AI 误判）；
  - 在错题本每道题卡片及做题页答错题下方，增加核心按钮 **“针对这个错误再练一道 →”**：
    - 点击直接生成 1 道针对该知识点与该错因的新题，自动加载到 `/quiz`（或在原地轻弹窗/专项卡片即刻开练并归入当前学科），完成判分后同样调用 `recordAttempt` 幂等计分并联动更新掌握度。

---

## 模块 E：间隔复习任务流、灵活课表、讲义出 3 题与真实学习反馈（P1/P2）

### E1. 间隔复习任务流（优先零额度复用旧题）
- 在 `src/lib/mastery.ts` 中完善阶梯复习间隔规则（基于作答与历史稳固情况：首次学习/薄弱 1~2 天 → 巩固 4 天 → 8 天 → 15 天，答错自动回退短间隔，连续独立答对拉长间隔）；
- 在首页（`Overview.tsx`）和课表页（`DailyPlan.tsx`）的到期复习提示条中增加 **“立即 3 分钟复习 →”** 按钮：
  - 优先从当前账号的 `mistakes`（该知识点错题）和 `quizHistory`（该知识点历史题）中抽取 1~3 道已有题目直接进入 `/quiz` 快速复盘，**明确标注“复用历史题 · 不消耗 AI 额度”**；
  - 若该知识点尚无历史题可复用，则温和提示“暂未找到该知识点的历史题”，由用户确认是否用 AI 生成 1 组 3 分钟快测。

### E2. 大学生灵活课表升级（`src/types/study.ts` + `src/lib/planner.ts` + `src/pages/DailyPlan.tsx`）
- `StudyPlan` 增量扩展可选字段（兼容旧课表）：
  - `examDate?: string`（可选考试日期 `YYYY-MM-DD`，存在时顶部展示“距考试还有 X 天”倒计时徽章，并在选定考试日期时自动推算建议总天数）
  - `weeklyMinutes?: [number, number, number, number, number, number, number]`（周一~周日每日可用分钟数，默认沿用统一 `dailyMinutes`，用户可按星期自由调成如周一 30、周三 0、周末 120）
- 升级 `src/lib/planner.ts` 与 `DailyPlan.tsx`：
  - 当某星期可用时长为 `0` 分钟时，该天在课表中友好标记为“课满休整日”，把任务自动顺排到有空日期；
  - 顶部新增快捷模式开关 **“今天只有 15 分钟”**：开启后不破坏完整课表，仅从今日未完任务与到期复习中智能精选出 1 个 15 分钟微任务置顶展示，勾选完成后同步打钩原任务；
  - 当今天（或更早日期）存在未完成任务时，提供一键 **“未完成顺延到后续日期”** 按钮，把未打钩任务自动平滑重排到后续有空闲时长的日子，防止“一天断档导致整份课表作废”。

### E3. 课堂讲义直出 3 道巩固题（零 `pdfjs-dist` 轻量化方案）
- 在 `src/pages/Mistakes.tsx` 的“课堂总结与公式卡”区域，每份已生成的课堂总结卡片下方增加按钮 **“根据本节讲义出 3 道巩固题 →”**；
- 在 `src/services/aiClient.ts` 新增 `generateLectureQuiz(note, grade, config)`：直接读取该课堂总结的标题、核心大纲要点与公式卡片（绝不引入 PDF 解析库），生成 3 道紧扣本节课内容的练习题（无额度/离线自动基于大纲与公式生成 3 道本地巩固自测题），写入草稿并跳转到 `/quiz`（标题注明“来源：课堂讲义 · xxx”），练完同样正常计分与归档。

### E4. 真实正向学习反馈（`src/pages/Overview.tsx` + `src/pages/QuizMe.tsx`）
- 新增轻量统计函数（纯计算，100% 来源真实 `attempts / plans / quizHistory`，绝不虚构）：
  - 连续学习天数（按有 `attempt` 或打卡的去重自然日计算）
  - 本周累计学习分钟数（按已打卡课表任务分钟 + 已完成练习估算）
  - 已攻克薄弱点数（历史上曾错或曾为 `weak`，现已升至 `basic` 或 `mastered` 的知识点数）
- 在首页以克制、清爽的数据条展示以上 3 项正向反馈；
- 在 `QuizMe.tsx` 完成一整组练习归档时，展示简短暖心的本轮学习小结卡片（展示本题数、正确率、哪些知识点等级有了提升、下一次复习建议）。

---

## 验收与自检标准（TRAE 完成后必须逐项验证并写入 `TRAE_REPORT.md`）

1. **构建与静态检查（零容忍）**：
   - `tsc -b`（无全局 `node` 继续使用 `ELECTRON_RUN_AS_NODE=1` 复用 Electron 内置 Node）→ **0 error**；
   - `oxlint` → **0 error & 0 warning**；
   - `vite build` → 通过且无 >500 kB chunk 告警（如 `index` 接近 450 kB，请及时在 `vite.config.ts` 检查合理拆包或页面懒加载）。
2. **V1.1 前置微修复 + V1.2 核心逻辑实测（写清实测结果至报告）**：
   - 复习刷新校验：过期节点完成新练习后 `nextReviewAt` 已刷新为未来日期，`reviewUrgency` 恢复为 `'normal'`；
   - 知识点精确进度校验：第一章 6 个知识点点击第 3 个“老师今天讲到这里”，仅前 3 个 `isLearned === true`，摸底题不抽第 4~6 个；
   - 知识掌握地图校验：点击任意节点能看到五态、判断依据、历史记录、高频错因、下次复习时间与一键练习跳转；
   - AI 分层引导校验：提交前点击“提示我”不透露最终答案，且将本题标记 `usedHint = true` 并在提交计分时按 0.85 提示系数生效；提交后追问抽屉能看到跨题学习特征摘要且最多保留 6 轮上下文；离线/演示兜底正常工作；
   - 6 错因再练校验：错题可修改保存 6 大错因，点击“针对这个错误再练一道”可产出 1 道同知识点专项题并联动计分；
   - 间隔复习、灵活课表与讲义出 3 题校验：复用历史题复习显示 0 AI 额度消耗；按星期设 0 分钟显示休整日；考试日期倒计时、15 分钟模式、顺延未完任务均正常；课堂总结一键生成 3 题可正常跳入 `/quiz` 作答。
3. **安全与红线复核**：
   - 全仓库源码与文档 **0 直角引号**；**0 硬编码 API Key**；**未引入 `pdfjs-dist`**；**未做全局深色模式**；
   - 云端快照（`src/lib/snapshot.ts`）兼容 `learnedKnowledgeIds / teacherStoppedKnowledgeId / errorType / examDate / weeklyMinutes`，且 API Key 脱敏红线保持不变；
   - 未越界提前做 V1.2.1 功能（AI 答案争议纠错 UI、`docs/supabase_schema.sql`、独立 7 天示例档案重塑）；暂不重打 Windows `.exe`。
4. **交接动作**：
   - 更新 `docs/collab/TRAE_REPORT.md` 与 `PROJECT_NOTES.md`，提交清晰 commit（如 `feat(v1.2): knowledge map, node progress, ai tutor, error types, flexible plan and lecture quiz`）并 `git push origin main`。
