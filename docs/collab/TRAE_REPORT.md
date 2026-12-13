# TRAE 阶段工作报告

> 项目：StudyFlow AI（极简 AI 学习助手）· 2026 TRAE AI 全国大学生创造力大赛
> 阶段：模块 3（动态排课 + 每日打卡反哺掌握度 + 学习概览联动）
> 日期：2026-12-13

---

## 一、阶段目标与范围

依据 `AGENTS.md` 与 `docs/collab/NEXT_TASK.md`，本阶段完成：

1. 3 项前置微修：游客调研年级可切换、当前学科进度自动回填、删除账号同步清理学习数据。
2. 动态排课数据契约与按账号、学科 / 英语子方向隔离的课表持久化。
3. DeepSeek 实时排课与本地确定性智能排课降级引擎。
4. 每日课表参数定制、任务筛选、打卡、掌握度对称回退及新课已学状态联动。
5. 首页课表进度、策略摘要与下一批待办任务联动。

严格未进入模块 4~6，未引入外部知识库、PDF 解析或新 npm 依赖。

---

## 二、完成情况

### 2.1 前置微修（3 项，全部完成）

| 项目 | 位置 | 处理结果 |
| --- | --- | --- |
| 游客年级切换 | `src/pages/SubjectDiagnostic.tsx` | 新增局部 `surveyGrade`；游客只影响本次出题与报告，个人账号同步账号资料 |
| 进度自动回填 | `SubjectDiagnostic.tsx`、`src/App.tsx` | 初始化和账号切换按当前学科 / 子方向回填；章节点选立即保存，离开再返回也不丢失 |
| 删除账号清理数据 | `src/store/AppContext.tsx` | 删除账号档案时同步移除 `studyStore[id]`，不保留无主学习数据 |

### 2.2 数据契约与持久化（完成）

- `src/types/study.ts`
  - `StudyTask` 增加 `chapterTitle / knowledgeName / description / masteryDeltaApplied`。
  - `StudyPlan` 增加 `source / strategyNote / currentChapterTitle`。
  - `AccountStudyData` 增加 `plansByKey`，按 `progressKey` 存储最新课表。
- `src/lib/storage.ts`
  - 读取旧数据时逐账号补齐 `plansByKey: {}`，兼容第 2 阶段 LocalStorage 数据。
- `src/store/AppContext.tsx`
  - 新增 `getStudyPlan / saveStudyPlan / toggleStudyTask`。
  - 游客未生成课表时提供示例课表；首次打卡即转为当前账号持久化数据。

### 2.3 本地智能排课与 DeepSeek 服务（完成）

- 新增 `src/lib/planner.ts`：
  - 支持 3~30 天、每日 20~240 分钟、通过 / 熟练 / 精通三档目标。
  - 已学薄弱点按掌握度升序进入前段复盘；未学章节按大纲顺序进入中后段新课任务。
  - 每推进 1~2 章穿插阶段自测；全部学完后转为薄弱点攻坚与章节综合冲刺。
  - 每条任务包含中文标题、关联章节 / 知识点、分钟数和具体执行建议。
  - 每天任务分钟数之和严格等于用户输入，不是静态示例数组。
- `src/services/aiClient.ts` 新增 `generateStudyPlan`：
  - Prompt 传入年级、进度、目标、薄弱点、未学章节和完整可用 ID 清单。
  - 复用 JSON 提取，严格校验 `dayIndex / type / minutes / chapterId / knowledgeId`、章节与知识点匹配、复习和新课范围，以及逐日总分钟数。
  - 未配置 / 未启用、请求失败、解析失败或结构不合规时自动调用本地引擎并标记 `source: 'demo'`。
  - 所有网络请求仍收口在 `aiClient.ts`。

### 2.4 打卡反哺掌握度闭环（完成）

- `review / practice` 且绑定知识点：
  - 未完成到完成：最高增加 5 分，95 分封顶，更新最近练习时间并记录实际加分。
  - 完成到取消：按 `masteryDeltaApplied` 对称回退，最低 0 分，重新计算薄弱状态，杜绝反复刷分。
- `new_chapter` 且绑定章节：
  - 完成时将章节内尚未激活的知识点设为已学，初始掌握度 60 分。
  - 取消打卡保留已激活的学习事实，页面提示行为明确。
- 个人账号未摸底直接生成入门课表时，也能从内置大纲初始化节点并完成新课联动。

### 2.5 页面重构与首页联动（完成）

- `src/pages/DailyPlan.tsx`
  - 三大学科与英语 CET-4 / CET-6 / IELTS 切换。
  - 年级、当前进度、薄弱点数、剩余章节数摘要；未摸底不阻断入门排课。
  - 天数、每日分钟、目标程度快捷选择与自定义输入；参数卡片可折叠。
  - 来源徽章、策略说明、总进度条、全部 / 未完成 / 复盘 / 新课筛选。
  - 按天展示分钟与完成状态，任务支持勾选、取消和掌握度变化轻提示。
