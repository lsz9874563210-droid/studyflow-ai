# V1.1 阶段任务单：可信掌握度、全场景防丢题、四态首页与专注答题

> **版本定位**：V3 赛前升级最终冻结方案 —— 第 1 个迭代版本（对应排期：2026-12-14 ~ 12-15）
> **基线提交**：`b4ad4b8`（V1.0 稳定版）
> **合规红线**：全部业务代码修改、类型更新、自检构建与文档交接必须在 TRAE CN 中完成；严禁硬编码 API Key、严禁引入外部知识库或 `pdfjs-dist`、所有文本严禁出现直角引号。

---

## 0. TRAE 省积分建议与开工前备份（请先看）

- **省积分建议（3500 积分预算）**：本轮涉及核心算法模块、状态持久化改造与多页 UI 升级，强烈建议**新开一个干净的 TRAE 会话**，选用**主力强编程档模型**一次性拉齐架构与全部模块，避免弱模型反复返工；如果后期只微调个别样式细节，再切换轻量档。
- **开工第 1 步（强制基线备份）**：动手改任何代码前，先为当前基线提交打标签保留稳定回退点：
  - `git tag -a v1.0-stable b4ad4b8 -m "V1.0 stable baseline before V1.1"`
  - 若远端允许推送标签，可执行 `git push origin v1.0-stable`。
- **严格范围边界（严禁越界提前做 V1.2 / V1.2.1）**：
  - 本轮**不做**以下功能（留待 V1.2 / V1.2.1）：轻量知识掌握地图、知识点级精确勾选与“老师今天讲到这里”、跨题学习特征摘要、AI 三层分层引导抽屉、6 大错因分类再练、间隔复习任务流与考试倒计时/15 分钟模式、课堂讲义直出 3 题、AI 争议题纠错按钮 UI、7 天示例学习档案重塑、`docs/supabase_schema.sql` 修改、全局深色模式。
  - 但本轮需要在 `AttemptRecord` 数据结构中**预留** `disputed?: boolean` 与 `errorType?: string` 可选字段，以便 V1.2 / V1.2.1 零破坏平滑演进。

---

## 模块 A：五态无约分证据驱动掌握度模型（P0）

核心痛点：目前答对 1 道题就被显示“整体掌握度 4/100 + 薄弱知识点 1 个”，且 5 道摸底题在 `src/lib/diagnostic.ts` 中直接按整体正确率给其余未抽中知识点估算 50~80 分。本模块将彻底重构为透明、可解释、防约分漏洞的证据驱动计算模型。

### A1. 新增数据结构（`src/types/study.ts`）

在 `src/types/study.ts` 中新增以下类型（保留原有字段兼容旧账号与旧快照）：

- `MasteryLevel = 'unassessed' | 'evaluating' | 'weak' | 'basic' | 'mastered'`
- `ReviewUrgency = 'normal' | 'upcoming' | 'recommended' | 'urgent'`
- `AttemptSource = 'diagnostic' | 'quiz' | 'mistake' | 'review'`
- `AttemptRecord`：
  - `attemptId: string`（全局唯一，作为幂等去重主键）
  - `subjectId: SubjectId`
  - `direction?: EnglishDirection`
  - `knowledgeId: string`
  - `difficulty: QuizDifficulty`（`'basic' | 'intermediate' | 'challenge'`）
  - `correct: boolean`
  - `usedHint: boolean`
  - `source: AttemptSource`
  - `disputed?: boolean`（预留给 V1.2.1 争议题撤分，计算时自动排除 `disputed === true`）
  - `errorType?: string`（预留给 V1.2 错因分类）
  - `createdAt: string`（ISO 时间戳）
- `KnowledgeNode` 增量可选字段（保留原有 `isLearned / masteryScore / isWeak / lastPracticedAt / nextReviewAt`）：
  - `masteryLevel?: MasteryLevel`
  - `evidenceCount?: number`
  - `masteryBasis?: string`（面向学生的自然语言判断依据）
  - `isStableMastered?: boolean`（跨天再次独立答对后的“稳定掌握”标记）
  - `reviewUrgency?: ReviewUrgency`
  - `daysSincePractice?: number`
- `AccountStudyData` 新增字段（`createEmptyAccountStudyData()` 同步补默认空数组）：
  - `attempts?: AttemptRecord[]`
  - `quizHistory?: QuizHistoryRecord[]`（见模块 B）

