# V1.2.2 全学科稳定性与通行码体验热修复单

> **触发来源**：2026-12-13 线上部署实测（金融学课表生成不成功 + 路演通行码解锁后提示未体现无限次/不扣额度），并经全仓只读复查发现同源隐患遍布高等数学、金融学、英语（CET-4 / CET-6 / IELTS）全部 6 条 AI 生成链路。
> **基线提交**：`858505e`（V1.2.1 封板提交）
> **核心原则**：严守“只修不增”，不针对单一学科打补丁，而是把容错自愈与防截断修复**统一应用到全部 3 大学科（含英语 3 个子方向）与全部 AI 生成链路**。
> **省积分建议（3500 积分预算）**：本次均为聚焦型工程修复（核心改动集中在 `ai-proxy.ts`、`aiClient.ts`、`planner.ts`、`DailyPlan.tsx` 及通行码提示组件），建议**新开干净 TRAE 会话 + 主力强编程档模型**一次性全链路修稳，暂不重打 122MB `.exe`。
> **合规红线**：全仓 0 直角引号、0 硬编码 API Key、不新增第三方依赖、不新增计划外功能。

---

## 修复项 1：全学科全链路 AI 排课与出题容错自愈（覆盖高数 / 金融 / 英语 CET-4 & CET-6 & IELTS）

### 1.1 服务端代理防截断升级（`functions/api/ai-proxy.ts` 与 `api/ai-proxy.ts` 同步）
- 当前双端代理把 `PROVIDERS.deepseek.maxTokens` 锁死在 `2048`，而前端的排课（8192）、考考我（4096）、课堂总结（4096）均超出此上限，导致三大学科的长课表、复杂数学公式题、长课堂笔记在 2048 token 处被拦腰截断、JSON 断裂报错。
- **修复**：
  - 将 `functions/api/ai-proxy.ts` 与 `api/ai-proxy.ts` 中 `PROVIDERS.deepseek.maxTokens` 统一提升至 **`4096`**；
  - `src/services/aiClient.ts` 中 `generateStudyPlan` 传入 `maxTokens: 4096`，`generateDiagnosticQuiz` 从 `2048` 提升至 `3072`（高数带大量数学公式的 5 道摸底题不再截断）。

### 1.2 全学科 AI 动态排课通用自愈（`src/services/aiClient.ts` + `src/lib/planner.ts` + `src/pages/DailyPlan.tsx`）
不写任何金融学特判，统一对高等数学、金融学、英语（四级/六级/雅思）全部生效：
1. **统一计算排课有效参数（抽共用辅助函数，与 `buildLocalStudyPlan` 同源）**：
   - `effectiveTotalDays`：若填写了 `examDate` 则按 `examDate` 推算（1~30 天），否则按 `totalDays`；
   - `minutesForDay(day, params)`：`fastMode` 统一为 15 分钟，`weeklyMinutes` 按实际星期映射（允许 0 分钟休整日；若用户误把 7 天全设为 0，则在 `DailyPlan.tsx` 校验拦截或自动保底至少 1 天非 0，绝不产出空课表）；
   - `DailyPlan.tsx` 中 `handleGenerate` 直接同步传入与本地引擎一致的 `totalDays` 与 `dailyMinutes`，且切换学科（高数/金融/英语）或英语子方向（CET-4/CET-6/IELTS）时，同步清空 `setPlanFallbackReason(null)` 与 `setGenerationError(null)`。
2. **优化 `buildStudyPlanPrompt`（适配任意学科零薄弱点 / 全已学 / 灵活时长）**：
   - 当 `params.learnedWeakNodes.length === 0` 时（例如金融学、英语或新建个人账号尚未产生薄弱点），明确声明“当前无薄弱知识点，禁止输出 `type: "review"`，全部安排 `new_chapter` 与 `practice`”，且 JSON 示例同步改用 `"type":"new_chapter"`；
   - 当 `params.unlearnedChapters.length === 0` 时（例如已全部学完），明确声明“已无未学章节，禁止输出 `type: "new_chapter"`，全部安排 `review` 与 `practice`”；
   - 若存在 `weeklyMinutes` 为 0 的休整日，列出对应 `dayIndex` 并说明无需排任务；要求每条 `description` ≤ 25 字，超过 10 天时每天 1~2 条任务防超长截断。
