# PROJECT_NOTES.md — 极简 AI 学习助手（StudyFlow AI / 智学伴）

> 2026 TRAE AI 全国大学生创造力大赛（学习科研赛道）参赛作品。
> 所有架构、代码、调试与打包均在 TRAE CN 中从 0 到 1 完成。
> 本文件随每个阶段自动维护。

---

## 一、开发与调试过程记录

### 2026-12-13 · 第 1 阶段：项目初始化 + 极简 UI 骨架 + 双模型配置

**阶段目标**
- 初始化 React 18+ + TypeScript + Vite + Tailwind CSS + Lucide React + KaTeX 项目。
- 建立清晰目录结构与统一类型文件 `src/types/study.ts`（对齐 AGENTS.md 第 4 节核心数据契约）。
- 搭建浅色高对比极简风格应用骨架，含桌面左侧导航、平板适配、手机底部导航，5 个核心入口 + 设置。
- 顶部支持“游客体验模式”与“我的学习账号”切换，含本科大一~大四 / 研一~研三身份显示。
- 完成统一调用层 `src/services/aiClient.ts` 与设置页：打通 DeepSeek 连通性测试；完成 Qwen-VL 配置表单与视觉请求封装，未填 Key 时自动启用视觉演示模式（Mock Demo）。
- 写入本合规文档。

**完成内容**
1. 用 `create-vite`（react-ts 模板）在当前目录脚手架化项目，清理默认示例文件与资源。
2. 安装并配置 Tailwind CSS v4（`@tailwindcss/vite` 插件），在 `src/index.css` 中通过 `@theme` 定义浅色极简主题令牌（Notion / Apple 风格），封装 `.card / .btn-* / .input / .chip` 组件类。
3. 配置 `@ -> src` 路径别名（Vite `resolve.alias` + TS `paths`）。
4. 编写 `src/types/study.ts`：定义 `GradeLevel`、`SubjectId`、`EnglishDirection`、`GoalLevel`、`ModelConfig`、`AIConfig`、`AccountProfile`、`SubjectCurriculum`、`ChapterNode`、`KnowledgeNode`、`LearningProgress`、`DiagnosticResult`、`StudyPlan`、`MistakeRecord`、`LectureNote` 及联动所需结构。
5. 编写内置三大学科大纲 `src/data/curriculum.ts`：金融学（6 章）、高等数学（7 章）、英语（CET-4 / CET-6 / IELTS 三个子方向，共 13 个章节组），含完整知识点树与查找工具函数。
6. 编写 `src/data/defaults.ts`（DeepSeek / Qwen-VL 默认预设、游客账号与普通账号工厂）、`src/data/demo.ts`（游客模式确定性示例掌握度画像与 7 天示例课表）。
7. 编写本地存储与加密层：`src/lib/crypto.ts`（API Key 轻量加密/解密，防止明文直读）、`src/lib/storage.ts`（LocalStorage 账号档案读写）。
8. 编写 `src/store/AppContext.tsx`：账号列表、当前激活账号、切换 / 新建 / 删除账号、更新资料与 AI 配置，自动持久化到 LocalStorage；首次打开自动创建游客账号。
9. 编写 `src/services/aiClient.ts`（统一调用层，禁止组件散落 fetch）：
   - `chatDeepSeek` / `testDeepSeek`：OpenAI 兼容 `/chat/completions`，含超时、中文错误排查提示（缺 /v1、CORS、Key 无效、余额不足等）。
   - `callQwenVision` / `testQwenVision`：多模态视觉请求（`image_url` 内容），纯文本探测连通性。
   - `mockVisionAnalysis`：高质量本地模拟视觉批改，输出含标准 LaTeX 错因分析与知识点扣分提示，未配置 Key 时自动启用。
10. 搭建应用骨架：`AppLayout` / `Sidebar`（桌面侧栏，设置在底部）/ `TopBar`（标题 + 游客徽章 + 账号切换）/ `BottomNav`（手机底部 6 项）/ `AccountSwitcher`（游客与本地多账号切换、新建带年级选择）。
11. 6 个页面：学习概览（游客演示掌握度画像 + 薄弱点 + 公式渲染预览）、学科与摸底（三大内置学科大纲预览 + 模块 2 占位）、每日课表（游客示例 7 天课表）、错题与课堂总结（模块 4 占位 + KaTeX 预览）、出题考考我（模块 5 占位）、设置与模型配置（完整双模型表单、加密保存、一键连通性测试、视觉演示模式提示与预览输出、账号资料编辑）。
12. 编写 `src/components/Math.tsx`（KaTeX 公式渲染，支持行内 `$...$` / 块级 `$$...$$`，异常公式优雅降级为纯文本不白屏）。

**解决的关键问题**
- TypeScript 7 已移除 `baseUrl` 选项：改用仅 `paths` 的相对映射（`@/* -> ./src/*`）。
- 自定义组件名 `Math` 与全局 `Math` 冲突导致 `Math.PI` 报错：将组件重命名为 `MathText`。
- Tailwind v4 不允许 `@apply` 链式引用自定义组件类 `.btn`：改为多选择器共用真实工具类的基础按钮样式。
- `safeFetch` 的 `timeoutMs` 误放入 `RequestInit`：改为第三参数传入。

**自检结果**
- `npm run build`：TypeScript 编译与 Vite 打包均通过，零错误（仅有 chunk 体积提示，因 KaTeX 字体资源较大，后续阶段可按需拆包优化）。

### 2026-12-13 · 第 2 阶段：三大学科选择 + 本/研调研 + 已学进度点选 + 定向摸底闭环

**阶段目标**
- 完成模块 2 的全部前置修复（5 项代码卫生问题）。
- 扩充三大学科大纲至完整教学规模：金融学 8 章、高等数学 9 章、英语 CET-4 / CET-6 / IELTS 三子方向。
- 实现 4 步极简摸底向导：选择学科 → 本/研与目标调研 → 勾选已学进度 → 5 题定向摸底与掌握度画像报告。
- 摸底题由 DeepSeek 实时生成，未配置 Key 或请求失败时自动降级为本地示范题库；自动批改、掌握度初始化与报告生成为纯前端确定性计算。
- 学习概览接入真实持久化数据，支持英语子方向切换。

**完成内容**
1. 前置修复（5 项）：`getChapters` 英语默认回退 `directions[0]`；修复 Overview / Mistakes 中 JSX 普通属性双反斜杠导致公式不渲染（改用 JS 字符串表达式）；清除全仓 7 处直角引号（全角方头括号）并统一为中文双引号；修复 Settings 保存时以 `ai.qwenVisionDemoMode` 作为真值、移除冗余 `GOAL_LABELS` 提示行及未使用 import；将 `idb` 从 devDependencies 迁移至 dependencies（运行时依赖）。
2. 扩充 `src/data/curriculum.ts`：金融学 8 章 38 个知识点、高等数学 9 章 43 个知识点，英语保持 CET-4 / CET-6 / IELTS 三子方向共 13 个章节组 39 个知识点；新增 `progressKey`（学科 / 子方向隔离存储键）与 `isChapterLearned` 工具函数；`getChapters` 未传子方向时默认回退第一个子方向。
3. 扩充数据契约 `src/types/study.ts`：`DiagnosticQuestion` 增加 `type / options / explanation / knowledgeName / userCorrectnessNote`；`DiagnosticSurvey` 增加 `painPoint`；新增 `AccountStudyData` 模型与 `createEmptyAccountStudyData()`。
4. 扩展 `src/lib/storage.ts`：新增 `studyflow_study_data_v1` 键，按账号 id 隔离存储 `progressByKey / knowledgeByKey / diagnostics`（最近 10 条），提供 `loadAccountStudyData / saveAccountStudyData`。
5. 新增 `src/data/diagnosticDemo.ts`：金融学 / 高等数学 / 英语三子方向的高质量本地示范题库（题目按“章节序号 + 知识点名称”在运行时解析到真实知识点 id，避免与大纲 id 硬耦合），仅从已学章节抽取 5 题，不足时循环补足。
6. 在 `src/services/aiClient.ts` 新增 `generateDiagnosticQuiz`：构造限定已学范围的中文 Prompt 请求 DeepSeek 生成 5 道四选一单选；实现健壮 JSON 提取（兼容 Markdown 代码块、外层对象 / 数组）与题目规范化（校验知识点不超纲、答案索引规范化）；未配置 / 未启用 / 请求报错时自动降级本地示范题库并标注来源，不向上抛错。
7. 新增 `src/lib/diagnostic.ts`：纯前端确定性算法——`gradeQuestion` 逐题判分、`buildMasteryFromDiagnostic` 按“答对 82~90 / 答错 35~45 且标记薄弱 / 已学未抽中按整体正确率估算 50~80”初始化全量 `KnowledgeNode[]`、`buildDiagnosticReport` 生成整体得分 + 各知识点得分 + 薄弱点 + 文字评估；定义 `DiagnosticQuizParams` 供组件与服务层共用。
8. 改造 `src/store/AppContext.tsx`：挂载按账号隔离的 `studyData`，暴露 `getProgress / saveProgress / getKnowledgeNodes / saveDiagnosticResult / getLatestDiagnostic`；`getKnowledgeNodes` 优先返回持久化节点，游客未摸底时兼容展示演示数据，个人账号未摸底返回空数组（由页面引导）。
9. 重写 `src/pages/SubjectDiagnostic.tsx` 为 4 步向导：顶部 4 步进度条、学科选择（含英语子方向）、年级（本科 / 研究生分组，个人账号修改同步账号资料）+ 目标 + 每日时长 + 痛点、进度勾选（已学 / 未学可视化与已学 / 未学知识点计数）、5 题作答（选项点击 + 作答进度）与诊断报告（得分、逐题复盘含正确答案高亮与解析、掌握度画像、薄弱点列表）；提供“查看上次报告 / 重新摸底 / 前往课表 / 查看概览”导航。
10. 重写 `src/pages/Overview.tsx`：接入真实持久化数据，掌握度圆环仅统计已学知识点均值，展示已学知识点数、当前进度章节、薄弱知识点数与 Top 5；支持英语子方向切换；个人账号未摸底展示引导卡片。
11. 同步更新 `src/data/demo.ts` 的 `getDemoMastery` 支持子方向参数。

**解决的关键问题**
- JSX 普通双引号属性不反转义：`text="$\\lim"` 会向 KaTeX 传入双反斜杠触发换行命令，改为 JS 字符串表达式 `text={'$\\lim'}` 后正确渲染。
- 避免本地题库与大纲 id 硬耦合：示范题以“章节序号 + 知识点名称”引用，运行时解析真实 id，大纲扩充或调整 id 不会导致题库失配。
- 大模型 JSON 不稳定：通过去除代码块围栏、截取首尾括号、逐字段类型校验与超纲知识点回退，保证解析失败时平滑降级而非崩溃。

**自检结果**
- `npm run build`：TypeScript 编译与 Vite 打包零错误（仅保留与第 1 阶段一致的 KaTeX 字体 chunk 体积提示，非阻塞）。
- `npm run lint`（oxlint）：0 error，2 warning 均为第 1 阶段已存在于 Settings 的 `react/set-state-in-effect` 提示，本阶段新增代码零警告。
- 开发服务器冒烟测试：`http://localhost:5173` 返回 200，`/src/main.tsx` 与 `/src/pages/SubjectDiagnostic.tsx` 模块均成功转换，应用挂载无运行时致命错误。

### 2026-12-13 · 第 3 阶段：动态排课 + 每日打卡反哺掌握度 + 首页课表联动

**阶段目标**
- 完成 3 项前置体验微修：游客调研年级可切换、当前学科进度自动回填、删除账号同步清理学习数据。
- 建立 DeepSeek 实时动态排课与本地确定性智能排课双引擎，支持 3~30 天、20~240 分钟与三档目标。
- 实现按账号和学科 / 英语子方向隔离的课表持久化、每日任务筛选与打卡，以及掌握度对称加减和新课已学状态联动。
- 首页新增当前学习计划与下一批待办任务，直接打卡后实时刷新画像与课表进度。