### A2. 新增纯函数计算引擎（`src/lib/mastery.ts`）

创建 `src/lib/mastery.ts`，实现无副作用纯函数，作为全站掌握度计算的唯一真相来源：

1. **单题表现质量分 $q_i$（严禁把难度系数放进分母，彻底避免约分回 100 分）**：
   - 独立答对（`correct && !usedHint`）：`basic = 78`，`intermediate = 90`，`challenge = 98`；
   - 查看提示后答对（`correct && usedHint`）：`basic = 66`，`intermediate = 76.5`，`challenge = 83`；
   - 答错（`!correct`）：`basic = 15`，`intermediate = 20`，`challenge = 30`。
2. **近因指数加权历史掌握度**：
   - 取出该知识点 `disputed !== true` 的记录，按 `createdAt` 倒序取最新最多 8 条（$i = 0$ 为最新，衰减权重 $w_i = 0.78^i$）；
   - `score = Math.round(sum(w_i * q_i) / sum(w_i))`（范围 0~100）。
3. **硬性五态等级与证据门槛**：
   - `unassessed`（待测评，灰）：有效作答次数 `evidenceCount === 0`。UI 不展示百分制数字，仅展示“待测评”。
   - `evaluating`（正在评估，蓝）：`1 <= evidenceCount <= 2`，且未触发下方连错规则。UI 不展示最终结论分，展示“正在评估 · 已测 X/3 次”；若这 1~2 次均答错，可附加温和文案“初测遇阻，建议再练 1 题确认”。
   - `weak`（需要加强，橙红）：满足以下任一条件即判为 `weak`：
     - `evidenceCount >= 3` 且 `score < 60`；
     - 或 `evidenceCount >= 2` 且最近连续 2 次有效作答均错误（答对 1 题绝不被判为薄弱）。
   - `basic`（基本掌握，蓝紫）：`evidenceCount >= 3` 且非 `weak` 且未达到 `mastered` 门槛（包括 `60 <= score <= 79`，或者虽然 `score >= 80` 但全部是基础题或全部依赖提示答对）。
   - `mastered`（熟练掌握，绿）：`evidenceCount >= 3` 且 `score >= 80` 且有效作答中至少存在 1 次 `difficulty === 'intermediate' || difficulty === 'challenge'` 的独立答对（`correct && !usedHint`）。
   - **稳定掌握徽章（`isStableMastered`）**：当等级为 `mastered`，且该知识点存在至少两条间隔 >= 24 小时（或不同自然日）的独立答对记录时，置 `isStableMastered = true`。
4. **彻底分离“历史掌握度”与“复习紧迫度”**：
   - 时间流逝**严禁**自动扣减 `masteryScore` 或降低 `masteryLevel`；
   - 另写独立函数 `computeReviewUrgency(lastPracticedAt, nextReviewAt, hasRecentMistake, now)`：
     - 无作答记录返回 `'normal'`；
     - 距上次练习 >= 7 天或已超过 `nextReviewAt` 返回 `'urgent'`（UI 单独用橙色提示条显示，如“已有 8 天未复习，建议进行 3 分钟快测”）；
     - 距上次练习 4~6 天（或最近有错且 >= 3 天）返回 `'recommended'`；
     - 距上次练习 2~3 天返回 `'upcoming'`；
     - 其余返回 `'normal'`。
5. **可解释的判断依据（`masteryBasis`）**：
   - 按状态自动生成一句学生能看懂的依据，例如：“尚无有效作答”、“已积累 1/3 次有效作答，再测 2 题形成判断”、“基于近 4 次作答，含 1 次进阶题独立答对”、“近 3 次均为基础题，完成 1 次进阶题独立答对即可升至熟练掌握”、“最近连续 2 次作答遇阻，建议优先巩固”。
6. **统一派生重算函数 `recomputeKnowledgeNodes(...)`**：
   - 输入某学科（及英语子方向）的现有 `KnowledgeNode[]` 与对应 `AttemptRecord[]`，按 `attemptId` 去重后，统一派生每个节点的 `masteryLevel / evidenceCount / masteryScore / isWeak / masteryBasis / isStableMastered / reviewUrgency / lastPracticedAt`；
   - **兼容旧快照迁移**：对于旧个人账号中 `attempts` 为空但已有历史 `masteryScore > 0` 的已学节点，保留其展示不崩溃；一旦某知识点产生新的 `AttemptRecord`，则完全由 `attempts` 派生真相；
   - 同步升级 `src/data/demo.ts` 游客示例数据，为游客示范账号补充合理的示例 `attempts` 数组，使其在五态体系下自然呈现“熟练掌握 / 基本掌握 / 需要加强 / 正在评估 / 待测评”与 1~2 个到期复习提示。

