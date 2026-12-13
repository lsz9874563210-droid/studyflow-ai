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
| idb | 8.0.4 | IndexedDB 轻量封装（运行时依赖，后续阶段存放图片等大对象） | ISC |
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

---

## 三、素材与外部服务授权说明

1. **图标**：使用 `lucide-react`，图标遵循 ISC 协议，可自由商用。
2. **字体**：界面系统字体栈（PingFang SC / Microsoft YaHei / Inter / system-ui），均为操作系统或开源字体；KaTeX 数学字体随 `katex` 包分发，遵循 MIT 协议。
3. **AI 生成插画**：本阶段未使用任何 AI 生成图片或插画资源。
4. **外部 AI 服务**：
   - 文本推理：DeepSeek（用户自带 API Key）。
   - 多模态视觉：阿里云百炼 Qwen-VL（用户自带 API Key；本阶段暂跳过充值，未填 Key 时走本地视觉演示模式 Mock Demo，不产生任何扣费）。
   - 所有 API Key 仅在用户本机浏览器以轻量加密方式保存，**严禁硬编码进源码或提交 Git**，本项目源码不含任何真实密钥。
5. **本地数据**：零后端，账号档案与配置存于浏览器 LocalStorage，图片等大对象后续阶段存于 IndexedDB（`idb`）。

---

## 四、阶段进度

- [x] 模块 1：极简应用骨架与模型配置
- [x] 模块 2：三大学科选择 + 本/研调研 + 已学进度点选与定向摸底
- [ ] 模块 3：动态排课与学习概览
- [ ] 模块 4：错题试卷分析与课堂总结
- [ ] 模块 5：出题考考我与平板触屏笔手写批改
- [ ] 模块 6：PWA 移动端安装 + Electron Windows 安装包 + 参赛说明文档

---

## 五、参赛交付核对

### 5.1 关键开发截图（存于 `docs/screenshots/`）

| 文件 | 内容 |
| --- | --- |
| `overview_initial.jpg` / `overview_back.jpg` | 第 1 阶段：学习概览与公式渲染 |
| `settings_page.jpg` / `demo_output.jpg` | 第 1 阶段：双模型配置与视觉演示模式输出 |
| `step1-subjects.jpg` | 第 2 阶段：三大学科（金融学 / 高等数学 / 英语）选择 |
| `step2-survey.jpg` | 第 2 阶段：本/研年级、目标程度、每日时长与痛点调研 |
| `step3-progress.jpg` | 第 2 阶段：高等数学大纲勾选至第 4 章“不定积分”（21 个已学 / 22 个未学知识点） |

### 5.2 开发会话记录（交稿核对用）

- 第 2 阶段 TRAE 会话 Session ID：`6b1e22bc42525207392c5205`
- 对应提交：`d860f73`（模块 2 摸底诊断闭环 + 前置 5 项修复）
- 第 2 阶段工作报告：`docs/collab/TRAE_REPORT.md`
