# 第 2 阶段任务单（NEXT_TASK）— 前置微修 + 三大学科完整大纲 + 本/研调研 + 已学进度点选 + DeepSeek 定向摸底

- 签发日期：2026-12-13
- 对应模块：模块 2（前置微修 + 学科与摸底诊断闭环）
- 赛事截止日：2026-12-25（剩余 12 天）

> **TRAE CN 省积分操作指引（3500 积分预算必看）**
> - **是否新开 TRAE 会话**：**强烈建议新开一个干净的 TRAE 会话**再发送“拉取并执行 NEXT_TASK”，切断第 1 阶段超长上下文，大幅节省积分。
> - **建议模型档位**：本阶段包含三大学科完整大纲、4 步交互向导、DeepSeek 结构化 JSON 出题与降级兜底、以及掌握度持久化联动首页概览，建议先用 **主力强编程档模型** 一次成型；若完成后仅需修补个别样式或文案小问题，再切回 **轻量/快速档模型**。
> - **范围红线**：严格只完成本任务单内的【前置修复项】与【模块 2】，**不越界实现**第 3 阶段（动态排课算法）或第 4/5 阶段（错题识图、课堂总结、触屏笔画板）；**严禁引入任何外部知识库或 PDF 解析依赖**。

---

## 一、前置修复项（顺手修补第 1 阶段 5 处轻度瑕疵）

1. **修复英语大纲默认传参为空**：
   - 修改 `src/data/curriculum.ts` 中 `getChapters(subjectId, direction)`：当 `curriculum.directions` 存在且未传 `direction` 时，默认回退为第一个子方向（`curriculum.directions[0]`，即 `cet4`），确保不会返回空数组。
2. **修复 JSX 字符串双反斜杠导致的 KaTeX 渲染问题**：
   - 检查 `src/pages/Overview.tsx`（第 145、147 行）以及 `src/pages/Mistakes.tsx` 中所有传给 `<MathText text=... />` 的公式文本；
   - 注意：JSX 普通双引号属性 `text="\\lim"` 不会反转义，必须改为 JS 字符串表达式 `text={'示例：洛必达法则 $\\lim_{x\\to 0}\\dfrac{\\sin x}{x}=1$...'}` 或普通属性单反斜杠，确保浏览器中 KaTeX 渲染为真实数学符号而非纯文本换行。
3. **清理全仓 7 处直角引号**：
   - 按 `AGENTS.md` 排版要求，将以下 7 处的直角引号统一替换为中文双引号或直接去掉（同时自检本阶段新增代码与文档，确保零直角引号）：
     - `src/pages/Overview.tsx:156`
     - `src/pages/Settings.tsx:172`、`src/pages/Settings.tsx:313`
     - `src/services/aiClient.ts:77`、`src/services/aiClient.ts:242`、`src/services/aiClient.ts:243`
     - `PROJECT_NOTES.md:17`
4. **修复设置页保存状态小瑕疵**：
   - `src/pages/Settings.tsx:103` 保存 DeepSeek 配置时，保持原有 `ai.qwenVisionDemoMode`，不要用未保存的表单状态 `qwDemo || !qwKey` 顺带覆盖；
   - 移除 `src/pages/Settings.tsx:421` 冗余的 `GOAL_LABELS` 提示行及未使用 import，保持安全说明简洁。
5. **调整 `idb` 依赖分组**：
   - 将 `package.json` 中的 `idb` 从 `devDependencies` 移至 `dependencies`，并同步更新 `PROJECT_NOTES.md` 的依赖表。

---

## 二、第 2 阶段核心功能需求（模块 2：三大学科 + 本/研调研 + 已学进度点选 + 定向摸底）

### 2.1 完善三大固定内置结构化学科大纲（`src/data/curriculum.ts`）
在保持现有 ID 命名风格兼容的前提下，丰富三大内置大纲，使其完整覆盖本科与研究生高频考点：
- **金融学（`finance`）**：扩充至 8 章，涵盖：
  1. 货币与货币制度
  2. 利率、现值与收益率曲线
  3. 金融市场与金融工具
  4. 公司金融与资本结构（NPV/IRR、WACC、MM 定理、股利政策）
  5. 投资学与资产组合（均值方差模型、CAPM、有效市场假说）
  6. 固定收益与衍生品基础（久期与凸性、远期/期货、期权定价基础）
  7. 商业银行与风险管理（资产负债管理、巴塞尔协议）
  8. 中央银行、货币政策与国际金融（三大工具、传导机制、汇率决定理论）
- **高等数学（`advanced_math`）**：扩充至 9 章，涵盖：
  1. 函数与极限
  2. 导数与微分
  3. 微分中值定理与导数应用
  4. 不定积分
  5. 定积分
  6. 定积分的应用
  7. 多元函数微积分（偏导数、全微分、二重积分）
  8. 无穷级数（正项级数判敛、幂级数与泰勒展开）
  9. 常微分方程