- `src/pages/Overview.tsx`
  - 新增“当前学习计划与今日打卡”卡片。
  - 显示完成进度、策略摘要和最多 3 条下一批待办；可直接在首页打卡。
  - 打卡后知识点分数、薄弱列表、已学统计与课表进度使用同一状态源实时刷新。
- `src/data/demo.ts`
  - 示例课表支持英语子方向。
  - 示例任务 ID 改为确定性值，修复每次渲染生成随机 ID 导致打卡无法命中的问题。

---

## 三、自检与浏览器实测

### 3.1 构建与静态检查

- `npm run build`：TypeScript 编译与 Vite 生产构建通过，零错误；仅有 KaTeX 相关 chunk 大于 500 kB 的非阻塞提示。
- `npm run lint`：0 error；当前 2 条 warning 分别为既有 `Settings.tsx` 状态同步提示和 `AppContext.tsx` Fast Refresh 提示，本阶段新增代码零 warning。
- 控制台：浏览器自测过程中无 error / warning 级致命报错。

### 3.2 动态排课与打卡实测

- 游客高等数学生成 10 天 / 每日 60 分钟 / 熟练掌握课表，共 21 项任务。
- 第 1~10 天逐天核对，每天任务分钟数之和均为 60；包含复盘、专项练习和新课推进。
- 第 1 天“函数极限”复盘任务：
  - 打卡后复选框与总进度即时更新，进度由 0/21（0%）变为 1/21（5%）。
  - LocalStorage 记录 `completed: true`、`masteryDeltaApplied: 5`。
  - 知识点掌握度由 36 变为 41，首页薄弱 Top 5 同步更新。
  - 取消后任务进度和知识点分数对称回退；刷新后 10 天课表与打卡状态保留。
- 首页整体掌握度在单次加 5 分前后均显示 63：该值是 43 个已学知识点的四舍五入均值，单点增加 5 分对均值贡献约 0.12 分，整数不变属于正常结果；单点分数与 Top 5 已确认实时联动。

### 3.3 微修、英语与账号隔离实测

- 游客在第 2 步可切换“研究生 研一”，下拉值与选项状态正确。
- 高数点选第 4 章后，第 1~4 章显示已学，第 5~9 章显示未学；离开 `/subject` 再返回仍自动回填。
- 英语 IELTS 课表正确展示词汇与语法、听力、阅读、写作、口语等 IELTS 专属章节。
- 新建本地账号后看不到游客课表与掌握度，切回游客后原课表保留；`studyflow_study_data_v1` 以 accountId 顶层分桶。
- 本机未使用真实 DeepSeek Key，因此未进行真实排课扣费联调；未配置 Key 的本地降级链路已实测。

### 3.4 安全与排版复查

- `fetch(` 全仓 src 检索仅命中 `src/services/aiClient.ts` 的统一 `safeFetch`。
- 未发现硬编码 API Key。
- 未引入 `pdfjs-dist` 或其他 PDF 解析依赖。
- 直角引号检索为 0。
- 本阶段未新增第三方 npm 包或外部素材。

---

## 四、主要改动文件

- `src/App.tsx`
- `src/types/study.ts`
- `src/lib/storage.ts`
- `src/lib/planner.ts`（新增）
- `src/services/aiClient.ts`
- `src/store/AppContext.tsx`
- `src/data/demo.ts`
- `src/pages/SubjectDiagnostic.tsx`
- `src/pages/DailyPlan.tsx`
- `src/pages/Overview.tsx`
- `PROJECT_NOTES.md`
- `docs/collab/TRAE_REPORT.md`

---

## 五、给 Reviewer 的复核建议

1. 配置有效 DeepSeek Key 后分别生成 7 天与 14 天课表，确认来源徽章切换为“DeepSeek 实时定制”，并检查模型返回任务的 ID 和逐日分钟校验。
2. 在个人账号未摸底状态生成入门课表，完成新课任务，确认首页已学知识点数增加；取消新课打卡时已学状态按约定保留。
3. 连续完成再取消同一复盘任务，核对 `masteryDeltaApplied` 和知识点分数始终对称，不会无限刷分。
4. 切换英语三个子方向和两个本地账号，确认 `plansByKey` 键分别为 `english:cet4 / english:cet6 / english:ielts`，数据互不串号。
5. 模块 6 打包前再处理 KaTeX chunk 拆包与既有 lint warning，本阶段未做无关重构。

---

## 六、本次未做（严格遵守阶段边界）

- 未实现错题图片分析、课堂总结、出题考考我或手写画板。
- 未集成 PWA、Electron 或安装包构建。
- 未新增外部知识库、PDF 导入、真实 API Key 或任何重量级依赖。