3. **升级 `normalizeStudyTasks` 为全学科容错自愈（不再因单条微偏差一刀砍死整份课表）**：
   - `type === 'review'` 但 `knowledge` 不在 `weakIds` 中 → 自动降级为 `type: 'practice'`（保留合法章节/知识点），**不抛错**；
   - `type === 'new_chapter'` 但 `chapter` 不在 `unlearnedIds` 中 → 若可通过 `knowledge.chapterId` 补齐且属于未学章节则补齐，否则自动降级为 `type: 'practice'`，**不抛错**；
   - `chapterId` / `knowledgeId` 不在大纲内或二者不匹配 → 优先按名称匹配或以 `knowledge.chapterId` 纠偏，无法匹配时清空非法 ID 并降级为通用 `practice`，**不抛错**；
   - **每日时长自动配平 + 缺天局部兜底**：
     - 对目标时长 `=== 0` 的休整日，过滤掉误排任务并允许 0 任务；
     - 对目标时长 `> 0` 的学习日，若 AI 任务总时长不等于当日目标时长，按比例平滑缩放各任务 `minutes`（每条至少 5 分钟）使之和严格等于当日目标；
     - 若个别学习日 AI 漏排，仅针对漏排那天调用本地规则补 1 条任务；
   - 仅当返回为空数组或彻底无法解析 JSON 时才抛错并回退本地智能排课。

### 1.3 全学科其余 4 条 AI 生成链路同源隐患一并清零（`src/services/aiClient.ts`）
排查发现以下 4 处同源过严校验同样会影响高数、金融、英语全部学科，本轮一并修彻底：
1. **选择题字母答案兼容（影响摸底 `normalizeRawQuestion` 与考考我 `normalizeAdaptiveQuestion`）**：
   - 抽取共用函数 `parseChoiceAnswerIndex(rawAnswer, options)`：同时兼容数字 `0..N-1`、数字字符串 `"0".."3"`、选项字母 `"A".."H"`（含 `"A."` / `"B "` / `"选项C"` 前缀，大小写不敏感）以及选项文本匹配（去前缀/去空白），彻底解决高数/金融/英语出题时模型习惯返回 `"answer": "B"` 导致整题被误判丢弃的隐患。
2. **考考我目标知识点模糊容错（`normalizeAdaptiveQuestion` L1379~1382）**：
   - 模型在英语（如 `english-cet4-c1-k1`）、金融、高数出题时偶发把 `knowledgeId` 少写前缀或中文名微偏；改为按精确 `id` → 精确 `name` → 去空白包含模糊匹配 → 保底轮询映射 `params.targets[index % params.targets.length]`，绝不因 ID 轻微格式差异弃题。
3. **摸底与考考我“缺 1 题不整组作废”局部补全（`generateDiagnosticQuiz` L809 与 `generateAdaptiveQuiz` L1470）**：
   - 若 AI 已成功生成至少 3 道有效摸底题（或考考我至少生成 1 道有效题），不再把已生成的全部高质量真题扔掉回退演示题库，而是保留全部合法 AI 真题，仅用同范围同难度的本地示范题补齐所缺的 1~2 道（保持总题量与题型配额严格满足要求）。
4. **错题识图与课堂总结宽容校验（`analyzeMistakeImage` L1095 与 `summarizeLectureText` L1248）**：
   - `analyzeMistakeImage`：视觉模型成功返回 `recognizedLatex`、`errorDiagnosis`、`standardSolution`，仅 `knowledgeIds` 未命中精确 ID 时，优先按知识点中文名模糊匹配，仍未命中则保底关联 `params.knowledgeOptions[0].id`（用户可在错题本调整），不再直接作废整次真实识图；
   - `summarizeLectureText`：只要 `outline.length >= 1` 即放行，`title` 缺失自动用 `params.source || '课堂精要总结'` 保底，`highFreqPoints` 为空自动截取 `outline` 前 3 条精炼生成，避免短课堂笔记总结报错回退。

---

## 修复项 2：路演通行码解锁后，全站明确展示“无限次使用 / 不消耗公共 AI 额度”（P0）