**完成内容**
1. `SubjectDiagnostic.tsx` 新增游客局部 `surveyGrade`，个人账号仍同步账号资料；章节点选立即保存进度，页面初始化与账号切换时自动回填；`App.tsx` 通过账号 key 重置调研页本地状态。
2. `types/study.ts` 扩充 `StudyTask / StudyPlan / AccountStudyData`，新增任务说明、关联名称、掌握度实际变动值、课表来源与策略说明，以及 `plansByKey`；`storage.ts` 对旧数据自动补空课表映射，保证向后兼容。
3. 新增 `lib/planner.ts`：依据年级、当前进度、目标、薄弱点和未学章节动态生成每天任务；前 35%~45% 天数优先复盘，后续顺序推进新课并穿插综合练习；每天任务分钟数之和严格等于用户输入。
4. `services/aiClient.ts` 新增 `generateStudyPlan`：DeepSeek 严格 JSON 协议、全量 ID 合法性校验、逐日任务与分钟数校验；未配置、请求失败或结构不合规时自动降级本地引擎，组件内无新增网络请求。
5. `AppContext.tsx` 新增 `getStudyPlan / saveStudyPlan / toggleStudyTask`：复盘与练习完成最高加 5 分、95 分封顶，取消按实际变动值对称回退；新课完成激活章节知识点为已学并初始化 60 分，取消打卡保留已学事实；删除本地账号时同步删除其学习数据。
6. 重写 `DailyPlan.tsx`：学科与英语子方向切换、画像摘要、参数折叠定制、来源徽章、策略说明、总进度、任务筛选、按天卡片和打卡轻提示。
7. 升级 `Overview.tsx`：新增课表完成进度、策略摘要和最多 3 条下一批待办，支持首页直接打卡并实时联动。
8. 游客示例任务改为确定性 ID，修复浏览器自测发现的示例课表每次渲染生成新 ID 导致打卡无法命中的问题。

**解决的关键问题**
- 旧版 LocalStorage 数据没有 `plansByKey`：读取时逐账号补默认值，避免升级后崩溃。
- 打卡反复勾选可能无限刷分：任务记录 `masteryDeltaApplied`，取消时只回退本次实际加分。
- 游客示例课表任务 ID 不稳定：改为按学科 / 子方向 / 天序生成确定性 ID，确保未生成正式课表前也能正常打卡并持久化。
- 整体掌握度是全部已学知识点的整数均值：单个知识点加 5 分后，知识点分数和 Top 5 会即时变化，但在 43 个知识点场景下整体均分可能因四舍五入保持原整数，属于正常计算结果。

**自检结果**
- `npm run build`：TypeScript 与 Vite 生产构建零错误，仅保留 KaTeX 相关 chunk 体积提示。
- `npm run lint`：0 error；仅余第 1 阶段既有的 Settings 状态同步提示与 AppContext Fast Refresh 提示，本阶段新增代码零 warning。
- 浏览器实测：生成 10 天 / 每日 60 分钟课表共 21 项任务，每天总分钟均为 60；首条复盘任务打卡后进度由 0/21 变为 1/21，函数极限由 36 变为 41，取消后对称回退，刷新后课表与状态保留。
- 游客“研究生 研一”切换、第 4 章进度即时保存与离开回填、IELTS 子方向展示、本地账号与游客数据隔离均通过；控制台无致命错误。
- 本机未使用真实 DeepSeek Key，未进行真实模型扣费联调；本地降级排课链路已验证。
- 安全复查：网络请求仍仅在 `aiClient.ts`，无硬编码 API Key、无 PDF 解析依赖、无直角引号。
- 本阶段未新增任何第三方 npm 包或外部素材。

### 2026-12-13 · 第 4 阶段：错题试卷分析（Qwen-VL / Mock + IndexedDB）+ 课堂总结与公式速查卡（DeepSeek）

**阶段目标**
- 完成 1 项前置微修：新课打卡时同步推进“当前进度”章节显示。
- 首次启用 `idb` 落地 IndexedDB 图片存储，配合 Canvas 压缩，避免大图撑爆 LocalStorage。
- 打通错题图片分析闭环：上传 / 示例图 → Qwen-VL 实时识图（未配置 Key 走分学科高保真 Mock）→ 错因诊断与标准解析 → 收录错题本并扣减掌握度 → 复盘状态切换与掌握度回升。
- 打通课堂文本总结闭环：`.srt` / `.txt` / `.md` 清洗 → DeepSeek 提炼（未配置 Key 走本地演示）→ 知识大纲、公式速查卡与高频考点 → 历史归档与删除。

**完成内容**
1. `AppContext.tsx` 的 `toggleStudyTask`：`new_chapter` 任务完成时比较章节 `order`，若比当前进度更靠后则同步更新 `progressByKey[key].currentChapterId`，首页“当前进度”与已学知识点数保持一致。
2. 新增 `src/lib/mediaDb.ts`：IndexedDB 数据库 `studyflow_media_v1` / 对象仓库 `images`，按 `{ id, accountId, dataUrl, createdAt }` 存储错题原图，提供 `saveMediaImage / getMediaImage / deleteMediaImage / deleteAccountMedia`；不支持 IndexedDB 时降级为内存 Map。
3. 新增 `src/lib/imageUtils.ts`：`compressImageFile` 等比缩放（默认最长边 1280）+ JPEG 0.82 压缩；`createDemoMistakeImage` 用离屏 Canvas 实时绘制高数 / 金融 / 四六级 / 雅思的示例错题图，评委无需准备试卷即可体验完整闭环。
4. 新增 `src/lib/subtitle.ts`：清洗字幕序号、`00:00:12,000 --> 00:00:18,000` 时间轴与 HTML 标签，合并连续重复行，超过 12000 字温和截断；仅接受 `.srt / .txt / .md` 纯文本。
5. 新增 `src/data/module4Demo.ts`：按学科与英语子方向定制的错题分析演示（真实 LaTeX + 运行时解析的大纲知识点 id）、课堂总结演示（大纲 / 公式卡 / 高频考点）与示例课堂文本。
6. 数据契约扩充：`MistakeRecord` 增加 `direction / imageKey / userNote / penaltyApplied / masteredBonusApplied`；`LectureNote` 增加 `direction / title / chapterTitle / formulaItems / sourceType`；`AccountStudyData` 增加 `mistakes / lectureNotes`，并在 `loadStudyStore` 中为旧数据补空数组。
7. `AppContext.tsx` 新增 `getMistakes / addMistakeRecord / updateMistakeStatus / deleteMistakeRecord / getLectureNotes / addLectureNote / deleteLectureNote`：
   - 收录错题：图片写 IndexedDB，元数据写 LocalStorage；每个关联知识点扣 8 分（最低 15 分），低于 60 分标记薄弱，未初始化画像时先从大纲（游客用示例画像）初始化；
   - 状态切至“已掌握”：每个关联知识点回升 6 分（封顶 95），记录 `masteredBonusApplied`；切回时按记录对称回退，杜绝刷分；
   - 删除错题时同步清理 IndexedDB 图片；删除账号时清理该账号全部图片。
8. `src/services/aiClient.ts` 新增 `analyzeMistakeImage` 与 `summarizeLectureText`：全部网络请求仍收口于此；严格 JSON 提取与字段 / 知识点 / 章节合法性校验，未配置、开启演示模式或请求失败时自动降级 `module4Demo` 并标注来源。
9. 重写 `src/pages/Mistakes.tsx` 为双 Tab 工作区：Tab 1 支持选择 / 拖拽 / 拍照上传、示例错题图、AI 识别、知识点微调、收录扣分、状态筛选、三段复盘状态、缩略图大图预览与删除；Tab 2 支持字幕文件 / 粘贴文本 / 示例课堂文本、章节选择、提炼、公式卡一键复制、历史记录回看与删除。
10. 界面明确区分“视觉演示模式 Mock Demo”与“Qwen-VL 实时识图”、“DeepSeek 实时提炼”与“智能演示总结”。

**解决的关键问题**
- 大图撑爆 LocalStorage：错题图片只存 IndexedDB，LocalStorage 仅保留轻量 `imageKey` 与结构化文字。
- 掌握度反复刷分：错题收录记录固定扣分，已掌握状态记录 `masteredBonusApplied`，取消时对称回退。
- 旧账号数据无 `mistakes / lectureNotes` 字段：读取时统一补空数组，升级不崩溃。
- 模型返回公式被 `$` 包裹导致重复渲染：结构化公式卡在校验阶段剥离首尾 `$` / `$$`。
- 游客尚未摸底时收录错题会把示例画像覆盖成低分：游客且无持久化画像时以示例掌握度为基数扣分。

**自检结果**
- `npm run build`：TypeScript 与 Vite 生产构建零错误，仅保留 KaTeX 相关 chunk 体积提示。
- `npm run lint`：0 error；2 条 warning 与第 3 阶段一致（既有 `Settings.tsx` 状态同步提示与 `AppContext.tsx` Fast Refresh 提示），本阶段新增代码零 warning。
- 浏览器实测：高等数学 → 加载示例错题图 → AI 识别（视觉演示模式）→ 收入错题本，列表出现“共 1 道，待复盘 1 道”与 LaTeX 题干；课堂总结 Tab 填入示例文本 → 提炼出 5 条大纲、4 张 KaTeX 公式卡、3 个高频考点，历史记录由 0 条增至 1 条；两个流程页面均无红色报错。
- 安全复查：`fetch(` 全仓仅命中 `src/services/aiClient.ts` 的统一 `safeFetch`；无硬编码 API Key、无 `pdfjs-dist`、无直角引号。
- 本阶段未新增任何第三方 npm 包或外部素材（`idb` 为第 2 阶段已迁移的运行时依赖，本阶段正式启用）。

### 2026-12-13 · 第 5 阶段：出题考考我（自适应难度）+ 平板触屏笔防误触手写画板与逐行批改

**阶段目标**
- 完成 2 项前置微修：真实 API Prompt 反斜杠转义示例、错题“已掌握”封顶截断后的精确对称回退。
- 实现模块 5 自适应出题：按薄弱点或指定章节、三档难度、三种题型组合，由 DeepSeek 实时生成，未配置 Key 时走分学科演示题库。
- 基于原生 HTML5 Canvas + Pointer Events 实现平板触屏笔防误触手写画板（笔锋压感、三色三粗细、橡皮、撤销重做、三种底纸、画布加高、示例推导、导出 PNG），零第三方绘图库。
- 打通“手写 / 键盘作答 → 逐行批改（Qwen-VL 实时或高保真 Mock）→ 掌握度联动 → 手写稿与批改收入错题本（不二次扣分）”完整闭环。

**完成内容**
1. 前置微修：
   - `src/services/aiClient.ts` 第 610、722 行 Prompt 中反斜杠示例由多写一层修正为 `（如 \int 应写为 \\int）`，与摸底出题 Prompt 保持一致；
   - `MistakeRecord` 新增 `masteredDeltas?: Record<string, number>`；`updateMistakeStatus` 切至 `mastered` 时逐知识点记录实际增量 `Math.max(0, Math.min(6, 95 - score))`，切回时优先按该记录精确回退并兼容旧 `masteredBonusApplied`。
2. `src/types/study.ts` 新增模块 5 契约：`QuizDifficulty`、`QuizMode`、`QuizTypePreset` 与中文标签映射，`QuizQuestion`、`HandwritingStepFeedback`、`HandwritingGradeResult` 及步骤状态标签。
3. `src/store/AppContext.tsx`：
   - 新增 `applyQuizOutcome(subjectId, direction, knowledgeId, correct)`：答对 +4（封顶 95）、答错 -6（保底 15），同步更新 `lastPracticedAt` 与 `isWeak`，未初始化画像时先从大纲（游客用示例画像）初始化并标记已学，返回实际掌握度变化值；
   - `addMistakeRecord` 新增第三个可选参数 `options.skipPenalty`，模块 5 收录错题时传 `true`，只归档手写图与批改详情、不重复扣分，模块 4 行为完全不变。