### A3. 修正摸底证据粒度与全站均分口径

- **修改 `src/lib/diagnostic.ts`**：
  - 彻底删除 `buildMasteryFromDiagnostic` 中第 114~117 行“已学但未被抽中：按整体正确率估算 50~80 分”的逻辑；
  - 5 道摸底题提交后，**仅**为被抽中考察的题目对应的知识点生成 `AttemptRecord`（唯一 `attemptId`，如 `diag_${diagnosticId}_${q.id}`，`source: 'diagnostic'`，`difficulty: 'intermediate'`，`usedHint: false`），再调用 `recomputeKnowledgeNodes` 生成该学科节点；
  - 已学但未被这 5 题抽中的知识点保持 `isLearned: true`、`masteryLevel: 'unassessed'`、`evidenceCount: 0`、`masteryScore: 0`、`isWeak: false`。
  - 相应调整 `buildDiagnosticReport` 的摘要文案，准确告知本次抽测了几个知识点、其余已学知识点处于“已学待测”。
- **修正全站整体掌握度口径（`src/pages/Overview.tsx`、`src/pages/SubjectDiagnostic.tsx`、`src/pages/DailyPlan.tsx`）**：
  - 整体掌握度均分**仅统计**已具备充分评估结论的知识点（`masteryLevel` 为 `weak / basic / mastered`）；
  - 当已学知识点全部处于 `unassessed` 或 `evaluating` 时，不展示“4/100”之类误导数字，改为清晰展示“评估中（已测 X 个知识点）”；
  - 薄弱点列表与数量严格取 `masteryLevel === 'weak'`（同步保持 `isWeak === (masteryLevel === 'weak')`），彻底杜绝“做对一题变成薄弱点”的 Bug。

---

## 模块 B：全场景自动保存、后台生成防丢题与幂等计分（P0）

核心痛点：目前 `QuizMe.tsx` 与 `SubjectDiagnostic.tsx` 的题组、作答与生成态全在局部 `useState` 中，切换页面立即丢题、白耗额度，且重启软件无中断恢复。

### B1. 持久化草稿与进行中任务（`src/lib/storage.ts` + `src/lib/mediaDb.ts`）

在 `src/lib/storage.ts` 中新增按账号与学科（`accountId` + `progressKey(subjectId, direction)`）严格隔离的本地草稿读写方法：

1. **练习草稿 `ActiveQuizDraft`**：
   - 保存出题配置（模式、章节、难度、题型、题数）、生成后的 `questions`、当前题号 `currentIndex`、每题的作答状态（选择题选项与是否已提交、主观题文字答案、手写画板原图的 IndexedDB `mediaKey`、AI 批改反馈、是否查看过提示）、以及每题关联的唯一 `attemptId`（已计分标记）；
   - **图片红线**：手写画板导出的 PNG 图像必须复用 `src/lib/mediaDb.ts` 的 `saveMediaImage / getMediaImage / deleteMediaImage` 存入 IndexedDB，草稿里只保存轻量的 `mediaKey`，严禁把大图 Base64 写入 LocalStorage。
2. **摸底草稿 `ActiveDiagnosticDraft`**：
   - 保存当前步骤（1~4 步）、问卷填写值、已选进度章节、已生成的 5 道摸底题、当前作答选项与提交态。
3. **进行中 AI 生成任务 `PendingAIJob`**：
   - 结构：`{ jobId, kind: 'quiz' | 'diagnostic', accountId, subjectKey, paramsSummary, startedAt, status: 'running' | 'interrupted' | 'failed', errorMessage?: string }`；
   - 仅存于本机 LocalStorage（不上传云端快照）。
4. **历史练习记录 `QuizHistoryRecord`（归属 `AccountStudyData.quizHistory`）**：
   - 每组练习全部作答完成后（或用户主动点“结束并归档本次练习”），保存至 `quizHistory`（每个账号最多保留最近 10 组，超限淘汰最旧）；
   - 包含 `id / subjectId / direction / title / difficulty / mode / questions / userAnswers / correctCount / totalCount / completedAt`；
   - 支持在 `QuizMe.tsx` 随时切换回看原题、自己的答案与完整解析，**0 AI 额度消耗**。