1. **`src/lib/publicQuota.ts`（`AiRunSource` 与 `useAiRunSource`）**：
   - 在 `AiRunSource` 返回对象中新增 `passcodeUnlocked: boolean`；
   - 当 `textMode === 'public' && quota.passcodeUnlocked` 时：
     - `label` 改为：**`通行码已解锁 · 无限次使用`**；
     - `detail` 改为：**`已通过路演通行码解锁，接下来的所有 AI 功能均无限次使用，不消耗公共免费额度。`**。
2. **`src/components/layout/TopBar.tsx`（`AiSourceBadge`）**：
   - 桌面端直接显示 `source.label`（`通行码已解锁 · 无限次使用`），且 `source.passcodeUnlocked` 时采用更正向醒目的样式（如 `bg-success-soft text-success` 或 `bg-accent-soft text-accent`）；
   - **修复移动端写死余量 Bug（L40）**：`source.mode === 'public' ? (source.passcodeUnlocked ? '无限次' : '余 ' + source.remaining + ' 次') : ...`。
3. **`src/components/QuotaHint.tsx`**：
   - `QuotaCostHint`：优先判断 `if (quota.passcodeUnlocked)`，返回清晰正面提示 **`通行码已解锁 · 无限次使用（不消耗公共额度）`**（文本与识图按钮旁均适用），彻底替换掉“预计消耗 1 次 · 今日余 8 次”；
   - `QuotaExhaustedBanner`：新增 `if (quota.passcodeUnlocked) return null`，解锁态绝不弹出额度用尽条。
4. **`src/components/AiTutorDrawer.tsx`（L270）**：
   - 当 `quota.passcodeUnlocked` 为真时，显示 **`通行码已解锁 · 无限次对话（不消耗公共额度）`**，不再显示“本次发问消耗 1 次”。
5. **同步 4 处成功提示文案与设置页说明**：
   - `src/pages/DailyPlan.tsx`（L176）、`src/pages/Mistakes.tsx`（L461）、`src/pages/SubjectDiagnostic.tsx`（L884）、`src/store/AppContext.tsx`（L939）：判断 `getPublicQuotaSnapshot().passcodeUnlocked`，解锁时将“（本次消耗 1 次免费体验额度）”统一改为 **`（通行码已解锁 · 不消耗公共额度）`**；
   - `src/pages/Settings.tsx`（L375）：识图说明在 `quota.passcodeUnlocked` 为真时同步改为“通行码已解锁，文本与识图均无限次使用，不消耗公共额度。”。

---

## 自检与交接标准

1. `tsc -b` 0 error、`oxlint` 0 error & 0 warning、`vite build` 无 >500 kB 告警；
2. 编写临时回归校验脚本（跑完删除）验证以下跨学科场景，并把断言结果写入 `docs/collab/TRAE_REPORT.md`：
   - **金融学（零薄弱点）**、**高等数学（有薄弱点 + 考试倒计时 + 星期休整日）**、**英语 CET-4 / CET-6 / IELTS（带 `direction` + 15 分钟快刷）** 5 种配置：当模型输出 `review` 误标、非法 ID、时长差 15 分钟、漏排 1 天时，`normalizeStudyTasks` 全部自动自愈成功且每日时长严格对齐；
   - `parseChoiceAnswerIndex` 正确解析 `0`、`"1"`、`"B"`、`"c."`、`"选项D"` 及选项文本；
   - 考考我/摸底少 1 题局部补全、错题识图模糊匹配知识点、短课堂笔记 1 条大纲均不整组作废；
   - `passcodeUnlocked = true` 时，顶栏桌面/移动端、`QuotaCostHint`、`AiTutorDrawer` 与操作成功文案全部显示“无限次使用 / 不消耗公共额度”，绝不出现“消耗 1 次”或“余 8 次”。
3. 全仓严格 0 直角引号、0 硬编码 Key、未重打 `.exe`；更新 `docs/collab/TRAE_REPORT.md` 与 `PROJECT_NOTES.md`，提交清晰 commit（如 `fix(v1.2.2): harden all-subject ai resilience and unlimited passcode ux`）并 `git push origin main`。