4. 新增 `src/data/module5Demo.ts`：金融学 / 高等数学 / 英语 CET-4、CET-6、IELTS 五个题库池，每个池含 4 道选择与 2 道主观推导（覆盖基础 / 进阶 / 挑战）；含与主观题强匹配的逐行批改 Mock（典型易错步骤 + KaTeX 标准推导）、学科示例手写推导文本；题库以“章节序号 + 知识点名称”运行时解析大纲真实 id。
5. `src/services/aiClient.ts` 新增三个收口方法：
   - `generateAdaptiveQuiz`：严格 JSON 出题，校验知识点必须来自本次目标范围、选择题选项与答案索引合法、题量符合题型组合；失败或未配置 Key 时降级演示题库；
   - `gradeHandwritingAnswer`：Qwen-VL 视觉协议逐行批改，校验 `score / recognizedSteps / errorSummary / standardSolution`，未配置 Key 或视觉演示模式时降级高保真 Mock；
   - `gradeTextSubjectiveAnswer`：键盘作答走 DeepSeek 逐条批改，无 Key 时用字符二元组覆盖率做本地关键词评估。
6. 新增 `src/components/HandwritingPad.tsx`（零第三方绘图库）：
   - Canvas 强制 `touch-action: none`，`pointerdown` 调用 `setPointerCapture` 防快速运笔断线；
   - “防手掌误触（仅笔/鼠标）”开关，忽略 `pointerType === 'touch'`，首次侦测到真实触屏笔自动开启并显示“已识别触屏笔”徽章；
   - `devicePixelRatio` 缩放内部像素缓冲、`ResizeObserver` 按矢量笔画历史等比重绘，横竖屏与画布加高不丢笔迹；
   - 二次贝塞尔中点平滑、触屏笔 `pressure` 动态调粗细；
   - 钢笔三档粗细、深黑 / 深蓝 / 批注红三色、笔画栈橡皮擦、撤销 / 重做、清空、纯白 / 横线 / 方格底纸、画布加高；
   - 一键“填入示例手写推导”与“保存 PNG”；`exportPngDataUrl()` 以 2 倍分辨率合成纯白背景 + 高对比笔迹（不含底纸网格），提高视觉模型识字率。
7. 重写 `src/pages/QuizMe.tsx`：
   - 三大学科 + 英语三子方向切换；出题模式（薄弱点 / 指定章节）、难度三档、题型组合三选一，生成来源徽章；
   - 选择题即时标绿标红、展开解析、`applyQuizOutcome` 显示 `+4 / -6` 掌握度变化，答错可一键收入错题本（`skipPenalty: true`）；
   - 主观题支持“触屏笔手写画板（推荐）/ 键盘文本作答”双模式，画板内嵌防误触、压感、笔粗、颜色、橡皮、撤销重做、底纸切换、示例推导与保存 PNG；
   - 逐行批改报告：模式徽章（Qwen-VL 实时 / 视觉演示 Mock）、得分、掌握度变化、逐行步骤时间线（正确 / 错误定位 / 需完善）、整体错因与标准推导，支持把本次手写稿与批改收入错题本并跳转 `/mistakes`；
   - 本轮测验总结条：正确率、平均得分、答对题数与掌握度净变化，提供“再来一组（巩固薄弱点）”与“提升难度挑战”。

**解决的关键问题**
- 画板不能因容器缩放丢失笔迹：所有笔迹以矢量点列保存，`ResizeObserver` 检测宽度变化后按比例缩放点坐标并整体重绘。
- 橡皮擦会擦掉底纸网格：底纸改用 CSS 背景，Canvas 只承载笔迹；橡皮擦以 `destination-out` 记录在笔画栈，撤销 / 重做 / 换底纸均正常。
- 导出 PNG 出现透明孔洞：先在不透明画布绘制笔迹层（含橡皮擦），再合成到纯白画布输出，保证白底黑字。
- 模块 5 收错题二次扣分：`addMistakeRecord` 增加 `skipPenalty`，判分时已扣减掌握度，归档时不再扣分。

**自检结果**
- `npm run build`：TypeScript 与 Vite 生产构建零错误，仅保留 KaTeX 相关 chunk 体积提示（非阻塞）。
- `npm run lint`：0 error；2 条 warning 均为既有 `Settings.tsx` 状态同步提示与 `AppContext.tsx` Fast Refresh 提示，本阶段新增代码零 warning。
- 浏览器实测：高等数学 → 开始出题 → 选择题核对出现“回答正确 · 掌握度 +4 分”与 KaTeX 解析；主观题填入示例手写推导 → 导出手写图提交，出现“视觉演示模式 Mock · 62 / 100 · 掌握度 -6 分”与 3 步逐行批改（正确 / 错误定位 / 需完善）；收入错题本后按钮变“已收入错题本”，`/mistakes` 出现该条记录与手写缩略图；页面无红色报错。
- 安全复查：`fetch(` 全仓仅命中 `src/services/aiClient.ts` 的 `safeFetch`；无硬编码 API Key、无 `pdfjs-dist`、无直角引号、无新增第三方绘图库。
- 本阶段未新增任何第三方 npm 包或外部素材。

### 2026-12-13 · 第 6 阶段：Supabase 免费云端账号跨端同步 + 离线学习档案导入导出兜底

**阶段目标**
- 完成 1 项前置微修：手写画板 `penOnly` 默认改为 `false`，实现手机手指开箱即画、平板触屏笔落笔自动防误触、电脑鼠标畅通无阻。
- 引入 Supabase 免费云端账号（邮箱注册 / 登录 / 退出），打通“登录拉取 + 1.5 秒防抖自动推送 + 手动立即同步”的跨端实时同步。
- 严格遵守 API Key 安全红线：上传与导出前强制脱敏，恢复时 100% 保留本机已加密 API Key。
- 内置 `.studyflow.json` 离线学习档案一键导出 / 导入，作为未配置 Supabase 或换设备时的兜底迁移方案。
- 未配置 Supabase 时全站零报错、不阻塞，游客模式仍然免登录开箱可用。

**完成内容**
1. 安装并登记 `@supabase/supabase-js`（2.120.0，MIT），新增 `.env.example`（仅空占位）与 `docs/supabase_schema.sql`（单表 JSONB 快照 + 开启 RLS + select / insert / update 三条 `auth.uid() = user_id` 策略）。
2. 新增 `src/lib/supabase.ts`：环境变量优先、设置页手动填写兜底（LocalStorage 键 `studyflow_supabase_cfg_v1`）；URL / Key 缺失或非法时 `getSupabaseClient()` 返回 `null` 绝不抛错；客户端按配置签名缓存单例，配置变更自动重建。
3. `src/lib/imageUtils.ts` 新增 `compressDataUrlThumbnail`：超过 180KB 或宽高超过 800px 的错题 / 手写原图等比压缩为 JPEG 轻缩略图（默认最长边 800、质量 0.72），失败返回空串不阻塞同步。
4. 新增 `src/lib/snapshot.ts`：
   - `StudyArchiveSnapshot`（`schemaVersion: 1`、`app: 'studyflow-ai'`、`profile`、`aiPreferences`、`studyData`、`thumbnails`），云端 payload 与离线文件共用同一结构；
   - `buildSanitizedSnapshot`：`aiPreferences` 逐字段白名单构造，最后再以 JSON replacer 递归剥离 `apiKey` / `encryptedApiKey` / 旧版 `imageDataUrl`；错题按时间倒序读取 IndexedDB 原图并按需压缩，缩略图总预算 1.8MB，超出后老错题仅同步文本与解析；
   - `validateSnapshot`：校验版本、应用标识、学段年级 7 档枚举与 `studyData` 各字段，自动补齐空对象 / 空数组，非法文件抛出清晰中文错误；
   - `restoreThumbnailsToMediaDb`：仅在本地缺失对应 `imageKey` 时写入缩略图，绝不覆盖本地高清原图；
   - `mergeAiPreferencesKeepKeys`：恢复 Base URL / 模型 / enabled / 演示模式，强制保留本机两个 `encryptedApiKey`。
5. 新增 `src/services/cloudSync.ts`：`getCloudSession` / `subscribeCloudAuth` / `signUpCloud` / `signInCloud` / `signOutCloud` / `pullCloudSnapshot` / `pushCloudSnapshot`；常见英文错误（账号密码错误、邮箱未确认、密码过短、已注册、网络失败、RLS 拒绝、表不存在、会话过期等）统一翻译为中文排查提示；提供同步时间相对描述 `formatSyncLabel`。
6. 数据契约扩充：`AccountProfile` 增加可选 `cloudUserId` / `cloudEmail` / `studyUpdatedAt`；`AccountStudyData` 增加可选 `updatedAt`。
7. `src/store/AppContext.tsx` 接入云同步状态机：
   - 状态 `cloudConfigured / cloudUser / cloudStatus / lastSyncedAt / cloudError`；
   - `updateCurrentStudy` 在发生实质变更时自动刷新 `studyData.updatedAt`，无变更保持原引用；
   - 登录或刷新恢复 Session 时，已绑定云账号的本地账号直接切换；未绑定个人账号自动关联；游客则新建独立本地学习账号，绝不污染游客演示数据；
   - 双向同步先比较 `updatedAt`（兼容旧数据无时间戳但已有学习内容时以本地为准），云端较新则应用快照、写回缩略图并保留本机 Key，本地较新或云端为空则推送脱敏快照；
   - 已登录时学习数据 / 昵称 / 年级发生实质变化后 1.5 秒防抖自动推送；应用云端快照时通过 `isApplyingCloudRef` 抑制反向推送，杜绝同步死循环；`syncingRef` 避免手动与自动并发；
   - 退出登录仅清理云端会话与状态，保留本机全部学习记录与 API Key；
   - 新增 `exportStudyArchive` / `importStudyArchive(file)`：导入校验后恢复学习数据与缩略图，合并模型偏好但保留本机 API Key，返回恢复数量汇总。
8. `TopBar` 新增云端同步状态胶囊：仅本地模式（灰）/ 同步中（旋转加载）/ 已同步 · 相对时间（绿，悬停显示具体时间）/ 同步失败（红，点击重试），点击直达设置页云同步卡片。
9. `AccountSwitcher` 底部新增“云端账号（跨端同步）”区块：未登录显示登录 / 注册快捷入口；已登录展示邮箱、状态徽章、立即同步与退出登录。
10. `Settings` 新增两张卡片：
    - 卡片 A：安全提示条、未配置时的温和说明与可折叠 Supabase 连接表单（Project URL + Anon Key）、已配置未登录时的登录 / 注册表单、已登录时的邮箱 / 状态 / 上次同步时间 / 立即同步 / 退出登录；
    - 卡片 B：一键导出 `studyflow-backup-YYYYMMDD.studyflow.json`（自动剥离 API Key）与一键导入恢复，展示恢复汇总、游客导入提醒与错误提示。
11. `HandwritingPad` 的 `penOnly` 默认值改为 `false`，首次检测到真实触屏笔仍会自动开启并显示“已识别触屏笔 · 防误触已开启”徽章。
12. 同步更新 `AGENTS.md` 第 5 节为 7 个阶段：第 6 阶段为云端同步与离线导入导出，第 7 阶段为 PWA + Electron Windows 打包与参赛说明文档。