### B2. 将生成请求与幂等计分提升至 `AppContext`（`src/store/appContext.ts` + `src/store/AppContext.tsx`）

1. **后台生成切页不中断**：
   - 在 `AppContext` 中托管“生成练习题组”与“生成摸底题组”的异步请求流程；
   - 发起请求时立刻写入 `PendingAIJob(status: 'running')`；即使用户在生成中途切到首页、课表或设置页，Promise 仍在 `AppProvider` 中继续运行；
   - 返回结果必须先通过**有效结构校验**（题目数组非空、题干与解析非空、选择题 `options.length >= 2` 且 `answerIndex` 在合法下标范围内），校验通过后才写入对应 `accountId + subjectKey` 的草稿并清除 `PendingAIJob`；若返回不可解析或校验失败，记录 `status: 'failed'` 并给出清晰重试提示；
   - **意外关闭重启恢复**：`AppProvider` 初始化时扫描本机 `PendingAIJob`，凡残留 `status === 'running'` 的条目一律自动转为 `status: 'interrupted'`，在对应页面展示温和提示卡：“上次生成题目因退出程序未完成，可一键重新发起”，绝不卡死在 Loading 动画。
2. **严格幂等防重复计分**：
   - 在 `AppContext` 中提供 `recordAttempt(attempt: AttemptRecord): { added: boolean; node: KnowledgeNode | null }`（若保留 `applyQuizOutcome` 兼容签名，也必须内部转发到带唯一 `attemptId` 的幂等逻辑）；
   - 若当前账号 `attempts` 中已存在同 `attemptId`，直接返回 `{ added: false }`，绝不重复写入或重复算分；
   - 题组重开、页面刷新、切换账号再切回、跨端云同步恢复，均保证同一道已批改题目只计分一次。
3. **放弃重出二次确认**：
   - 在 `QuizMe.tsx` 和 `SubjectDiagnostic.tsx` 中，当存在未完成题目时，点击“放弃当前练习 / 重新出题 / 重新摸底”必须弹出二次确认弹窗，明确提示未完成题数及新生成可能消耗 AI 额度，确认后才清空草稿并清理关联的草稿手写图（若该题未收进错题本）。
4. **云端快照同步补齐（`src/lib/snapshot.ts` + `src/store/AppContext.tsx`）**：
   - 在 `buildSanitizedSnapshot` 和 `validateSnapshot` 中补齐 `attempts` 与 `quizHistory` 的序列化与校验（旧快照缺失时自动补 `[]`）；
   - 应用云端或导入的快照时，对 `attempts` 按 `attemptId` 幂等去重后统一执行 `recomputeKnowledgeNodes` 派生出一致的 `knowledgeByKey`；
   - 保持 `FORBIDDEN_FIELDS` 密钥剥离与 `mergeAiPreferencesKeepKeys` 不变，100% 守住 API Key 不上云红线。

---

## 模块 C：四态真实首页、排版对比度、去技术黑话与 UI 细节（P0 + P1）

### C1. 首页重构：四态动态任务卡（`src/pages/Overview.tsx`）

1. **移除干扰元素与重复问候**：
   - 彻底删除首页遗留的“公式渲染预览 / KaTeX 渲染预览”卡片；
   - 修复用户名连续出现两次的问题，顶部改为自然时段问候（如“晚上好，今天也推进一点吧”，昵称最多自然出现一次）。
2. **第一屏聚焦单一动态主任务卡（100% 读取真实数据，严禁捏造 3 条假计划）**：
   按以下优先级自动判定当前账号所处状态并渲染对应卡片与主行动按钮：
   - **状态 1（最高优先）：存在未完成练习或未完成摸底**
     - 展示未完成的学科、模式、当前进度（如“高等数学 · 已完成 1 / 4 题”），主按钮：“继续上次练习 →” / “继续未完测评 →”（点击直达对应页面并恢复上次题号）。
   - **状态 2：已有学习计划且今日有待办（或存在 `reviewUrgency === 'urgent' | 'recommended'` 的到期复习点）**
     - 展示今日学习进度（如“已完成 20 / 60 分钟”）、今日真实待办条目（附学科辅色圆点）、到期复习提醒条（若有），主按钮：“开始今日学习 →”。
   - **状态 3：今日学习计划已全部完成**
     - 展示今日完成的任务数、学习成果小结与明日预告（若有），主按钮：“自由巩固练习 →”。
   - **状态 4：首次使用空白状态**（如新建个人账号尚无进度、无计划、无练习）
     - 展示简洁三步说明与三大学科快速选择入口，主按钮：“开始第一次水平测评 →”（附一行轻提示：右上角可随时切到游客示范账号快速预览）。