- **英语（`english`）**：保留 3 个子方向 `cet4`（大学英语四级）、`cet6`（大学英语六级）、`ielts`（雅思 IELTS），每个子方向保留清晰有序的 4~5 个章节及核心知识点。

### 2.2 数据契约微扩充与按账号隔离的本地持久化（`src/types/study.ts`、`src/lib/storage.ts`、`src/store/AppContext.tsx`）
- 在 `src/types/study.ts` 中向后兼容补充必要字段：
  - `DiagnosticQuestion` 增加：`type: 'choice' | 'short'`、`options?: string[]`（选择题 4 选项）、`explanation?: string`（解析，支持 LaTeX）、`knowledgeName?: string`、`userCorrectnessNote?: string`；
  - `DiagnosticSurvey` 增加可选字段：`painPoint?: string`（学生自述薄弱点或备考痛点）；
  - 定义按账号存储的学习状态模型 `AccountStudyData`：
    - `progressByKey: Record<string, LearningProgress>`（key 如 `advanced_math`、`finance`、`english:cet4`、`english:cet6`、`english:ielts`）；
    - `knowledgeByKey: Record<string, KnowledgeNode[]>`（存放各学科/子方向最新掌握度画像）；
    - `diagnostics: DiagnosticResult[]`（保留最近 10 次摸底记录，便于复盘）。
- 在 `src/lib/storage.ts` 新增 LocalStorage 持久化键（如 `studyflow_study_data_v1`），按 `accountId` 隔离读写。
- 在 `src/store/AppContext.tsx` 中挂载当前激活账号的 `studyData` 与操作方法：
  - `getProgress(subjectId, direction?)` / `saveProgress(progress)`
  - `getKnowledgeNodes(subjectId, direction?)`（优先返回当前账号已持久化的节点；若游客尚未自定义摸底，可兼容展示演示数据）
  - `saveDiagnosticResult(result, updatedNodes)`（同时落盘诊断报告与最新 `KnowledgeNode[]`）

### 2.3 统一 AI 摸底出题与批改服务（`src/services/aiClient.ts` + `src/data/diagnosticDemo.ts`）
- 所有大模型请求继续严格收口在 `src/services/aiClient.ts`，**禁止在组件里写 `fetch`**。
- 新增 `generateDiagnosticQuiz(config, params)`：
  - 入参：账号的 `deepseek` 配置、本/研年级（如“本科 大二”）、学科（及英语子方向）、用户勾选的**已学章节列表与已学知识点列表**、目标程度与可选痛点；
  - 要求 DeepSeek 返回严格 JSON 格式的 **5 道摸底题**（建议 4 道四选一单选题 + 1 道简答/概念小推导题，或者 5 道高质量单选题以确保自动客观批改稳定零误差；题目必须**严格限定在已学知识点范围内，绝不超纲**，高数与金融题合理使用 `$...$` KaTeX 公式）；
  - 实现健壮的 JSON 清洗提取逻辑（兼容模型可能包裹 Markdown 代码块的情况）和字段校验；
  - **高保真本地示范题库兜底（`src/data/diagnosticDemo.ts`）**：
    - 为金融学、高等数学、英语（CET-4/CET-6/IELTS）准备覆盖各章节的精选本地示范题池；
    - 当处于游客模式、未填写 DeepSeek API Key、DeepSeek 未启用或请求报错时，自动从用户**已学章节**中筛选 5 道对应题目生成诊断卷，并在界面清晰标注“演示题库模式（配置 DeepSeek API Key 可解锁实时动态出题）”；如果已填 DeepSeek Key 且启用，优先走真实 DeepSeek 调用并标注“DeepSeek 实时出题”。
- 自动批改与掌握度初始化算法（纯前端确定性计算 + 可选 DeepSeek 一句话总结/本地智能总结）：
  - 提交 5 题后立即逐题判分，生成 `DiagnosticReport`（`overallScore`、`knowledgeScores`、`weakKnowledgeIds`、`summary`）；
  - 根据勾选的 `currentChapterId` 更新该学科所有 `KnowledgeNode`：
    - 未学章节：`isLearned = false`、`masteryScore = 0`、`isWeak = false`；
    - 已学章节：`isLearned = true`；被抽中且答对的知识点赋 `82~90` 分，答错赋 `35~45` 分并设 `isWeak = true`；同属已学但未被本次 5 题抽中的知识点按本次整体正确率给初始估算分（如 `50 + Math.round(accuracy * 30)`，低于 60 标 `isWeak = true`），并记录 `lastPracticedAt`。

