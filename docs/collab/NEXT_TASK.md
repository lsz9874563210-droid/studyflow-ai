# 第 3 阶段任务单（NEXT_TASK）— 3 项体验微修 + 动态排课引擎 + 每日打卡反哺掌握度与首页概览联动

- 签发日期：2026-12-13
- 对应模块：模块 3（动态排课与学习概览联动）
- 赛事截止日：2026-12-25（剩余 12 天）

> **TRAE CN 省积分操作指引（3500 积分预算必看）**
> - **是否新开 TRAE 会话**：**强烈建议新开一个干净的 TRAE 会话**再发送执行提示词，彻底切断第 2 阶段超长上下文，最省积分。
> - **建议模型档位**：本阶段涉及 DeepSeek 动态排课 JSON 协议、本地智能动态排课兜底算法、每日打卡反哺掌握度双向联动以及 `DailyPlan.tsx` / `Overview.tsx` 交互重构，建议使用 **主力强编程档模型** 一次做齐；完成后如仅微调小样式再切回 **轻量/快速档**。
> - **范围红线**：严格只完成本任务单内的【前置微修】与【模块 3】，**不越界实现**第 4 阶段（错题图片分析、课堂总结）或第 5/6 阶段（出题考考我、手写画板、PWA/Electron）；**严禁引入任何外部知识库或 PDF 解析依赖**。

---

## 一、前置微修（顺手修补第 2 阶段 3 处体验细节，约 2 分钟）

1. **允许游客模式在摸底调研中切换本/研年级（`src/pages/SubjectDiagnostic.tsx`）**：
   - 新增局部状态 `surveyGrade`（默认取 `activeAccount.grade`，并在切换账号时同步重置）；
   - 第 2 步年级选择器绑定 `surveyGrade`：个人账号修改时同时调用 `updateActiveAccount({ grade: g })`；游客模式修改时更新 `surveyGrade` 并在本次出题参数与 `DiagnosticResult.survey.grade` 中生效，保证评委免登录也能流畅体验本科/研究生切换。
2. **自动回填当前学科已保存的进度（`src/pages/SubjectDiagnostic.tsx`）**：
   - 初始加载以及切换账号时，自动根据当前 `subjectId` + `effDirection` 调用 `getProgress(...)` 回填 `currentChapterId`，避免从其他页面返回 `/subject` 后上次勾选的章节进度丢失显示。
3. **删除本地账号时同步清理学习数据（`src/store/AppContext.tsx`）**：
   - 在 `deleteAccount(id)` 中同步移除 `studyStore[id]`，避免删除账号后 LocalStorage 留下无主数据。

---

## 二、第 3 阶段核心功能需求（模块 3：动态排课与学习概览联动）

### 2.1 数据契约微扩充与持久化（`src/types/study.ts`、`src/lib/storage.ts`、`src/store/AppContext.tsx`）
在保持现有类型向后兼容的前提下做最小扩充：
- `StudyTask` 可选补充字段：
  - `chapterTitle?: string`
  - `knowledgeName?: string`
  - `description?: string`（一句话具体学习建议，如“结合例题重做 3 道换元积分基础题”）
  - `masteryDeltaApplied?: number`（记录本次打卡是否已反哺过掌握度，确保反复勾选/取消勾选时对称加减，杜绝无限刷分）
- `StudyPlan` 可选补充字段：
  - `source?: 'deepseek' | 'demo'`（标注“DeepSeek 实时定制”或“本地智能排课演示”）
  - `strategyNote?: string`（一句话排课策略说明，解释如何分配“补已学薄弱点”与“顺延推进未学章节”）
  - `currentChapterTitle?: string`（排课时的已学进度基准）
- `AccountStudyData` 增加字段：
  - `plansByKey: Record<string, StudyPlan>`（按 `progressKey(subjectId, direction)` 存储每个学科/英语子方向最新课表；注意在 `createEmptyAccountStudyData()` 与 `loadStudyStore()` 读取旧数据时做 `plansByKey: data.plansByKey ?? {}` 向后兼容，绝不让老数据崩溃）。