### C2. 字号、对比度与三学科克制辅色（`src/index.css` + 全局页面）

1. **排版字号阶梯与高对比灰字**：
   - 在 `src/index.css` 中将 `--color-text-muted` 从 `#64748b` 调深至 `#475569`，`--color-text-subtle` 从 `#94a3b8` 调深至 `#64748b`；
   - 新增语义变量：`--color-math: #4f46e5`（蓝紫）、`--color-finance: #0d9488`（青绿）、`--color-english: #d97706`（暖橙）、`--color-paper: #faf8f3`（专注模式护眼暖米白纸底）；
   - 调整主要页面字号：页面标题 `24~28px`、模块标题 `18~20px`、正文 `15~16px`、辅助说明 `13~14px`、数学题目与公式区 `18~20px`（适当加大行间距 `leading-relaxed`），显著改善笔记本窗口阅读舒适度。
2. **克制运用三学科辅色**：
   - 保留现有靛蓝品牌主色 `#4f46e5` 为全站基调，仅在首页任务圆点、学科标签胶囊、进度条及错题学科角标上使用三学科辅色做轻量辨识，避免花哨失衡。

### C3. 全站去开发者黑话 + 设置页常用/高级分层

1. **日常学习页面改为学生直觉语言**：
   - 全站排查首页、学科与摸底、每日课表、错题与课堂总结、出题考考我及导航栏文案：
     - “掌握度画像” → “我的学习情况”
     - “定向摸底” → “测测我的水平”
     - “针对薄弱点智能出题” → “专练我的薄弱点”
     - “Qwen-VL 实时识图” → “AI 图片识别”
     - “配置模型” → “AI 服务设置”
     - 不在日常学习页面向学生裸露 `IndexedDB`、`Supabase`、`Qwen-VL`、`LaTeX`、`API Key` 等技术名词（保留数学公式正常渲染，面向学生的说明改写为“数学公式”或“本地存储”）。
2. **设置页分层（`src/pages/Settings.tsx`）**：
   - **常用设置（默认展开）**：账号资料（昵称、本/研年级）、云端账号同步（直接邮箱 + 密码登录/注册同步与同步状态）、体验通行码（可选解锁无限额度）、多端使用说明；
   - **高级设置（默认折叠，点击展开，附说明“普通学习无需修改”）**：自带 AI 模型服务配置（DeepSeek / 视觉识别 Key 与接口地址）、自定义云端服务配置（可选覆盖默认服务连接）、离线备份导入/导出（`.studyflow.json`）与本地存储维护。

### C4. 3 项体验细节打磨

1. **切页自动回到顶部（`src/components/layout/AppLayout.tsx`）**：
   - 注意当前滚动容器是 `<main className="flex-1 overflow-y-auto ...">`，不是 `window`；
   - 为 `<main>` 绑定 `ref`，在 `useLocation().pathname` 切换时自动执行 `mainRef.current?.scrollTo({ top: 0, behavior: 'auto' })`；恢复未完成练习时自动定位回上次停留的题目区域。
2. **全站选中态视觉强化**：
   - 为学科选择卡片、章节/已学进度项、出题配置选项与选择题选项补齐明确勾选图标（`Check` / `CheckCircle2`）、更清晰的选中浅色底色与 `2px` 高亮边框。
3. **错题与手写图片点击放大缩放（`src/pages/Mistakes.tsx`）**：
   - 点击错题本中的任意原图、手写图或内置示例图时，弹出全屏图片预览灯箱；
   - 支持放大（`+`）、缩小（`-`）、重置 `100%` 按钮以及鼠标滚轮缩放，支持 `Esc` 或点击遮罩关闭，方便看清手写草稿细节。

---

## 模块 D：做题页“专注答题模式”（P1，`src/pages/QuizMe.tsx` + `src/components/layout/AppLayout.tsx`）