**解决的关键问题**
- 云端推送死循环：应用云端快照时置 `isApplyingCloudRef`，防抖副作用消费标记后直接返回；同时用“学习数据 updatedAt + 昵称 + 年级”签名对比，避免仅修改 API Key 或无关状态触发推送。
- 旧版本地数据没有 `updatedAt`：同步时判断学习内容是否为空，有内容则视为本地较新并推送，避免首次登录被较旧云端数据覆盖。
- 大图撑爆快照：错题原图只同步压缩缩略图（总预算 1.8MB），超预算的老错题保留文本与解析；恢复时仅在本地缺失时写入，避免覆盖高清原图。
- API Key 泄露风险：偏好白名单 + JSON replacer 递归剥离双重保险，从结构上保证快照不可能含 Key；恢复走 `mergeAiPreferencesKeepKeys`，Key 永远取自本机。
- 未配置 Supabase 时阻塞：客户端返回 `null`，所有云方法平和返回 / 报中文提示，顶栏与设置页只展示“仅本地模式”，用户与游客全流程不受影响。

**自检结果**
- `npm run build`：TypeScript 编译与 Vite 生产构建零错误，仅保留 KaTeX 相关 chunk 体积提示（非阻塞）。
- `npm run lint`：0 error；2 条 warning 均为既有 `Settings.tsx` 状态同步提示与 `AppContext.tsx` Fast Refresh 提示，本阶段新增代码零 warning。
- 浏览器实测（未配置 Supabase）：
  - 设置页出现“仅本地模式”胶囊、云端同步卡片（含未配置提示与配置表单）与离线档案卡片，页面与浏览器控制台均无红色报错；
  - 在 DeepSeek 卡片保存假 Key `sk-local-test-do-not-leak` 后导出学习档案成功，提示“已自动剥离模型 API Key”；
  - 用脱敏自检页对 `buildSanitizedSnapshot` 做结构验证：快照 JSON 中 `sk-`、`encryptedApiKey`、`imageDataUrl` 命中数均为 0，`mergeAiPreferencesKeepKeys` 后两个本机密文 Key 均原样保留，`validateSnapshot` 版本与年级校验通过；
  - 先在 DeepSeek 填入 `sk-keep-me-local` 并保存，再导入测试档案，提示“已恢复 1 个学科进度、0 份课表、1 道错题、0 条课堂总结；本机已保存的模型 API Key 完好保留”，展开眼睛图标后 Key 仍为 `sk-keep-me-local`；
  - `/quiz` 主观题手写画板“防手掌误触”默认灰色未选中，鼠标拖拽可直接写出笔迹，触屏笔检测逻辑保持不变。
- 本机未配置真实 Supabase 项目，云端注册 / 登录 / 真实推送未做扣费联调；零配置降级、脱敏构建、离线导入导出与 Key 保留均已实测通过。
- 安全复查：`fetch(` 全仓仅命中 `src/services/aiClient.ts` 的 `safeFetch`；无硬编码真实 Supabase URL / anon key 或模型 Key；`.env.local` 被 `.gitignore` 命中；无 `pdfjs-dist`；直角引号 0 处。

---

### 2026-12-13 · 第 7 阶段（收官）：PWA 多端安装 + Electron Windows 安装包 + 拆包清警告 + 极简视觉素材 + 全套参赛合规文档

**阶段目标**
- 工程收尾：版本升级 1.0.0，Electron `file://` 场景路由自适应，相对资源路径，按依赖拆包消除主包体积告警，清零全部 lint 警告。
- 补齐极简品牌素材：Logo、多端应用图标（PWA 192 / 512 与 electron-builder 图标）、三大学科封面微插画与空状态插画。
- PWA：manifest、离线 App Shell Service Worker、安装引导卡片；模型接口与同步接口一律 Network-Only。
- Electron 桌面客户端与 Windows NSIS 安装包，实际产出 `.exe` 并做冒烟验证。
- 交付 README、PROJECT_NOTES 终版与大赛作品展示帖初稿。

**完成内容**

1. **工程收尾**
   - `package.json`：`version` 升级为 `1.0.0`，新增 `description`、`author`、`main: electron/main.cjs`，并新增脚本 `icons / electron:dev / electron:build:dir / electron:build:win`。
   - `src/main.tsx`：按协议自适应路由——`http:` / `https:` 使用 `BrowserRouter`，其余（Electron 本地协议）使用 `HashRouter`，双击打开与刷新均不 404、不白屏。
   - `vite.config.ts`：`base: './'`，`build.rollupOptions.output.manualChunks` 采用函数形式，将 `katex`、`@supabase`、`lucide-react`、React 系列分别拆为 `vendor-katex / vendor-supabase / vendor-icons / vendor-react`，其余进 `vendor`。
   - `index.html`：图标与 manifest 改相对路径，补齐 `apple-touch-icon`、`manifest`、移动端全屏与状态栏元标签。
   - 清零 2 条历史 lint 警告：`Settings.tsx` 改为 `Settings` + `SettingsPanel key={activeAccount.id}`，用组件重建代替 effect 内同步 `setState`；`AppContext.tsx` 拆出 `src/store/appContext.ts` 承载 Context 实例、`AppContextValue` 与 `useApp`，Provider 文件只导出组件，Fast Refresh 警告消除。

2. **极简视觉素材**
   - `public/logo.svg` 与 `public/favicon.svg`：靛蓝圆角底 + 白色双页书卷，矢量无依赖。
   - 新增零依赖图标生成脚本 `scripts/generate-icons.mjs`：以 4 倍超采样按几何图形绘制，直接用 Node 内置 `zlib` 编码 PNG，产出 `public/icon-512.png`、`public/icon-192.png` 与 `build/icon.png`（512×512，供 electron-builder 转换 `.ico`）。
   - `public/assets/cover-finance.svg`（折线、柱状与货币线条）、`cover-math.svg`（积分号、坐标系与曲线）、`cover-english.svg`（书页与对话气泡）、`empty-study.svg`（书本与钢笔空状态）。
   - 接入方式保持克制：学科卡片顶部浅色横幅微装饰；`Overview` 未摸底引导、`DailyPlan` 未排课、`Mistakes` 无错题的空状态展示插画；侧边栏与移动端顶栏展示 Logo，均不替代任何可交互 UI。

3. **PWA**
   - `public/manifest.webmanifest`：`StudyFlow AI · 智学伴`、`standalone`、`start_url` / `scope` 为 `./`、白底白主题色、192 / 512 图标 `any maskable`。
   - `public/sw.js`：安装时预缓存 App Shell（首页、manifest、logo、图标）；导航请求 Network-First 并回退缓存 `index.html`；同源静态资源 Stale-While-Revalidate；**跨域请求（DeepSeek / DashScope / Supabase）直接放行 Network-Only，绝不缓存**；版本化缓存目录，激活时清理旧缓存。
   - `src/lib/pwa.ts`：`registerServiceWorker` 仅在 `http(s)` 且非 Electron 环境注册；`beforeinstallprompt` 捕获与订阅、`promptPwaInstall`、`isStandalone`、`isDesktopApp`、iOS Safari 识别，并提供 `usePwaInstall` 供设置页使用。
   - `Settings` 新增“多端安装与桌面版”卡片：可安装时给出一键安装按钮；iOS Safari 给出“分享 → 添加到主屏幕”引导；已安装或桌面端展示对应状态说明。

4. **Electron 桌面端与 Windows 安装包**
   - 安装 `electron` 45.7.0 与 `electron-builder` 26.18.0（均 MIT）。
   - `electron/main.cjs`（CommonJS）：单实例锁；`1280×820`、最小 `920×620`、白底、`autoHideMenuBar`；`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；`setWindowOpenHandler` 仅放行 http(s) 交给系统浏览器。
   - **防白屏关键处理**：最初用 `loadFile` + `file://` 加载构建产物时实测为白屏（`file://` 下 ES Module 被按不透明源处理），改为注册特权协议 `app://`（`standard + secure + supportFetchAPI`），由 `protocol.handle` 经 `net.fetch` 读取 `dist` 内静态文件，并做目录穿越防护，最终 `loadURL('app://studyflow/index.html')`。
   - `electron/preload.cjs`：`contextBridge` 仅暴露 `{ isElectron: true, platform }`；`src/types/global.d.ts` 声明 `window.studyflowDesktop` 类型。
   - `electron-builder.yml`：`appId com.studyflow.ai`、`asar`、输出 `release`、`files` 仅含 `dist / electron / package.json`、`win.target nsis x64`、`signAndEditExecutable: false`、`nsis` 非一键安装且允许改目录、安装包名 `StudyFlow-AI-Setup-${version}.exe`。
   - `.gitignore` 追加 `release/` 与 `dist-electron/`，安装包不入库。
   - `scripts/electron-dev.mjs`：先拉起 Vite 开发服并轮询就绪，再以 `VITE_DEV_SERVER_URL` 启动 Electron，退出时同步收尾。

5. **合规文档**
   - 新增根目录 `README.md`：参赛信息、7 步闭环全景、模块功能表、评委 3 分钟免登录体验路线、开发 / PWA / Electron 构建命令、环境变量与云同步、安全声明、目录结构与开源协议。
   - 新增大赛作品展示帖初稿 `docs/COMPETITION_POST.md`：标题备选、真实痛点、作品亮点、60 秒路演剧本、技术架构与安全设计、截图与视频占位。
   - 本文件追加第 7 阶段记录并核齐依赖、素材与进度。

**解决的关键问题**
- **Electron 白屏**：`file://` 加载 Vite 产物时页面 DOM 为空。经 CDP 实测确认渲染进程未获得脚本，改用 `app://` 自定义协议后，打包端 `document.getElementById('root').innerHTML.length` 为 25449，六个路由标题与正文全部正常。
- **打包进程被外部终止的假象**：从工具命令行前台启动的进程会随命令结束被一起回收，误判为“启动即崩溃”。改用 WMI `Win32_Process.Create` 分离启动后，确认进程与窗口稳定存在。
- **截图纯白与真实渲染不一致**：本机屏幕抓取对 Electron 合成层取样为白，改用 Chrome DevTools 协议读取 DOM 文本作为验收依据，避免误判。
- **主包体积告警**：拆包后主包 259.38 kB、KaTeX 259.03 kB、Supabase 212.94 kB、React 247.46 kB、图标 26.46 kB，均低于 500 kB 告警阈值。
- **Fast Refresh 与 set-state-in-effect 警告**：通过拆分 Context 与非组件导出、以 `key` 重建表单组件，从结构上消除，而非抑制规则。

**自检结果**
- `npm run build`：TypeScript 与 Vite 生产构建零错误，零 chunk 体积告警。
- `npm run lint`：`Found 0 warnings and 0 errors`。
- PWA 与素材实测（`npm run preview` + 浏览器）：`/`、`/manifest.webmanifest`、`/logo.svg` 均返回 200；学科页三张封面插画与侧栏 Logo 正常渲染，控制台无报错、无 404。
- Electron 打包实测：`npm run electron:build:win` 成功产出 `release/StudyFlow-AI-Setup-1.0.0.exe`（约 121.3 MB），`release/win-unpacked/StudyFlow AI.exe` 启动后经 CDP 巡检 `#/overview`、`#/subject`、`#/plan`、`#/mistakes`、`#/quiz`、`#/settings` 六个哈希路由，标题与正文均正确渲染，无白屏、无 404。
- 安全复查：`release/`、`dist-electron/`、`.env.local` 均未被 Git 跟踪；全仓无硬编码 API Key / Supabase 凭据；业务 `fetch` 仅存在于 `src/services/aiClient.ts` 统一层；无 `pdfjs-dist`；直角引号 0 处。

---

### 2026-12-13 · 联调收尾：DeepSeek + Qwen-VL 双 API 真实调用就绪

**本阶段目标**
- 不做新功能，只做“用户填入自己的两把 API Key 后即可真实联调”的全面核对与收尾加固：安全隔离复查、文本四场景真实调用、视觉两场景真实识图、CORS 与桌面端请求通道、图片压缩链路、降级原因可见性。