- `AppContext` 新增方法：
  - `getStudyPlan(subjectId, direction?)`: 优先返回当前账号持久化的真实课表；若为游客模式且尚未亲自生成该学科课表，可兼容返回示范课表（或直接允许游客一键动态生成并持久化覆盖）；
  - `saveStudyPlan(plan)`: 按 `progressKey` 持久化当前账号的新课表；
  - `toggleStudyTask(subjectId, direction, taskId)`: 切换某条任务的 `completed` 状态，并执行**打卡反哺掌握度闭环联动**：
    - **若任务为 `review` 或 `practice` 且绑定了 `knowledgeId`**：
      - 从未完成 → 完成：给对应 `KnowledgeNode.masteryScore` 增加 `+5`（封顶 `95`），若提升后 `>= 60` 则将 `isWeak` 置为 `false`，更新 `lastPracticedAt`，并在任务上记录 `masteryDeltaApplied`；
      - 从完成 → 取消完成：按记录的 `masteryDeltaApplied` 对称回退（最低不低于 0，低于 60 恢复 `isWeak = true`），防止刷分。
    - **若任务为 `new_chapter` 且绑定了 `chapterId`**：
      - 当该章节下的 `new_chapter` 任务勾选完成时，若对应章节知识点尚未标记 `isLearned`，将其激活为 `isLearned = true`、初始掌握度 `60` 分（取消勾选时若仅因该打卡激活可对称回退或保持清晰可预期行为），让首页概览的“已学知识点数”与“整体掌握度”实时响应！

### 2.2 统一 AI 动态排课服务 + 本地确定性智能排课引擎（`src/services/aiClient.ts` + `src/lib/planner.ts`）
- **新增 `src/lib/planner.ts`（纯前端确定性智能排课引擎，零网络依赖）**：
  - 定义 `StudyPlanParams`：包含 `grade`、`gradeLabel`、`subjectId`、`subjectLabel`、`direction`、`directionLabel`、`totalDays`（3~30）、`dailyMinutes`（20~240）、`goal`（`pass` / `proficient` / `master`）、`currentChapterId`、`currentChapterTitle`、`learnedWeakNodes`（按 `masteryScore` 从低到高排序的已学薄弱知识点）、`unlearnedChapters`（当前进度之后待学的新章节列表）、`allChapters`；
  - 实现 `buildLocalStudyPlan(params, accountId): StudyPlan`：
    - 绝非写死静态数组，而是**真正根据用户的 `totalDays`、`dailyMinutes`、`goal`、已学薄弱点与未学章节动态编排每天任务**：
      - 前段天数（约前 35%~45%，视薄弱点数量动态调整）优先编排 `review`（复盘已学薄弱知识点，按掌握度由低到高）+ `practice`（薄弱点巩固练习）；
      - 中后段天数按章节先后顺序顺延编排 `new_chapter`（未学章节推进），每推进 1~2 章穿插 `practice`（阶段综合自测）；
      - 若用户已经学完全部章节（无未学章节），则按目标程度编排“薄弱点攻坚 + 全真章节综合冲刺”；
      - 每天任务总时长紧密贴合用户输入的 `dailyMinutes`（误差不超过 ±10 分钟），且每条任务带有具体的中文标题与一句话执行建议 `description`；
      - 自动生成精准的中文 `strategyNote`（例如：“已针对本科大二高数画像：前 3 天优先修补 4 个已学薄弱点，第 4~7 天顺延推进定积分至常微分方程，每日约 60 分钟”）。
- **在 `src/services/aiClient.ts` 新增 `generateStudyPlan(params, deepseek, accountId)`**：
  - 所有请求统一收口于 `aiClient.ts`，**禁止组件里散落 `fetch`**；
  - 当 `isModelConfigured(deepseek)` 为真时：构造结构化 Prompt 发给 DeepSeek，要求结合本/研年级、已学进度终点、薄弱知识点清单、未学章节清单、总天数、每日时长和目标程度，返回严格 JSON 格式的 `strategyNote` 与 `tasks` 数组（限定 `chapterId` 与 `knowledgeId` 必须来自传入清单）；
  - 复用 `extractJSON` 清洗解析，并对 `dayIndex`（`1..totalDays`）、`type`、`minutes`、`chapterId`/`knowledgeId` 做严格合法性校验；
  - 若 DeepSeek 未配置/未启用（含游客模式）、请求失败或返回结构不合规，**自动平滑降级调用 `buildLocalStudyPlan`**，标注 `source: 'demo'`，确保零报错、秒出高质量动态课表！

### 2.3 完整重构 `src/pages/DailyPlan.tsx`（定制排课 + 每日打卡 + 实时联动）
保持极简浅色高对比风格，兼顾桌面端与移动端可读性：
1. **顶部学科与子方向选择器**：
   - 支持切换 金融学 / 高等数学 / 英语；选英语时显示 `CET-4` / `CET-6` / `IELTS` 子方向切换器。