1. **出题后自动折叠配置区**：
   - 题目生成完成进入答题状态时，上方功能介绍与出题配置表单自动折叠为一行紧凑信息条（展示学科、范围、难度与“调整配置 / 重新出题”按钮），释放垂直视野。
2. **一键进入专注答题模式**：
   - 在 `AppContext`（或布局上下文）增加 `quizFocusMode: boolean` 及 `setQuizFocusMode`；路由离开 `/quiz` 时在 `useEffect` 中自动复位为 `false`，绝不导致其他页面丢失导航；
   - 在 `QuizMe.tsx` 答题区顶部提供醒目按钮“进入专注答题”；
   - 开启专注模式后：
     - `AppLayout.tsx` 隐藏 `Sidebar`、`TopBar` 与移动端 `BottomNav`；
     - 专注顶栏精简展示：答题进度条 + “第 X / Y 题”、护眼纸底切换按钮（纯白 `#FFFFFF` ↔ 暖米白纸感底 `#FAF8F3`）、“退出专注”按钮（支持按 `Esc` 退出）；
     - 中间大字号单题聚焦展示（题干与数学公式 `18~20px`，选择题选项与手写画板区域宽松防误触）；
     - 底部固定操作栏：“上一题”、“提交 / 查看解析”、“下一题”；
   - **严格约束**：只提供纯白与暖米白护眼纸底两种浅色方案，不做全局深色模式。

---

## 验收与自检标准（TRAE 完成后必须逐项验证并写入 `TRAE_REPORT.md`）

1. **构建与静态检查（零容忍）**：
   - 使用 `tsc -b`（无全局 `node` 时继续复用 Electron 自带 Node 运行时 `ELECTRON_RUN_AS_NODE=1`）→ **0 error**；
   - `oxlint` → **0 error & 0 warning**；
   - `vite build` → 构建通过且无 >500 kB chunk 告警。
2. **核心算法与边界实测（建议用轻量 Node 校验脚本跑完后删除临时脚本，把实测结果写入报告）**：
   - 基础题独立全对 3 题：分数 = `78`，等级 = `basic`（非 `100`、非 `mastered`）；
   - 仅做对 1 题：等级 = `evaluating`，`isWeak = false`，首页薄弱点数量 = `0`，整体掌握度不显示误导低分；
   - 进阶题独立答对 3 题：分数 = `90`，等级 = `mastered`；
   - 5 道摸底题提交后：仅被抽中的知识点有 `evidenceCount >= 1`，其余已学未抽中知识点均为 `unassessed`；
   - 距上次练习 10 天：历史 `masteryScore` 保持原值不衰减，`reviewUrgency === 'urgent'`；
   - 同一 `attemptId` 重复调用 `recordAttempt`：仅写入 1 条记录，不重复计分。
3. **8 个持久化与防呆场景核对**：
   - 切换页面保持原题与已作答内容；
   - 刷新 / 重启应用恢复上次练习草稿与摸底进度；
   - 生成中模拟残留 `running` 任务重启后转为 `interrupted` 并展示明确重试提示；
   - 切换学科草稿互相独立不串题；
   - 切换账号草稿与历史记录严格隔离；
   - AI 生成过程中切到首页，完成后切回仍能拿到完整题组且不重复耗额；
   - 已批改题目重新打开不重复计分；
   - 点击放弃 / 重新出题弹出二次确认并提示额度影响；
   - 历史练习记录支持离线免费回看。
4. **界面与合规核对**：
   - 首页四态切换正常、无公式预览卡、用户名不重复、无开发者黑话；
   - 设置页清晰分为常用设置与默认折叠的高级设置；
   - 切页自动滚回顶部、选中态带勾选图标、错题原图支持点击灯箱缩放；
   - 专注答题模式正常切换（含暖米白护眼纸底）且离开 `/quiz` 自动复位；
   - 全仓库源码与文档无直角引号、无硬编码 Key、未引入 `pdfjs-dist`、未越界实现 V1.2/V1.2.1 功能；
   - **本阶段暂不重打 122MB Windows 安装包**（节省时间，待 V1.2.1 统一封包）。
5. **交接动作**：
   - 如实更新 `docs/collab/TRAE_REPORT.md`（附自检日志、核心公式实测数据、变更文件清单与截图/验证说明）以及 `PROJECT_NOTES.md`；
   - 提交清晰 commit（如 `feat(v1.1): 5-state mastery, draft persistence, 4-state overview and focus mode`）并 `git push origin main`。