**主要改动**
- `src/services/aiClient.ts`：
  - 新增统一传输层 `sendModelRequest`：浏览器 / PWA 走 `fetch`，Electron 桌面端优先走 preload 暴露的 IPC 安全通道（主进程发起请求），彻底规避浏览器 CORS。
  - 网络异常统一翻译为可执行中文提示（超时、CORS / 网络不可达、桌面通道失败），HTTP 错误按 401/403/404/429/5xx 给出排查建议。
  - DeepSeek 四类文本请求（摸底、排课、课堂总结、自适应出题 + 键盘主观题批改）启用官方 JSON Output（`response_format: json_object`，仅 `deepseek-chat` 系列；`deepseek-reasoner` 自动跳过）。
  - JSON 容错强化：代码块剥离、尾随逗号修复、逐字符修复未转义 LaTeX 反斜杠；并还原被 JSON 解析吞掉的 `\frac`、`\theta` 等控制符，避免公式变乱码。
  - 真实调用失败时不再静默回退：`fallbackReason` 随结果返回，页面显式提示“已回退演示 / 本地兜底”及具体原因。
  - `callQwenVision` 统一在发送前做白底合成 + 最长边 1024px + JPEG 压缩，降低识图耗时与 Token 成本。
- `electron/main.cjs` / `electron/preload.cjs`：新增 `studyflow:ai-request` 主进程请求通道，仅允许 `https` + `api.deepseek.com` / `dashscope.aliyuncs.com` 白名单域名，限制请求体 12MB 与 1~120 秒超时，不记录任何 Key 日志；`contextIsolation` 与 `sandbox` 保持开启。
- `src/pages/Settings.tsx`：填入 Qwen-VL Key 后点击“保存配置”自动取消“强制视觉演示模式”（手动勾选则尊重手动选择），并显示保存结论；安全说明补充 CORS 与桌面通道说明。
- `src/lib/imageUtils.ts` / `src/components/HandwritingPad.tsx`：上传压缩默认最长边 1024px；画板导出宽度封顶 1024px（白底 PNG），送模型前再统一转白底 JPEG。
- `src/pages/SubjectDiagnostic.tsx`、`DailyPlan.tsx`、`Mistakes.tsx`、`QuizMe.tsx`：展示真实调用失败原因与排查指引。

**安全复查**
- 全仓无 `sk-` 形式硬编码 Key；`.env.local`、`release/`、`dist-electron/` 均被 `.gitignore` 排除且未被跟踪。
- 云端快照构建走 `aiPreferences` 白名单（仅 provider / baseUrl / model / enabled）+ `stripSecrets` 递归剥离 `apiKey` / `encryptedApiKey` / `imageDataUrl`；离线 `.studyflow.json` 复用同一快照，导入时 `mergeAiPreferencesKeepKeys` 强制保留本机密文 Key。

**自检结果**
- `npm run build`：TypeScript 与 Vite 生产构建零错误（本机无全局 Node，改用 `ELECTRON_RUN_AS_NODE=1` + 仓库内 Electron 作为 Node 运行时执行，等价于 `npm run build`）。
- `npm run lint`：`Found 0 warnings and 0 errors`。

---

### 2026-12-13 · 第 8 阶段：服务端安全代理 + 公共免费体验额度 + BYOK 三层调用架构

**本阶段目标**
- 在保证 API Key 绝对不进代码的前提下，让在线网页版与桌面版的评委 / 他人不填 Key 也能免费体验限定次数的真实 AI（DeepSeek 文本 + 通义千问 Qwen-VL 视觉），超出限额后引导填写个人 Key 或自动降级为演示模式。

**主要改动**
- 新增 `api/ai-proxy.ts`（Vercel 服务端云函数，Node runtime）：
  - 仅在服务端读取 `process.env.DEEPSEEK_API_KEY` / `QWEN_API_KEY` / 可选 `DEMO_PASSCODE`，任何响应都不回传密钥内容或片段；
  - 统一接收 `{ provider, messages, model, temperature, max_tokens, passcode }`，按 provider 转发到 DeepSeek / 阿里云百炼的 `/chat/completions`；
  - 模型白名单（`deepseek-chat` / `deepseek-reasoner`、`qwen-vl-plus` / `qwen-vl-max`），文本 `max_tokens` 强制封顶 2048，视觉请求体上限 2MB，消息体做角色 / 条数 / 长度校验，图片仅接受 `data:image/(png|jpeg|webp);base64,`；
  - 防刷限流：按“访问者 IP + 北京时间当日 + provider”计数，普通访客文本 8 次/日、识图 3 次/日；单实例全局熔断文本 150 次、识图 50 次；跨天自动清理过期计数；
  - 通行码与环境变量 `DEMO_PASSCODE` 一致时放行，且不计入访客与全局额度（路演 / 评委复核场景）；
  - 每次响应通过 `X-AI-Remaining` / `X-AI-Limit` / `X-AI-Bypass` / `X-AI-Channel` 响应头回传剩余额度，并 `Access-Control-Expose-Headers` 允许跨域读取；超限返回 HTTP 429 + 中文 JSON 提示；
  - `GET /api/ai-proxy?action=status` 返回两个通道是否已配置、当前访客剩余额度与通行码是否解锁。
- 新增 `src/lib/publicQuota.ts`：公共体验通道状态机（unknown / checking / available / unavailable）、剩余额度刷新、通行码本地读写、`applyQuotaFromResponse` 依据响应头实时更新额度，以及 `useAiRunSource` 统一计算“个人 API / 公共免费真 AI / 本地演示”三态来源，供顶栏与设置页共用。
- `src/services/aiClient.ts` 升级为三层优先级：个人 Key 直连（不限流）→ 公共 `/api/ai-proxy`（消耗每日额度）→ 本地演示；解析失败、429、未配置或离线时均把中文原因通过 `fallbackReason` 回传页面；新增 `'public'` 来源标识贯穿摸底、排课、课堂总结、自适应出题、错题识图与手写批改。
- `src/components/layout/TopBar.tsx` 新增 AI 运行来源徽章；`src/pages/Settings.tsx` 新增“AI 运行来源”卡片（文本 / 视觉分行展示、刷新额度）与折叠式“路演 / 评委通行码”输入；视觉状态提示区分个人 Key 强制演示、公共体验兜底与纯本地演示三种情形。
- 新增 `vercel.json`：`rewrites` 使用负向先行断言排除 `/api/*`，确保 SPA 路由回退不拦截云函数；云函数 `maxDuration` 60 秒。
- 重写 `.env.example`：只保留变量名与用途注释（`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`、`DEEPSEEK_API_KEY`、`QWEN_API_KEY`、`DEMO_PASSCODE`、`VITE_PROXY_BASE_URL`），不含任何真实值。

**服务端代理安全隔离机制**
- 密钥只存在于 Vercel 环境变量与云函数运行时内存中，前端打包产物、LocalStorage、云端快照与离线导出均不包含公共体验密钥；
- 代理对每个请求做 provider 白名单、模型白名单、体积上限、消息结构校验与额度判定，上游异常统一改写为中文提示，避免把服务商原始报错透传给前端；
- `VITE_PROXY_BASE_URL` 仅用于让 Electron 桌面端复用已部署的代理域名，本身不是密钥，可安全暴露。

**自检结果**
- `tsc -b`（TypeScript 项目引用构建）：零错误。
- `oxlint`：`Found 0 warnings and 0 errors`（47 个文件）。
- `vite build`：生产构建成功，无告警。

---

### 2026-12-13 · 部署方案切换：Vercel → Cloudflare Pages（同源代理无缝迁移）

**切换原因**
- Vercel 注册流程对国内手机号短信验证存在拦截，改用 Cloudflare Pages 部署在线版；前端请求路径与三层回退逻辑保持不变。

**主要改动**
- 新增 `functions/api/ai-proxy.ts`（Cloudflare Pages Functions）：
  - 使用标准签名 `onRequestGet` / `onRequestPost` / `onRequestOptions`，从 `context.env` 读取 `DEEPSEEK_API_KEY`、`QWEN_API_KEY`、`DEMO_PASSCODE`；
  - 完整复用 Vercel 版逻辑：GET `?action=status` 返回通道就绪状态与剩余额度（附 `platform: 'cloudflare-pages'`）；POST 分别转发 DeepSeek（`max_tokens ≤ 2048`）与阿里云百炼 Qwen-VL（请求体 ≤ 2MB、图片仅收 base64 DataURL）；
  - 限流改为按 `CF-Connecting-IP` + 北京时间当日计数：访客文本 8 次/日、识图 3 次/日；单 isolate 全局熔断 150 / 50；通行码命中即放行且不占额度；超限返回 HTTP 429 + 中文提示；
  - 响应头继续回传 `X-AI-Remaining` / `X-AI-Limit` / `X-AI-Bypass` / `X-AI-Channel`，并通过 `Access-Control-Expose-Headers` 暴露，前端额度徽章无需改动。
- 新增 `public/_routes.json`：`include: ["/api/*"]`，仅让 `/api/*` 进入 Functions，其余路径交给静态资源与 Pages 自动 SPA 回退，**不会拦截 `/api/*`**。
- `public/sw.js`：Service Worker 对同源 `/api/` 请求一律直连网络，避免 GET `?action=status` 被缓存导致剩余次数显示不刷新。
- `.env.example`：变量名不变，注释补充“Cloudflare Pages 为主、Vercel 为备选”的填写位置说明。
- 保留 `api/ai-proxy.ts` 与 `vercel.json` 作为备选部署方案，两套函数行为完全一致，前端无需区分。
- 未新增任何 npm 依赖（Pages Functions 运行时由 Cloudflare 提供）。

**Cloudflare Pages 部署配置（控制台）**
- 构建命令：`npm run build`；输出目录：`dist`；框架预设：Vite。
- 环境变量（Settings → Environment variables）：`DEEPSEEK_API_KEY`、`QWEN_API_KEY`、可选 `DEMO_PASSCODE`。
- 前端可见的 `VITE_PROXY_BASE_URL` 仅在打 Electron 安装包时设置，指向 Pages 域名。

**自检结果**
- `tsc -b`：零错误；`oxlint`：0 warnings / 0 errors；`vite build`：成功无告警。
- 对 `functions/api/ai-proxy.ts` 单独编译并做本地冒烟测试：status 200（含 `platform` 字段）、非法 action 400、OPTIONS 204、未配置密钥 503、非法 provider / 模型 / 消息 400、通行码解锁、上游 401 改写为中文提示且额度递减至 7，全部符合预期。

---

### 2026-12-13 · 第 7.1 阶段（视觉素材升级）

**目标**
- 保持全部业务逻辑零改动，仅把品牌 Logo、三大学科封面与空状态配图替换为更耐看的极简 3D 编辑风位图，并重打 Windows 安装包。

**主要改动**
- 视觉素材：品牌 Logo（`public/logo.png` 256×256、`build/icon.png` 512×512 圆角透明底）、PWA 与 Apple Touch 图标（`public/icon-192.png`、`public/icon-512.png`）、三大学科封面（`public/assets/cover-finance.jpg`、`cover-math.jpg`、`cover-english.jpg`，800×450）与空状态配图（`public/assets/empty-study.jpg`，640×480）全部换为压轻后的位图版本。
- 引用路径：`index.html` 标签页图标改为 `./icon-192.png`（type 同步改为 `image/png`）；`Sidebar.tsx`、`TopBar.tsx` 的 Logo 改为 `./logo.png` 并保留 `rounded-lg object-cover`；`SubjectDiagnostic.tsx` 三大学科封面改为 `.jpg`，封面容器改为 `aspect-video` + `overflow-hidden` + `object-cover` 满铺无变形；`Overview.tsx`、`DailyPlan.tsx`、`Mistakes.tsx` 空状态图改为 `.jpg` 并加 `rounded-lg object-cover mix-blend-multiply`，与白底卡片无缝融合。
- `public/sw.js`：`SHELL_CACHE` 升级为 `studyflow-shell-v2`（旧浏览器升级时自动清除 v1 缓存），预缓存清单移除 `favicon.svg` / `logo.svg`，改为 `logo.png`。
- 兼容保留：原 `public/logo.svg`、`public/favicon.svg` 与 `public/assets/*.svg` 作为降级备份保留在仓库中，页面已不再引用；`scripts/generate-icons.mjs` 仅作为历史几何图标生成脚本保留，不作为新品牌图标的来源。
- 文档：`README.md`、`PROJECT_NOTES.md` 如实披露素材由 Nano Banana（AI 生图模型）定制生成并经本机压缩；`docs/COMPETITION_POST.md` 将“`file://` 下自动切换 HashRouter”修正为“`app://` 本地协议下自动切换 HashRouter”，与 `electron/main.cjs` 实际实现一致。