2. **当前学科画像摘要条**：
   - 一眼展示：本/研年级、当前已学进度（例如“已学至：第 4 章 不定积分”或“尚未摸底”）、已识别薄弱点数、剩余未学章节数；
   - 若该学科尚未做摸底，给出友好轻量提示（“尚未完成摸底，可先一键生成入门排课，或去摸底以精准针对薄弱点排课”）+ 跳转 `/subject` 链接，不阻断排课体验。
3. **排课参数定制卡片（支持折叠/展开“调整参数重新排课”）**：
   - **学习总天数**：快捷按钮（7 天 / 14 天 / 21 天 / 30 天）+ 自定义数字输入框（限制 3~30 天）；
   - **每日投入时长**：快捷按钮（30 / 60 / 90 / 120 分钟）+ 自定义数字输入框（限制 20~240 分钟）；
   - **目标掌握程度**：三档单选卡片（通过/及格、熟练掌握、精通/冲高分）；
   - **主操作按钮**：“生成专属每日课表”（点击时展示加载态；生成后自动收起定制表单并平滑展示新课表，显示来源徽章“DeepSeek 实时定制”或“智能演示排课”）。
4. **每日课表看板与交互打卡**：
   - **顶部统计与总进度条**：展示已完成任务数 / 总任务数、完成百分比进度条、总天数、每日目标分钟数、目标程度以及 `strategyNote` 排课策略说明；
   - **轻量筛选条**：支持“全部 / 仅看未完成 / 仅看复盘薄弱点 / 仅看推进新课”；
   - **按天任务卡片**：
     - 每天卡片显示“第 X 天”、当天总分钟数、当天完成状态（全部勾选后显示绿色“已完成”角标）；
     - 每条任务支持点击复选框直接打卡勾选/取消，勾选时有清晰删除线与完成反馈，并展示任务类型徽章（`复盘薄弱点` / `推进新课` / `专项练习`）、分钟数、关联知识点/章节名与一句 `description` 建议；
     - 当勾选任务触发掌握度提升时，在页面上方或卡片旁给出极简轻提示（如“已打卡，关联知识点掌握度 +5 分”），体现强闭环感！

### 2.4 升级 `src/pages/Overview.tsx`（首页概览接入课表进度联动）
- 在 `Overview.tsx`（薄弱知识点卡片附近）新增**“当前学习计划与今日打卡”**紧凑卡片：
  - 若当前学科（及英语子方向）已有课表：展示课表完成进度条（`已完成 / 总任务数`、`X%`）、排课策略摘要，以及最多 **3 条下一批待完成任务**（支持在首页直接点击复选框打卡，打卡后上方掌握度圆环与已学/薄弱统计**实时同步更新**！），右侧附“查看完整课表”链接跳转 `/plan`；
  - 若尚未生成课表：展示简洁空状态引导按钮“去定制专属课表”（跳转 `/plan`）。

---

## 三、本阶段自检与交接标准

1. **构建与静态检查**：运行 `npm run build`（`tsc -b && vite build`）和 `npm run lint`，零 error，新增代码零 warning。
2. **核心链路自测（必做）**：
   - **前置微修复查**：游客模式在 `/subject` 第 2 步切换“研究生 研一”可正常生效；回到 `/subject` 时上次已选章节进度自动回填；
   - **动态排课闭环**：先在 `/subject` 选高等数学并勾选到“第 4 章 不定积分”完成 5 题摸底 → 跳到 `/plan` 设定“10 天 / 每日 60 分钟 / 熟练掌握”生成课表 → 确认前几天包含已学薄弱点 `review`、中后段顺延推进第 5~9 章 `new_chapter`；
   - **打卡与掌握度实时联动**：勾选 2 条带 `knowledgeId` 的 `review` 任务 → 回到 `/overview` 确认掌握度圆环、薄弱点分数与首页课表进度条同步更新；再取消勾选确认分数对称回退不刷分；刷新浏览器确认课表与打卡状态持久保留；
   - **英语子方向与账号隔离**：切到英语 `IELTS` 生成课表，再新建本地账号确认数据互不串号；
   - **安全与排版红线**：全仓确认 0 硬编码 API Key、0 散落 `fetch`、0 `pdfjs-dist`、0 直角引号。
3. **报告与提交**：
   - 更新 `PROJECT_NOTES.md`（追加第 3 阶段开发记录、解决的问题与阶段勾选进度）；
   - 更新 `docs/collab/TRAE_REPORT.md`（记录本阶段改动、构建与自测结果、DeepSeek 排课与本地引擎降级说明）；
   - 复查无凭据泄露后 `git add`、`git commit`、`git push origin main`。
