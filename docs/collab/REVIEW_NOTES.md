# V1.1 阶段只读代码审查记录（REVIEW_NOTES）

- 审查时间：2026-12-13
- 审查对象：`e79e04f`（`feat(v1.1): 五态无约分掌握度、全场景防丢题与幂等计分、四态首页与专注答题`）
- 审查方式：只读核对 `docs/collab/TRAE_REPORT.md`、`src/lib/mastery.ts`、`src/lib/diagnostic.ts`、`src/lib/snapshot.ts`、`src/lib/storage.ts`、`src/store/AppContext.tsx`、`src/components/layout/AppLayout.tsx`、`src/data/demo.ts`、`src/index.css` 及各业务页面，并执行全仓合规与文案扫描。
- 总体结论：**验收通过（高质量交付，无阻塞问题；发现 5 处轻量微瑕疵，列入 V1.2 前置微修复项顺手清零）**。

---

## 一、通过项核验

1. **基线备份与范围纪律**：远端标签 `v1.0-stable` 已正确指向 `b4ad4b8`；未提前越界实现 V1.2 / V1.2.1 功能；未做全局深色模式；未引入 `pdfjs-dist`；未重打安装包。
2. **五态无约分证据驱动掌握度模型**：`src/lib/mastery.ts` 完整实现质量分表（78/90/98、66/76.5/83、15/20/30）、0.78 近因衰减、窗口 8、五态硬门槛、`isStableMastered` 跨天徽章、`computeReviewUrgency` 独立紧迫度、`computeOverallMastery` 仅统计有效结论；`src/lib/diagnostic.ts` 已彻底删除“未抽中按正确率估算 50~80 分”逻辑；26 项边界断言实测通过。
3. **全场景防丢题与幂等计分**：`AppContext.tsx` 托管后台出题与摸底请求并含题目结构校验；`storage.ts` 按 `accountId + subjectKey` 隔离保存草稿与 `PendingAIJob`，重启自动调用 `recoverInterruptedJobs()`；手写图走 IndexedDB `mediaDb.ts`（`HandwritingPad` 同步支持 `initialImage` 还原）；`recordAttempt` 双层 `attemptId` 幂等去重；放弃/重出具备二次确认；最近 10 组历史练习支持离线零额度回看；`snapshot.ts` 已同步 `attempts` 与 `quizHistory` 且严守 API Key 零上云。
4. **首页四态、排版去黑话与专注答题**：首页移除公式预览卡与重复问候，按真实数据切换四态主任务卡；字号与 `--color-text-muted / subtle` 深化到位并加入三学科克制辅色；`AppLayout.tsx` 正确对 `<main>` 绑定 ref 实现切页回顶并在离开 `/quiz` 时自动退出专注模式；错题灯箱支持按钮与滚轮缩放；专注答题模式含暖米白护眼纸底（`#FAF8F3`）。
5. **工程质量与安全红线**：`tsc -b` 0 error、`oxlint` 0 error & 0 warning、`vite build` 无 >500 kB 告警（最大 chunk 325.78 kB）；全仓 0 直角引号、0 硬编码 API Key。

---

## 二、发现的 5 处轻量微瑕疵（纳入 V1.2 前置微修复项）

1. **`src/lib/mastery.ts`（L266~272）**：`recomputeKnowledgeNodes` 中 `const nextReviewAt = node.nextReviewAt ?? (...)` 在节点已有过期旧 `nextReviewAt` 时，即使学生刚完成新复习作答也不会刷新 `nextReviewAt`，导致 `computeReviewUrgency` 仍可能判为 `urgent`。应改为有有效作答证据时，始终依据最新 `lastActivityAt + reviewIntervalDays(evaluation.level)` 刷新 `nextReviewAt`（若外部传入更晚的未来计划日期再取更晚者）。
2. **`src/store/AppContext.tsx`（L530）与 `src/data/demo.ts`**：
   - `recordAttempt` 的 `setStudyStore` 分支中，若 `current.knowledgeByKey[key]` 已存在，需同样将 `attempt.knowledgeId` 标为 `isLearned: true`；
   - 游客模式下 `getDemoMastery` 生成的演示证据未持久化进 `studyStore['guest'].attempts`，游客答 1 题可能导致原本演示的熟练节点证据骤降回 1。建议在 `src/data/demo.ts` 导出 `getDemoAttempts`，游客首次写入该学科作答时自动合并演示证据作为基线。
3. **`src/lib/mastery.ts`（L139~144）**：`evaluating` 分支内 `if (lastTwoWrong)` 因 `isWeak` 优先级更高而不可达；建议改为当 `evidenceCount === 1 && !sortedDesc[0].correct` 时给出温和依据“初测遇阻（已测 1/3 次），建议再练 1 题确认”。
4. **两处残留旧技术文案**：`src/pages/DailyPlan.tsx` L262 仍提及“设置与模型配置”“Base URL、API Key”，`src/pages/QuizMe.tsx` L416 仍提及“已填 Key”，改为面向学生的“AI 服务设置 / 个人 AI 服务”。
5. **`src/pages/Settings.tsx`（L550）**：在折叠的“高级设置”标题旁补充一句轻提示“普通学习无需修改”，进一步降低普通大学生认知负担。