**线上部署信息补充**
- 正式公开在线体验地址：`https://studyflow-ai-9k4.pages.dev`（Cloudflare Pages，已自带 CORS 的 `functions/api/ai-proxy.ts` 同源代理，公共免费真 AI 通道 + 路演暗号无限畅用）。
- 重打 Windows 安装包时通过环境变量 `VITE_PROXY_BASE_URL=https://studyflow-ai-9k4.pages.dev` 注入，使桌面端默认复用该公共通道（已核对打包产物 `app.asar` 内确实内联了该域名）。
- `electron-builder.yml`：将 `signAndEditExecutable: false` 调整为 `signExecutable: false`，只跳过代码签名、保留图标与文件元数据写入，使安装包与免安装版主程序真正带上新的圆角品牌图标（仍未引入任何证书）。

**自检结果**
- `tsc -b`：零错误；`oxlint`：0 warning / 0 error（48 个文件）；`vite build`：成功，最大产物为 `index` 282 kB、`vendor-katex` 259 kB，无大于 500 kB 的 chunk 告警。
- 构建产物核对：`dist/index.html` 图标指向 `./icon-192.png`；`dist/sw.js` 为 `studyflow-shell-v2` 且预缓存 `./logo.png`；打包 JS 中已包含 `cover-finance.jpg`、`cover-math.jpg`、`cover-english.jpg`、`empty-study.jpg`、`./logo.png` 与 `aspect-video`。
- 生产预览 HTTP 自检（`vite preview`）：`/`、`/logo.png`、`/icon-192.png`、`/assets/cover-finance.jpg`、`/assets/cover-math.jpg`、`/assets/cover-english.jpg`、`/assets/empty-study.jpg` 全部返回 200，无 404。
- 重新打包：`release/StudyFlow-AI-Setup-1.0.0.exe` 约 122.2 MB（128,094,134 字节），`release/win-unpacked` 同步更新。

---

### 2026-12-13 · 第 7.2 阶段（云端账号体验降噪 + 满血版安装包）

**主要改动**
- `src/lib/supabase.ts`：配置来源优先级改为“设置页手动保存的自定义服务器 > 环境变量”，默认仍使用环境变量注入的内置官方云同步服务；清空保存即回落，`getSupabaseRuntimeConfig` 对外结构不变。
- `src/pages/Settings.tsx`：已配置云端服务时，卡片主区域只保留“邮箱 + 密码”登录 / 注册表单；底部新增默认折叠的一行小字“高级选项：切换自定义 Supabase 服务器”，展开后提供 URL / Key 表单与“恢复内置官方服务”；未配置时仍平滑降级为仅本地模式。
- 配置注入：本机 `.env.local` 提供 `VITE_PROXY_BASE_URL`、`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`，由 `vite build` 自动读取；该文件被 `.gitignore` 第 17 行 `.env.*` 忽略，源码与文档均不含真实值。
- 文档：`README.md` 第四节改写为“云端同步与环境变量”（内置官方云同步，仅需邮箱 + 密码）；`docs/COMPETITION_POST.md` 两处补充同一表述。

**自检结果**
- `tsc -b` 退出码 0；`oxlint` 0 warning / 0 error（48 文件）；`vite build` 成功，无 >500 kB chunk 告警。
- 产物内已确认包含 Supabase URL、publishable key 与公共代理域名。
- 安装包：`release/StudyFlow-AI-Setup-1.0.0.exe` 128,094,371 字节（122.16 MB），SHA256 `EB56D72AE5F133D36222FE5C37F7421F1823F5739EEE28FA0B757250C5F8A4CE`。

---

### 2026-12-13 · V1.1 阶段（五态掌握度 + 防丢题 + 四态首页 + 专注答题）

**前置备份**：开工前为基线提交 `b4ad4b8` 打附注标签 `v1.0-stable`，并推送至远端，保留稳定回退点。

**主要改动**
- 掌握度模型：新增 `src/lib/mastery.ts` 纯函数引擎，采用单题质量分（难度只进分子）与 `0.78^i` 近因加权，彻底消除“加权平均约分回 100”的漏洞；掌握度改为五态（待测评 / 正在评估 / 需要加强 / 基本掌握 / 熟练掌握），证据不足 3 条不下结论，答对 1 题不再被判为薄弱。
- 摸底粒度：`src/lib/diagnostic.ts` 删除“未抽中按整体正确率估算 50~80 分”的假设，仅被抽中的知识点生成作答证据，其余已学知识点保持“已学待测”。
- 作答证据：新增 `AttemptRecord`（`attemptId` 幂等主键，预留 `disputed` / `errorType`）与 `AccountStudyData.attempts / quizHistory`；`recordAttempt` 双层去重，重开题组、刷新、切号、跨端恢复均只计分一次。
- 防丢题：新增按账号与学科隔离的 `ActiveQuizDraft` / `ActiveDiagnosticDraft` / `PendingAIJob`；生成任务提升到 `AppProvider`，切页不中断；启动时残留 `running` 转 `interrupted` 并给出一键重试；放弃 / 重新出题 / 重新测水平均有二次确认并提示额度影响；手写图只存 IndexedDB `mediaKey`。
- 历史练习：全部完成自动归档（每账号最多 10 组），支持离线免费回看原题、答案与解析。
- 首页：重写为四态动态主任务卡（未完成练习 / 测评 → 今日待办与到期复习 → 今日已完成 → 首次使用引导），删除公式预览卡，修复昵称重复，问候语按时段生成。
- 排版与文案：`--color-text-muted` / `--color-text-subtle` 调深，新增三学科辅色与暖米白纸底色变量，正文提升到 16px / 行高 1.6；日常页面去黑话（测测我的水平、我的学习情况、专练我的薄弱点、AI 图片识别、演示批改）；设置页拆为常用与默认折叠的高级设置。
- 体验细节：路由切页滚动复位、恢复草稿自动定位上次题目、全站选中态补勾选图标、错题原图灯箱支持放大 / 缩小 / 重置 / 滚轮缩放 / Esc 关闭。
- 专注答题：QuizMe 新增专注模式（AppLayout 隐藏侧栏、顶栏与底部导航），单题聚焦、顶部进度条与纯白 ↔ 暖米白纸底切换、底部固定上一题 / 提交 / 下一题，Esc 或离开 `/quiz` 自动退出；不做全局深色模式。

**自检结果**
- `tsc -b` 退出码 0；`oxlint` 0 error / 0 warning（49 文件）；`vite build` 通过，无 >500 kB chunk 告警。
- 核心算法边界共 26 项断言全部通过（基础题 3 连对 = 78 分 basic；进阶题 3 连对 = 90 分 mastered；仅答对 1 题 = 正在评估且非薄弱；10~30 天未练习分数不衰减、紧迫度 urgent；重复 `attemptId` 只记 1 条）。
- 浏览器冒烟：首页四态主任务卡、考考我生成后配置自动折叠、专注模式隐藏全部导航，均验证通过。
- 本阶段按要求未重打 Windows 安装包，`release/` 仍不入库；未引入 `pdfjs-dist`，未硬编码 Key，无直角引号。

### 2026-12-13 · V1.2 阶段（知识掌握地图 + 精确进度 + AI 分层引导 + 错因分类再练 + 间隔复习与灵活课表）

**前置**：先完成 V1.1 §0.2 的 5 处轻量前置微修复（复习后刷新 `nextReviewAt`、游客演示证据基线等），再落地 V1.2 五大模块。

**主要改动**
- 模块 A 知识掌握地图：新增 `src/components/KnowledgeMap.tsx`，章节矩阵 + 五态着色 + 详情抽屉 + 一键专项练习跳转，嵌入 Overview 与诊断报告页，无重型图谱依赖。
- 模块 B 精确进度：`LearningProgress.learnedKnowledgeIds` 知识点级勾选 + “老师今天讲到这里”按章批量；`resolveLearnedKnowledgeIds` 统一真相源，摸底 / 排课 / 地图不超纲，旧快照兼容。
- 模块 C 学习特征 + AI 分层引导：新增 `src/lib/learnerProfile.ts`；AiTutorDrawer 接入 QuizMe，提交前“提示我 / 引导我”，`usedHint` 0.85 系数，限 6 轮 + 离线兜底。
- 模块 D 错因分类再练：新增 `src/lib/errorTypes.ts`（6 类），学生可手改确认；错题本与考考我均支持“针对这个错误再练一道”并联动掌握度。
- 模块 E 间隔复习 + 灵活课表 + 成长反馈：复习优先 0 额度复用历史题；考试倒计时 / 按星期时长 / 15 分钟快刷 / 未完顺延；讲义直出 3 题；新增 `src/lib/growth.ts` 正向成长反馈。
- 修复：AI 排课成功分支漏写 `examDate` 等导致倒计时不显示；类型层 8 处字段不匹配；`updateMistakeErrorType` 未注入 context；oxlint 8 个新增 warning 清零（含 `border-line` → `border-border`）。

**自检结果**
- `tsc -b` 退出码 0；`oxlint` 0 error / 0 warning（54 文件，116 规则）；`vite build` 通过，无 >500 kB chunk（最大 index 367.30 kB）。
- 浏览器冒烟（游客无 Key）：Overview 地图 + 成长卡 + 抽屉 + 跳转；QuizMe 提示按钮 + 6 错因下拉 + 再练 + 引导抽屉第 1 / 6 轮离线回复；DailyPlan 展开表单 + 考试日期 + 15 分钟快刷 + 星期时长 + “距考试还有 10 天” + 成长条，全部通过。
- 合规：全仓 0 直角引号、0 硬编码 Key，未引入 `pdfjs-dist`，V1.2 阶段未修改 `docs/supabase_schema.sql`（V1.2.1 已补齐，见第六部分）；V1.2 未新增第三方 npm 依赖；按任务单未重打 Windows `.exe`。

---

## 二、第三方开源依赖清单

> 版本为当前实际安装版本；开源协议以各包 `package.json` 声明为准。

| 包名 | 版本 | 用途 | 开源协议 |
| --- | --- | --- | --- |
| react | 19.3.1 | UI 框架（满足 React 18+ 约束） | MIT |
| react-dom | 19.3.1 | React DOM 渲染 | MIT |
| react-router-dom | 7.18.7 | 客户端路由与导航 | MIT |
| lucide-react | 1.91.0 | 极简图标库 | ISC |
| katex | 0.19.1 | 数学公式渲染（行内 / 块级 LaTeX） | MIT |
| idb | 8.0.4 | IndexedDB 轻量封装（错题原图等大对象存储，本阶段正式启用） | ISC |
| @supabase/supabase-js | 2.120.0 | Supabase 云端邮箱认证与 JSONB 学习快照读写（零配置时可降级为仅本地模式） | MIT |
| tailwindcss | 4.3.5 | 原子化 CSS 框架 | MIT |
| @tailwindcss/vite | 4.3.5 | Tailwind v4 的 Vite 插件 | MIT |
| @types/katex | 0.16.8 | KaTeX 类型声明 | MIT |
| @types/node | 26.6.12 | Node 类型声明 | MIT |
| @types/react | 19.3.3 | React 类型声明 | MIT |
| @types/react-dom | 19.3.0 | React DOM 类型声明 | MIT |
| @vitejs/plugin-react | 6.3.1 | Vite React 插件 | MIT |
| vite | 8.4.2 | 构建与开发服务器 | MIT |
| typescript | 7.0.2 | 类型检查 | Apache-2.0 |
| oxlint | 1.97.0 | 代码 Lint（脚手架自带） | MIT |
| electron | 45.7.0 | 桌面客户端运行时（主进程与渲染进程，仅开发与打包依赖） | MIT |
| electron-builder | 26.18.0 | Windows NSIS 安装包构建工具 | MIT |

