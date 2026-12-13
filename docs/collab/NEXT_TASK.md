# V1.2.2 线上实测热修复单：金融学 AI 排课容错修复 + 路演通行码“无限次 / 不消耗额度”全站提示

> **触发来源**：2026-12-13 线上部署实测反馈（严守“只修不增”原则，仅精准修复以下两个实测问题）
> **基线提交**：`858505e`（V1.2.1 封板提交）
> **省积分建议（3500 积分预算）**：本次为小范围精准热修（涉及约 10 个文件、净改动 ~150 行），直接**新开干净 TRAE 会话 + 常规编程主力档或轻量强编码档**即可 1 次做完，暂不重打 122MB `.exe`（推送 `main` 后 Cloudflare Pages 自动生效）。
> **合规红线**：全仓 0 直角引号、0 硬编码 API Key、不引入新依赖、不新增计划外功能。

---

## 修复项 1：彻底根治金融学（及所有学科）AI 排课显示不成功（P0）

### 已定位的 4 处真实根因
1. **零薄弱点过严校验自杀（金融学必踩）**：金融学在 7 天示例档案（或新账号）下 `learnedWeakNodes` 为空 `[]`，但 `buildStudyPlanPrompt` 仍给出 `"type":"review"` 示例；只要模型返回 1 条 `review` 任务，`src/services/aiClient.ts` L910 立即 `throw new Error("第 X 条复盘任务未关联合法的薄弱知识点")`，直接作废整份课表并弹出“AI 排课未成功”。
2. **服务端代理 `maxTokens` 过小导致长课表 JSON 截断**：`functions/api/ai-proxy.ts` 与 `api/ai-proxy.ts` 将 `deepseek` 的 `maxTokens` 锁死在 `2048`，但 `generateStudyPlan` 期望最多 8192 tokens；7~30 天课表（尤其金融学长章节/知识点名）极易在 2048 处截断引发 JSON 解析失败。
3. **灵活课表参数未对齐**：开启“考试日期 / 15 分钟快刷 / 按星期分配时长（含 0 分钟休整日）”时，Prompt 与 `normalizeStudyTasks` 仍按旧 `totalDays` 和固定 `dailyMinutes ± 10` 校验，必然抛错失败。
4. **单条小偏差直接抛错，缺乏容错自愈**：AI 偶发把当天分钟数拆差 11 分钟、或给已学章节标 `new_chapter`、或填写非法 ID 时，直接整份抛错而不是平滑配平/降级为 `practice`。

### 具体修复要求
1. **放宽代理输出上限（`functions/api/ai-proxy.ts` 与 `api/ai-proxy.ts` 同步）**：
   - 将 `PROVIDERS.deepseek.maxTokens` 从 `2048` 提升至 `4096`；
   - `src/services/aiClient.ts` 中 `generateStudyPlan` 调用 `sendTextModel` 时传入 `maxTokens: 4096`。
2. **优化 `buildStudyPlanPrompt`（`src/services/aiClient.ts`）**：
   - 先用与 `buildLocalStudyPlan` 一致的规则计算真实 `effectiveTotalDays`（含 `examDate` 推算）及每日目标分钟数（含 `fastMode` 15 分钟、`weeklyMinutes` 星期映射与 0 分钟休整日）；
   - **当 `params.learnedWeakNodes.length === 0` 时**：Prompt 明确声明“当前无薄弱知识点，请不要输出 `review` 类型任务，全部安排 `new_chapter` 与 `practice`”，且 JSON 示例同步改用 `"type":"new_chapter"`；
   - 要求每条 `description` 控制在 25 字以内，超过 10 天时每天 1~2 条任务，避免超长截断；若开启 `weeklyMinutes` 且存在 0 分钟日，明确告知对应 `dayIndex` 为休息日无需排任务。
3. **将 `normalizeStudyTasks` 升级为智能容错自愈（`src/services/aiClient.ts`）**：
   - `type === 'review'` 但 `knowledge` 不在 `weakIds` 中 → **不抛错**，自动降级为 `type: 'practice'`（保留合法关联章节/知识点）；
   - `type === 'new_chapter'` 但 `chapter` 不在 `unlearnedIds` 中 → 若可通过 `knowledge.chapterId` 补齐则补齐，仍不属未学章节则自动降级为 `type: 'practice'`，**不抛错**；
   - 出现大纲之外的非法 `chapterId` / `knowledgeId` → 清空非法 ID 并降级为通用 `practice`，**不抛错**；
   - 当日时长配平与缺天兜底：对目标时长为 0 的休整日允许 0 条任务；对目标时长 > 0 的学习日，若 AI 任务总时长不等于目标时长，按比例平滑调整当天任务 `minutes`（每条至少 5 分钟）使总和严格等于当日目标；若个别学习日 AI 漏排，自动用本地排课补 1 条任务，不再因单天偏差作废整份 AI 课表；
   - 仅当返回为空数组或彻底无法解析 JSON 时才抛错并回退本地智能排课。