### 2.4 完整改造 `src/pages/SubjectDiagnostic.tsx`（极简 4 步向导闭环）
保持 Notion / Apple 浅色高对比极简风，顶部清晰展示 4 步进度指示条，支持随时上一步修改或重新摸底：
1. **第 1 步 · 选择学科**：金融学 / 高等数学 / 英语（选英语时展开 `CET-4` / `CET-6` / `IELTS` 子方向切换卡片）。
2. **第 2 步 · 本/研年级与学习调研**：
   - 必填**学段与年级**下拉/分组选择（严格仅限本科大一~大四、研究生研一~研三）；个人账号修改年级时同步更新账号资料；
   - 选择**目标程度**（通过/及格、熟练掌握、精通/冲高分）与**每日可用时长**（例如 30/60/90/120 分钟快捷选项或数字输入）；
   - 可选填写 1 句当前基础或学习痛点（如“换元积分总是找不到凑微分方向”）。
3. **第 3 步 · 在总大纲中勾选“当前学到了哪一部分”**：
   - 完整列出该学科（及子方向）的所有有序章节与下属知识点标签；
   - 用户点击某一章（例如高数第 4 章“不定积分”）作为当前已学进度终点；
   - 视觉清晰区分：**第 1~4 章显示“已学 · 纳入摸底范围”**，**第 5~9 章显示“未学 · 留待排课顺延”**；
   - 顶部汇总条显示“已选进度：截至第 X 章 · 共 M 个已学知识点 / N 个未学知识点”，并提供快捷按钮“开始定向摸底（5 题）”。
4. **第 4 步 · 5 题定向摸底作答与诊断报告**：
   - 展示清晰题目卡片（KaTeX 公式正常渲染）、关联章节/知识点标签、选项点击交互与作答进度（1/5 ~ 5/5）；
   - 点击“提交并生成诊断报告”后，展示：
     - 总体得分与已学范围覆盖说明（明确标注“本次测试仅覆盖已学章节”）；
     - 逐题对错复盘、标准答案与解析；
     - 初始掌握度画像与识别出的薄弱知识点列表；
     - 两个顺畅跳转入口：“查看学习概览”（`/overview`）与“前往制定专属课表”（`/plan`，为第 3 阶段铺路）。
   - 若当前账号在该学科已有历史摸底记录，在页面顶部或报告区提供“查看上次报告”与“重新调整进度并摸底”入口。

### 2.5 首页概览真实数据联动（`src/pages/Overview.tsx`）
- 当当前账号（无论个人账号还是游客账号）在某学科完成摸底后，`Overview.tsx` 必须优先读取该账号持久化的真实 `KnowledgeNode[]` 与 `LearningProgress` 展示：
  - 整体掌握度圆环（仅统计已学知识点均值）；
  - 已学知识点数、当前进度章节名称、薄弱知识点数与薄弱 Top 5 列表；
  - 英语学科支持在概览页同步切换子方向（`CET-4` / `CET-6` / `IELTS`）查看画像；
- 游客账号在尚未亲自做新摸底前，继续展示内置示范数据确保评委开箱可见内容；个人账号未摸底前展示清晰的引导卡片跳转 `/subject`。

---

## 三、本阶段自检与交接标准

1. **构建与静态检查**：运行 `npm run build`（`tsc -b && vite build`）和 `npm run lint`，零报错。
2. **核心链路自测（必做）**：
   - 无 Key 游客模式：进入“学科与摸底” → 选“高等数学” → 确认年级枚举仅含本科大一~大四与研一~研三 → 勾选学到“第 4 章 不定积分” → 验证 1~4 章标为已学、5~9 章标为未学 → 生成 5 道演示摸底题（确认无第 5~9 章超纲题、KaTeX 公式无乱码无双反斜杠残留）→ 提交查看报告 → 切回“学习概览”确认掌握度与薄弱点已真实联动刷新；
   - 英语子方向切换：`CET-4` / `CET-6` / `IELTS` 均正常展示大纲、勾选进度并出题；
   - 新建本地账号：完成摸底并刷新浏览器，验证进度与掌握度持久保留，且切回游客账号时数据隔离互不污染；
   - （如有配置 DeepSeek Key）实测一次真实 DeepSeek 出题并确认 JSON 稳定解析；若本机无 Key，在报告中如实标注。
3. **合规与安全复查**：
   - 全仓确认无硬编码 API Key、无 `pdfjs-dist`、无直角引号、无组件内散落 `fetch`；
   - 更新 `PROJECT_NOTES.md`（补充第 2 阶段开发过程、解决的问题与最新依赖清单）；
   - 更新 `docs/collab/TRAE_REPORT.md`（记录本阶段新增/修改文件、构建结果、自测情况、DeepSeek 出题与降级机制说明）；
   - 执行 `git add`、`git commit`、`git push origin main`。