---

## 三、素材与外部服务授权说明

1. **图标**：使用 `lucide-react`，图标遵循 ISC 协议，可自由商用。
2. **字体**：界面系统字体栈（PingFang SC / Microsoft YaHei / Inter / system-ui），均为操作系统或开源字体；KaTeX 数学字体随 `katex` 包分发，遵循 MIT 协议。
3. **视觉素材（Nano Banana 定制生成）**：
   - 品牌 Logo（`public/logo.png`）、三大学科封面微插画（`public/assets/cover-finance.jpg`、`cover-math.jpg`、`cover-english.jpg`）与空状态插画（`public/assets/empty-study.jpg`）由参赛者使用 **Nano Banana（Google AI 生图模型）** 定制生成，并经本机无损 / 轻量压缩后接入项目（PNG 最大 512×512、JPG 单张约 19~23 KB）。
   - 上述素材 **仅用作视觉装饰**（品牌标识、学科卡片顶部横幅、空状态插画），未用于拼装任何可交互 UI，页面结构与交互全部由本项目手写 React 组件实现。
   - 多端位图图标（`public/icon-192.png`、`public/icon-512.png`、`build/icon.png`）由同一品牌 Logo 按多端规范缩放生成（含 512×512 抗锯齿圆角透明底版本用于 Windows 桌面图标）。
   - 仓库中保留的 `public/logo.svg`、`public/favicon.svg` 与 `public/assets/*.svg` 为早期手写 SVG 版本，作降级备份，页面已不再引用。
4. **外部 AI 服务**：
   - 文本推理：DeepSeek（用户自带 API Key，或使用本项目 Vercel 云函数提供的公共体验额度）。
   - 多模态视觉：阿里云百炼 Qwen-VL（用户自带 API Key，或使用公共体验额度；均不可用时走本地视觉演示模式 Mock Demo，不产生任何扣费）。
   - 公共体验额度的密钥仅保存在部署方（本项目作者）的 Vercel 环境变量中，访客前端无法读取；普通访客默认每天文本 8 次、识图 3 次，超出后引导填写个人 Key 或降级演示模式。
   - 所有个人 API Key 仅在用户本机浏览器以轻量加密方式保存，**严禁硬编码进源码或提交 Git**，本项目源码不含任何真实密钥。
5. **云端同步服务**：Supabase 免费项目（用户自带 Project URL 与 anon public key，遵循 Supabase 服务条款）。仅存储与同步脱敏后的学习数据快照（进度、掌握度、课表、错题文本与轻缩略图、课堂总结、模型 Base URL / 模型名偏好），**绝不包含 DeepSeek / Qwen-VL 的 API Key**；所有表开启 RLS，仅允许 `auth.uid() = user_id` 读写本人数据。
6. **本地数据**：零后端，账号档案与配置存于浏览器 LocalStorage，错题原图等大对象存于 IndexedDB（`idb`），不随源码或 Git 提交。离线学习档案由用户主动导出为 `.studyflow.json`，导出内容已自动脱敏。

---

## 四、阶段进度

- [x] 模块 1：极简应用骨架与模型配置
- [x] 模块 2：三大学科选择 + 本/研调研 + 已学进度点选与定向摸底
- [x] 模块 3：动态排课与学习概览
- [x] 模块 4：错题试卷分析与课堂总结
- [x] 模块 5：出题考考我与平板触屏笔手写批改
- [x] 模块 6：Supabase 免费云端账号与跨端同步 + 离线档案导入导出
- [x] 模块 7：PWA 移动端安装 + Electron Windows 安装包 + 参赛说明文档
- [x] 模块 8：服务端安全代理 + 公共免费体验额度 + BYOK 个人密钥三层调用架构
- [x] V1.1 迭代：五态无约分证据驱动掌握度 + 全场景防丢题与幂等计分 + 四态首页 + 专注答题模式
- [x] V1.2 迭代：知识掌握地图 + 知识点级精确进度 + AI 三层分层引导 + 6 大错因分类再练 + 间隔复习与灵活课表

---

## 五、参赛交付核对

**正式公开在线体验地址**：`https://studyflow-ai-9k4.pages.dev`（Cloudflare Pages 自动部署，无需注册即可进入游客体验模式；公共免费真 AI 通道已开启，路演 / 评委暗号可无限畅用）。

### 5.1 关键开发截图（存于 `docs/screenshots/`）

| 文件 | 内容 |
| --- | --- |
| `overview_initial.jpg` / `overview_back.jpg` | 第 1 阶段：学习概览与公式渲染 |
| `settings_page.jpg` / `demo_output.jpg` | 第 1 阶段：双模型配置与视觉演示模式输出 |
| `step1-subjects.jpg` | 第 2 阶段：三大学科（金融学 / 高等数学 / 英语）选择 |
| `step2-survey.jpg` | 第 2 阶段：本/研年级、目标程度、每日时长与痛点调研 |
| `step3-progress.jpg` | 第 2 阶段：高等数学大纲勾选至第 4 章“不定积分”（21 个已学 / 22 个未学知识点） |
| 待补（第 3~7 阶段） | 动态课表与打卡、错题识图与公式速查卡、触屏笔手写批改、云端同步、PWA 主屏幕安装、Windows 桌面客户端与安装包 |

### 5.2 打包产物记录（不随 Git 提交）

| 产物 | 路径 | 体积 |
| --- | --- | --- |
| Windows NSIS 安装包（V1.2.1 补打） | `release/StudyFlow-AI-Setup-1.0.0.exe` | 约 122.2 MB（128,118,418 字节，2026-12-13 21:55 打包，含 V1.2.1 争议纠错、7 天示例档案、代理失败回滚与公共服务通道） |
| 免安装目录版（V1.2.1 补打） | `release/win-unpacked/StudyFlow AI.exe` | 250,873,856 字节，桌面快捷方式已指向此目录 |
| SHA256 | `release/StudyFlow-AI-Setup-1.0.0.exe` | `2F315CB076E17FBF8BF12BC863CFC7DA1008A8AE573CFE312D92A1ED7E9B7AFC` |

### 5.3 开发会话记录（交稿核对用）

- 第 2 阶段 TRAE 会话 Session ID：`6b1e22bc42525207392c5205`
- 对应提交：`d860f73`（模块 2 摸底诊断闭环 + 前置 5 项修复）
- 各阶段工作报告：`docs/collab/TRAE_REPORT.md`

---

## 六、V1.2.1 赛前封板阶段（2026-12-13）

### 6.1 阶段目标

在不新增计划外功能、不重打安装包的前提下，收尾 4 处体验微抛光，并完成争议撤分、代理失败回滚、7 天示例档案与 Supabase 权限加固四大封板模块。

### 6.2 完成内容

| 模块 | 完成项 |
| --- | --- |
| 微抛光 | 清理报告示例直角引号；课堂总结底部新增“根据本节讲义出 3 道巩固题”；AI 引导抽屉顶栏 learnerTags 胶囊与提交后快捷追问芯片；调用前额度透明提示与零额度温和提示条 |
| A 争议撤分 | 新增争议原因枚举与作答证据字段；标记 / 撤销后全站掌握度、薄弱点与复习排期即时重算并持久化；答题页、专注模式、历史练习与摸底报告均可操作；选择题重复选项 / 越界答案 / 解析冲突四处前置拦截；新增题目重新核查（无额度时本地兜底） |
| B 代理回滚 | Cloudflare Pages 与 Vercel 双代理在上游异常、空回复、超时、网络异常时回滚计数，失败不扣免费额度；前端扣前展示剩余次数 |
| C 示例档案 | 游客空间注入完整 7 天示例学习档案（23 条证据、五态画像、测评、历史练习、错题、课堂总结、14 天课表）；诚实横幅、一键重置、云端推送跳过、真实账号零串扰 |
| D 数据库安全 | `docs/supabase_schema.sql` 撤销 anon 权限、补齐 authenticated 的 schema usage 与表级 GRANT、策略幂等重建并补 with check |

### 6.3 关键问题与解决

- 争议证据虽已不参与掌握度，但仍会通过最近作答时间与错因紧迫度影响复习排期；已修正为争议证据完全不参与复习排期计算，争议后节点不再出现在到期提醒中。
- 讲义出题原实现只传知识点、未带总结内容；已为自适应出题通道新增 `contextText`，把标题、核心大纲与公式卡片注入提示词，确保 3 道巩固题紧扣本节内容。
- 游客示例档案若直接覆盖已有本地数据会破坏体验；已改为仅在游客空间为空时注入，并提供显式一键重置。

### 6.4 自检结果

- `tsc -b`：0 error。
- `oxlint`：0 warning / 0 error（55 文件）。
- `vite build`：成功，无 >500 kB chunk 告警。
- 纯函数回归 25 项全部通过：示例档案五态与数据量、争议撤分与撤销、薄弱点数量与复习排期变化、选择题三类坏题拦截、代理失败回滚与成功扣减。

### 6.5 依赖与授权

- 本轮未新增任何第三方 npm 包，依赖清单与开源协议沿用前文第四部分。
- 示例档案中的题目、错题与课堂总结均为项目内手工编写的结构化示例数据，不含任何第三方版权素材；不涉及新的外部服务或授权。

### 6.6 合规声明

- 全仓 0 直角引号、0 硬编码 API Key、未引入 `pdfjs-dist`、未做全局深色模式、未重打 Windows 安装包。
- `release/` 继续保持在 Git 之外；API Key 仍仅在本机加密保存，云同步与离线导出前强制剥离。

---

## 七、V1.2.2 全学科稳定性与通行码体验热修复阶段（2026-12-13）

### 7.1 阶段目标

按 `docs/collab/NEXT_TASK.md`（提交 9e2b573）落地四项热修，不写单一学科特判，让高等数学 / 金融学 / 英语（CET-4 / CET-6 / IELTS）统一受益：代理防截断、AI 排课通用自愈、4 条 AI 链路容错、路演通行码全站明确展示“无限次使用 / 不消耗公共额度”。

### 7.2 完成内容

| 项 | 内容 |
| --- | --- |
| 代理防截断 | `functions/api/ai-proxy.ts` 与 `api/ai-proxy.ts` 的 deepseek `maxTokens` 升至 4096；`generateStudyPlan` 传 4096、`generateDiagnosticQuiz` 传 3072 |
| AI 排课自愈 | `planner.ts` 导出 effective 有效参数配平与兜底 helper；`buildStudyPlanPrompt` 同步 examDate / fastMode / weeklyMinutes（含 7 天全 0 防呆），零薄弱禁 review、全已学禁 new_chapter；`normalizeStudyTasks` 容错降级清洗不抛错、每日时长配平、缺天局部补全；`DailyPlan` 切学科 / 切英语子方向清空旧报错 |
| AI 链路容错 | 新增 `parseChoiceAnswerIndex` 兼容数字与字母答案；考考我知识点模糊匹配与轮询保底；摸底 / 考考我保留合法 AI 真题并局部补齐缺题；错题识图 knowledgeId 模糊匹配与首项保底；短课堂总结 outline ≥1 放行并自动补标题与高频考点 |
| 通行码展示 | 升级 `useAiRunSource`、`TopBar`（修复移动端写死余量 Bug）、`QuotaCostHint` / `QuotaExhaustedBanner`、`AiTutorDrawer`、`Settings`，以及 `DailyPlan` / `Mistakes` / `SubjectDiagnostic` / `AppContext` 4 处成功提示文案，全站明确“无限次使用 / 不消耗公共额度” |

### 7.3 关键问题与解决