4. **`src/pages/DailyPlan.tsx` 同步收尾**：
   - 切换学科或切换英语子方向时，同步清空 `setPlanFallbackReason(null)` 与 `setGenerationError(null)`；
   - `handleGenerate` 中把 `fastMode`（15 分钟）与 `examDate` 推算出的实际 `totalDays` 同步传入 `params`，保证 AI 与本地引擎口径完全一致。

---

## 修复项 2：路演通行码解锁后，全站明确展示“无限次使用 / 不消耗公共 AI 额度”（P0）

### 已定位的 6 处遗漏点
当前仅桌面端顶栏显示“公共免费真 AI（通行码已解锁）”，但移动端顶栏写死 `余 X 次`、`QuotaCostHint` 仍显示 `预计消耗 1 次 · 今日余 8 次`、`AiTutorDrawer` 仍显示 `本次发问消耗 1 次`，且 4 处操作成功提示仍写“本次消耗 1 次免费体验额度”。

### 具体修复要求
1. **`src/lib/publicQuota.ts`（`AiRunSource` 与 `useAiRunSource`）**：
   - 在 `AiRunSource` 返回对象中新增 `passcodeUnlocked: boolean`；
   - 当 `textMode === 'public' && quota.passcodeUnlocked` 时：
     - `label` 改为：**`通行码已解锁 · 无限次使用`**；
     - `detail` 改为：**`已通过路演通行码解锁，接下来的所有 AI 功能均无限次使用，不消耗公共免费额度。`**。
2. **`src/components/layout/TopBar.tsx`（`AiSourceBadge`）**：
   - 桌面端直接显示 `source.label`（即 `通行码已解锁 · 无限次使用`）；当 `source.passcodeUnlocked` 为真时徽章使用更正向醒目的样式（如 `bg-accent-soft text-accent` 或 `bg-success-soft text-success`）；
   - **修复移动端写死余量 Bug（L40）**：`source.mode === 'public' ? (source.passcodeUnlocked ? '无限次' : '余 ' + source.remaining + ' 次') : ...`。
3. **`src/components/QuotaHint.tsx`**：
   - `QuotaCostHint`：新增优先判断 `if (quota.passcodeUnlocked)`，展示清晰绿/靛蓝提示：**`通行码已解锁 · 无限次使用（不消耗公共额度）`**（识图按钮旁同样明确提示不消耗公共额度），彻底替换掉“预计消耗 1 次 · 今日余 X 次”；
   - `QuotaExhaustedBanner`：加上 `if (quota.passcodeUnlocked) return null`，解锁态绝不出现额度耗尽横幅。
4. **`src/components/AiTutorDrawer.tsx`（L270）**：
   - 当 `quota.passcodeUnlocked` 为真时，显示 **`通行码已解锁 · 无限次对话（不消耗公共额度）`**，不再显示“本次发问消耗 1 次”。
5. **同步 4 处成功提示文案与设置页说明**：
   - `src/pages/DailyPlan.tsx`（L176）、`src/pages/Mistakes.tsx`（L461）、`src/pages/SubjectDiagnostic.tsx`（L884）、`src/store/AppContext.tsx`（L939）：判断 `getPublicQuotaSnapshot().passcodeUnlocked`，解锁时将“（本次消耗 1 次免费体验额度）”统一改为 **`（通行码已解锁 · 不消耗公共额度）`**；
   - `src/pages/Settings.tsx`（L375）：识图说明在 `quota.passcodeUnlocked` 为真时同步改为“通行码已解锁，文本与识图均无限次使用，不消耗公共额度。”。

---

## 自检与交接标准

1. `tsc -b` 0 error、`oxlint` 0 error & 0 warning、`vite build` 无 >500 kB 告警；
2. 编写临时回归校验脚本（跑完删除）验证并记录到 `docs/collab/TRAE_REPORT.md`：
   - 金融学 `learnedWeakNodes = []` 时，AI 返回含 `review` 或轻微时长偏差（如 50 分钟）或非法 ID 的任务 JSON，`normalizeStudyTasks` 自动自愈不抛错且每日时长严格配平；
   - `weeklyMinutes` 含 0 分钟休整日 + `fastMode` 15 分钟 + `examDate` 10 天均正常通过校验；
   - `passcodeUnlocked = true` 时，`useAiRunSource` / `QuotaCostHint` / `TopBar` / `AiTutorDrawer` 均明确呈现“无限次使用 / 不消耗公共额度”，绝不出现“消耗 1 次”或“余 8 次”。
3. 全仓 0 直角引号、0 硬编码 Key、未重打 `.exe`；更新 `docs/collab/TRAE_REPORT.md` 与 `PROJECT_NOTES.md`，提交 commit（如 `fix(v1.2.2): harden finance study plan normalization and show unlimited passcode hints`）并 `git push origin main`。
