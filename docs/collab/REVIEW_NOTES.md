# V1.2 阶段只读代码审查记录（REVIEW_NOTES）

- 审查时间：2026-12-13
- 审查对象：`b6aab7f`（`feat(v1.2): 知识掌握地图 + 精确进度 + AI 分层引导 + 错因分类再练 + 间隔复习与灵活课表`）
- 审查方式：只读核对 `docs/collab/TRAE_REPORT.md`、全部 5 个新增模块（`KnowledgeMap.tsx`、`AiTutorDrawer.tsx`、`errorTypes.ts`、`learnerProfile.ts`、`growth.ts`）以及相关页面与 `aiClient.ts`，同步巡检 `functions/api/ai-proxy.ts` 与 `docs/supabase_schema.sql`。
- 总体结论：**验收通过（核心差异化能力完整成型，无阻塞缺陷；4 处轻量微抛光纳入 V1.2.1 前置顺手完成）**。

---

## 一、通过项核验

1. **V1.1 的 5 处前置微修复全部清零**：
   - `src/lib/mastery.ts` 已在有新有效作答时按最新 `lastActivityAt + reviewIntervalDays` 刷新 `nextReviewAt`，并为 1 题答错补齐“初测遇阻（已测 1/3 次），建议再练 1 题确认”；
   - `src/store/AppContext.tsx` + `src/data/demo.ts` 已导出 `getDemoAttempts` 做游客基线并统一补标 `isLearned: true`；
   - `DailyPlan.tsx` 与 `QuizMe.tsx` 两处残留旧技术文案已清理；`Settings.tsx` 已在“高级设置”旁补上“普通学习无需修改”。
2. **V1.2 五大核心模块全部达标**：
   - **个人轻量知识掌握地图**：`src/components/KnowledgeMap.tsx` 无重型图谱依赖，五态着色 + 抽屉详情 + 一键跳转 `/quiz?target=<kid>` 专项练习，已挂载至 `Overview` 与 `SubjectDiagnostic`；
   - **知识点级精确进度与“老师今天讲到这里”**：`LearningProgress.learnedKnowledgeIds` 与 `resolveLearnedKnowledgeIds` 成为统一真相源，兼容旧 `currentChapterId`，防超纲；
   - **跨题学习特征摘要 + AI 三层引导**：`learnerProfile.ts` + `AiTutorDrawer.tsx`（含 `key` 防串题、提交前可用“提示我/引导我”并联动 `usedHint` 0.85 系数、限 6 轮、连续 2 次失败切换离线拆解兜底）；
   - **6 大错因分类与针对性再练**：`errorTypes.ts` + `updateMistakeErrorType` 手改确认 + `generateTargetedFollowUpQuestion` 针对错因变式题闭环；
   - **间隔复习 + 灵活课表 + 讲义出题 + 正向成长**：支持考试倒计时（AI 排课分支已补齐 `examDate/weeklyMinutes`）、星期差异时长、15 分钟快刷、未完任务顺延与 `growth.ts` 真实成长指标。
3. **工程质量与安全红线**：`tsc -b` 0 error、`oxlint` 0 error & 0 warning（54 文件）、`vite build` 无 >500 kB 告警（最大 367.30 kB）；未新增任何第三方 npm 依赖；0 硬编码 Key；无 `pdfjs-dist`；未越界提前开发 V1.2.1 功能。

---

## 二、发现的 4 处轻量微抛光（纳入 V1.2.1 第 0.2 节顺手收尾）

1. **`docs/collab/TRAE_REPORT.md`（L576）**：文字说明“0 直角引号”后顺手附带了 4 个直角引号示例符号，需删除示例符号以保持全仓严格 0 直角引号。
2. **`src/pages/Mistakes.tsx`（L1113 与 L1161）**：当前“出 3 题”按钮仅放在历史课堂总结行末且为纯图标 `<Wand2>`，建议在刚提炼出的课堂总结卡片底部新增显式文字按钮“根据本节讲义出 3 道巩固题 →”，并给历史行按钮加上清晰文字标签“出 3 题”，未关联章节时也可直接调用 `generateLectureQuiz` 按大纲与公式出题。
3. **`src/components/AiTutorDrawer.tsx`**：顶栏可补充一行紧凑胶囊展示当前已注入的 `learnerTags`（如“AI 已参考你的学习档案：…”），并在提交后提供“没看懂 / 换种讲法”快捷追问芯片一键发送。
4. **到期复习零额度标识强化**：确认 `Overview.tsx` 到期复习跳转至 `/quiz` 优先复用历史题时，页面顶部醒目标注“复用历史题 · 不消耗 AI 额度”，方便学生与评委直观感知省额度设计。

---

## 三、为 V1.2.1 预先确认的 2 处底层实情

1. **`functions/api/ai-proxy.ts`（L354~420）**：当前采用“先计数再请求，上游失败或超时不退还额度”，V1.2.1 需同步在 `functions/api/ai-proxy.ts` 与 `api/ai-proxy.ts` 改为“上游异常/超时自动回滚计数，仅成功返回有效内容才正式扣减”。
2. **`docs/supabase_schema.sql`（L1~23）**：尚未写入 `authenticated` 角色表级 `GRANT` 与幂等 `drop policy if exists` 语句，V1.2.1 需补齐与线上生产库一致的安全授权脚本。