- 服务端代理 `maxTokens=2048` 会把超过 2048 的排课 JSON 拦腰截断，导致前端 `JSON.parse` 失败并整组回退本地引擎；已将 deepseek 上限统一提到 4096，前后端对齐。
- AI 返回的排课任务常夹带非薄弱 review / 非未学 new_chapter / 越界 dayIndex，原归一化抛错即回退；改为逐项降级清洗与单天兜底，仅在无可解析有效任务时才整体回退，最大化保留 AI 成果。
- 模型常把选择题答案返回为 `"B"` 而非数字下标，旧解析直接判为非法；`parseChoiceAnswerIndex` 统一兼容数字、字母、前缀与完整选项文本。
- 移动端顶栏徽标在通行码解锁时仍写死展示剩余次数，造成“明明解锁却显示 0 次”的误导；已修复为解锁时展示“无限次”。

### 7.4 自检结果

- `tsc -b`：0 error。
- `oxlint`：0 warning / 0 error（55 文件）。
- `vite build`：成功，无 >500 kB chunk 告警（最大 406.78 kB）。
- 临时回归脚本 98 项断言全部通过（覆盖金融学 / 高等数学 / 英语 CET-4 / CET-6 / IELTS），验证 normalizeStudyTasks 容错配平、7 天全 0 防呆、零薄弱 / 全已学 Prompt 约束、examDate 倒计时、fastMode 配平、scaleTaskMinutes、兜底任务、parseChoiceAnswerIndex 全形态、演示题库全学科可用、本地排课每日时长合规。脚本与中间产物已删除，未入库。
- `git diff HEAD` 新增行核查：0 直角引号、0 硬编码 API Key。

### 7.5 依赖与授权

- 本轮未新增任何第三方 npm 包，依赖清单与开源协议沿用前文第二部分。
- 未新增外部素材或外部服务授权；通行码仅为前端本地解锁标记，不涉及新的第三方服务。

### 7.6 合规声明

- 本次热修新增行 0 直角引号、0 硬编码 API Key；未引入 `pdfjs-dist`、未做全局深色模式、未重打 Windows 安装包。
- `release/` 保持在 Git 之外；API Key 仍仅在本机加密保存，云同步与离线导出前强制剥离。
- 历史演示 / 提示词 / 旧文档字符串中遗留的直角引号为既有内容，不在本次热修范围，建议另立清扫任务处理。

---

## 八、V1.2.3 通行码全链路根治与双端同步封包阶段（2026-12-13）

### 8.1 阶段目标

按 `docs/collab/NEXT_TASK.md`（提交 6ff4e99）一次完成四个模块：服务端代理通行码校验加固、前端额度状态机根因修复、设置页通行码真校验反馈、PWA 缓存刷新与网页端 / PC 桌面端 100% 同步重封包；根治“网页端输入路演通行码后上方次数仍变动 / 未解锁”。

### 8.2 完成内容

| 项 | 内容 |
| --- | --- |
| 服务端加固 | `isPasscodeValid` 改为忽略大小写与首尾空白；`GET ?action=status` 新增 `passcodeConfigured` 与 `passcodeExpectedLength`（无明文）；复核 `bypass === true` 不调用 `bump` 并始终返回 `X-AI-Bypass: true` 与满额 `X-AI-Remaining` |
| 状态机修复 | `refreshPublicQuota(force = false)` 引入递增 `requestSeq`、`cache: 'no-store'`，过期响应丢弃；`setDemoPasscode` 重置 `passcodeUnlocked` 并注册跨标签页 `storage` 监听；新增 `parseHeaderInt` 杜绝 `Number(null)` 刷零；`bypass` 锁满额、显式 `false` 撤销解锁 |
| 解锁直放 | `resolvePublicChannel`、`useAiRunSource` 的 text / vision 判定、`aiClient.ts` 的 `exhausted` 三处均在解锁态无视 `remaining <= 0` 直接放行 |
| 设置页真校验 | `savePasscode` 改 `async` 并 `await refreshPublicQuota(true)`，按 success / error / info 三色反馈，未通过时提示“你输入了 X 位，服务端配置为 Y 位”；输入框加密文 / 明文小眼睛与回车保存；`modeText` 与按钮旁说明在解锁态统一为“通行码已解锁 · 无限次使用（不消耗公共额度）” |
| 双端同步封包 | `sw.js` 缓存升至 `studyflow-shell-v3` / `studyflow-runtime-v2`；命令行注入三个公开变量后重打 `release/StudyFlow-AI-Setup-1.0.0.exe` 与 `release/win-unpacked/StudyFlow AI.exe`，重建桌面快捷方式 |

### 8.3 关键问题与解决

- 页面刚加载时带空通行码的 `refreshPublicQuota()` 仍处于 `inflight`，用户此时保存通行码会被 `if (inflight) return inflight` 直接短路，新通行码根本没发出；已用 `requestSeq` + `force` 参数彻底拆掉该竞态，并让 `inflight` 只由最新请求清空。
- `Number(null) === 0` 会把“代理未返回额度响应头”误判成“今日额度已用完”，导致刚解锁也被拦；`parseHeaderInt` 缺失头时返回 `null` 并沿用旧值。
- 旧 `passcodeUnlocked: bypass || state.passcodeUnlocked` 一旦为真就永不撤销，清空通行码后仍显示无限次；改为响应显式 `x-ai-bypass: false` 时同步撤销。
- 设置页原先是“保存即显示绿色已保存”，与服务端校验结果无关，形成假绿勾；改为等待真实查询结果后分色提示，未通过时给出位数差异引导核对。
- 打包工具链：环境无独立 Node 与 npm，统一使用仓库内 Electron 运行时（`ELECTRON_RUN_AS_NODE=1`、`ELECTRON_NO_ASAR=1`）执行 `tsc`、`oxlint`、`vite build` 与 electron-builder 程序化构建。

### 8.4 自检结果

- `tsc -b`：0 error。
- `oxlint`：0 warning / 0 error（55 文件，116 规则）。
- `vite build`：成功，无 >500 kB chunk 告警（最大 409.08 kB / gzip 120.38 kB）。
- 临时校验脚本 16 项断言全部通过（跑完删除，未入库）：大小写与空白忽略通过、`status` 诊断字段无明文、Vercel 版一致、`parseHeaderInt(null)` 返回 `null`、缺失响应头不刷零、余量 0 解锁直放（`resolvePublicChannel` 与 `useAiRunSource` 均保持 public）、`force` 携带最新通行码、过期旧响应不覆盖新解锁态、`storage` 变更触发重新探测。
- 产物核验：`app.asar` 含“通行码已解锁 · 无限次使用”“通行码校验未通过”“studyflow-ai-9k4.pages.dev”“eizudisyqsybylberrih.supabase.co”与 `studyflow-shell-v3`；桌面端启动后窗口标题与左侧导航、顶栏公共通道徽标正常渲染，非白屏。

### 8.5 桌面安装包记录

- 安装包：`release/StudyFlow-AI-Setup-1.0.0.exe`，128,119,738 字节，SHA256 `43F8B4838D83607DBE55900CDE2E344C4609D6A332EB651A68280057A2362BCA`。
- 免安装目录：`release/win-unpacked/StudyFlow AI.exe`；桌面快捷方式 `StudyFlow AI.lnk` 已重建并指向该目录。
- 注入变量：`VITE_PROXY_BASE_URL=https://studyflow-ai-9k4.pages.dev`、`VITE_SUPABASE_URL=https://eizudisyqsybylberrih.supabase.co`、`VITE_SUPABASE_ANON_KEY=sb_publishable_kSVcBLiZbxBlwGpjXRC65A_bjBiIQwf`，仅通过命令行环境变量注入，未写入源码、未提交 `.env.local`。

### 8.6 依赖与授权

- 本轮未新增任何第三方 npm 包，依赖清单与开源协议沿用前文第四部分。
- 未新增外部素材或外部服务授权；三个注入变量均为可公开的部署地址与 Supabase publishable key。

### 8.7 合规声明

- 全仓 75 个文本文件 0 直角引号（含本文件与 `docs/collab/TRAE_REPORT.md`）、0 硬编码 API Key。
- `.env.local` 与 `release/` 均未被 Git 跟踪；API Key 仍仅在本机加密保存，云同步与离线导出前强制剥离。
- 未引入 `pdfjs-dist`、未做全局深色模式、未新增计划外功能。

---

## 九、V1.2.4 B 站网课合法联动开发记录（2026-12-15）

### 9.1 阶段目标

按 `docs/collab/NEXT_TASK.md`（提交 `8e86895`）完成模块 A/B/C/D：纯前端 B 站链接解析与精准推荐、课堂总结页边看边记、全闭环推荐组件挂载、PWA 缓存升级与 Windows 安装包重打。

### 9.2 关键实现与问题处理

- B 站链接解析全部为纯函数，兼容完整链接 / 移动端链接 / App 分享文案 / 纯 BV 号与 `?p=&t=`，`b23.tv` 短链只给中文引导，不尝试任何短链还原请求。
- 推荐永不依赖 AI 生成 BV 号：优先命中本账号已保存的 `LectureNote.bilibiliVideo`，其次生成确定性站内检索链接，天然免死链、0 AI 额度。
- 深链 `/mistakes?tab=lecture&bvid=...&p=...&t=...&chapter=...` 改为由路由层按 `location.search` 重新挂载页面并作为初始状态，避免在 effect 中同步 setState 造成级联渲染（oxlint 0 warning 的关键修复）。
- 课堂总结保存时自动携带 `bilibiliVideo`，历史条目显示 `B站 · BV... Pn` 徽章，点击即恢复播放器；只有视频没有文本时提示先补字幕或手记要点。
- 快照恢复新增 `sanitizeBilibiliVideoRef` 校验，旧档案缺少 `bilibiliVideo` 时自动省略，不影响导入与云同步。

### 9.3 自检结果

- `tsc -b` 0 error；`oxlint` 0 warning / 0 error（58 文件）；`vite build` 无 >500 kB chunk 告警（最大 428.78 kB）。
- 临时校验脚本 36 项断言全部通过（解析 7 项、时间戳 9 项、搜索编码 1 项、学科快搜 5 项、6 大错因 6 项、学科关键词 5 项、自存视频优先 3 项），跑完即删未入库。

### 9.4 桌面安装包记录

- 安装包：`release/StudyFlow-AI-Setup-1.0.0.exe`，128,124,621 字节，SHA256 `12525DD487E8DABFB1DE8B1972B8E40F34E35B1CB3A51984F6A24C0020722DC3`。
- 免安装目录：`release/win-unpacked/StudyFlow AI.exe`，250,873,856 字节。
- 打包时仅通过命令行环境变量注入 `VITE_PROXY_BASE_URL=https://studyflow-ai-9k4.pages.dev`、`VITE_SUPABASE_URL=https://eizudisyqsybylberrih.supabase.co`、`VITE_SUPABASE_ANON_KEY=sb_publishable_kSVcBLiZbxBlwGpjXRC65A_bjBiIQwf`，并设置 `ELECTRON_NO_ASAR=1`。
- `app.asar` 已核验包含 `导入 B 站学习视频`、`看对应 B 站讲解`、`studyflow-shell-v4`、`在浏览器打开原视频`、`插入时间点` 等新功能文案；桌面端启动后经 DevTools 读取渲染文本，非白屏。

### 9.5 依赖与授权

- 本轮未新增任何第三方 npm 包，依赖清单与开源协议沿用前文第四部分。
- 未新增外部素材；B 站仅作为官方外链播放器与站内搜索的跳转目标，未下载、缓存或转存任何音视频与字幕内容。

### 9.6 合规声明

- 全仓文本文件 0 直角引号（含本文件、`docs/collab/TRAE_REPORT.md` 与 `README.md`），0 硬编码私有 API Key。
- `.env.local` 与 `release/` 均未被 Git 跟踪；API Key 仍仅在本机加密保存，云同步与离线导出前强制剥离。
- 未爬取 B 站流 / 字幕接口、未编造 BV 号、未引入 `pdfjs-dist`、未做全局深色模式。
