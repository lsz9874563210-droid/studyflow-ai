# V1.2.1 赛前封板只读代码审查记录（REVIEW_NOTES）

- 审查时间：2026-12-13
- 审查对象：`858505e`（`feat(v1.2.1): dispute recrunch, proxy rollback, 7-day sample profile and supabase grant`）
- 审查方式：只读核对 `docs/collab/TRAE_REPORT.md`、`docs/supabase_schema.sql`、`functions/api/ai-proxy.ts`、`api/ai-proxy.ts`、`src/store/AppContext.tsx`、`src/pages/QuizMe.tsx`、`src/pages/SubjectDiagnostic.tsx`、`src/pages/Mistakes.tsx`、`src/components/AiTutorDrawer.tsx`、`src/components/layout/AppLayout.tsx`、`src/services/aiClient.ts`、`src/data/demo.ts`，并执行全仓合规与引号扫描。
- 总体结论：**V1.2.1 封板验收完全通过（零缺陷、全线绿灯；V3 赛前冻结版全部规划功能均已高质量落地并验证）**。

---

## 一、全部通过项核验

1. **V1.2 的 4 处轻量微抛光全部清零**：
   - `docs/collab/TRAE_REPORT.md` 示例直角引号已清理，全仓（`src/` + `functions/` + `api/` + `docs/` + `README.md` + `PROJECT_NOTES.md`）扫描结果为严格 **0 直角引号**；
   - `src/pages/Mistakes.tsx` 刚提炼课堂总结卡底部已增设“根据本节讲义出 3 道巩固题 →”主按钮，历史列表已改文字按钮“出 3 题”且不强绑章节；
   - `src/components/AiTutorDrawer.tsx` 顶栏已展示 `learnerTags` 学习档案胶囊，提交后已配齐“没看懂 / 换一种讲法”一键快捷芯片；
   - `src/components/QuotaHint.tsx` 统一提供扣前额度提示、额度耗尽温和引导与“复用历史题 · 不消耗 AI 额度”免费复盘标识。
2. **模块 A：AI 答案纠错与争议撤分闭环**：
   - `markAttemptDisputed` 已联动 `recomputeKnowledgeNodes` 全站重算掌握度、薄弱点与复习排期，且支持撤销标记恢复；
   - 常规答题、专注模式、历史练习回看与摸底复盘 4 类场景均已接入争议标记与 `recheckQuizQuestion` 重新核查；
   - `src/services/aiClient.ts` 已在 4 处入口接入 `isChoiceQuestionConsistent` 前置拦截重复选项、下标越界与解析冲突。
3. **模块 B：服务端代理失败回滚与额度透明**：
   - `functions/api/ai-proxy.ts` 与 `api/ai-proxy.ts` 同步实现 `unbump` + `hasValidCompletion`：上游非 2xx、空回复、超时或网络异常均立即回滚访客与全局计数，错误提示明确“本次失败未消耗免费体验额度”。
4. **模块 C：独立隔离的 7 天体验示例学习档案**：
   - `src/data/demo.ts` 通过 `buildSevenDayDemoStudyData` 由真实 23 条 7 天作答证据派生五态俱全的知识地图（含“9 天未复习仍保持 90 分熟练掌握”经典对照点）、1 份测评、2 组历史、4 道典型错题、1 份课堂总结与 14 天灵活课表；
   - 全站顶部展示诚实声明横幅与“重置示例状态”按钮（`resetDemoProfile`）；`AppContext.tsx` L1404 / L1517 / L1544 多点阻断游客账号上云，与真实个人账号物理隔离。
5. **模块 D：`docs/supabase_schema.sql` 权限与幂等加固**：
   - 已撤销 `anon` 与 `public` 权限，显式向 `authenticated` 授予 schema usage 与 `select / insert / update / delete`，三条 RLS 策略前均补齐 `drop policy if exists` 且 update 补全 `with check`。
6. **工程质量与安全红线**：
   - `tsc -b` 0 error、`oxlint` 0 error & 0 warning（55 文件）、`vite build` 无 >500 kB 告警（最大 chunk `index` 402.06 kB）；
   - 25 项纯函数回归断言全部通过；0 硬编码 API Key、无 `pdfjs-dist`、无全局深色模式、未新增第三方 npm 依赖、`release/` 与 `.env.local` 未入库。

---

## 二、后续行动纪律（进入“只修不增”真实试用与终版交付期）

- 截至 2026-12-13，V3 冻结版（V1.1 + V1.2 + V1.2.1）已全部提前高质量封板，原则上**停止新增任何功能**；
- 下一步工作重点：
  1. 确认 Cloudflare Pages 已基于 `858505e` 自动部署生效，验证线上版与新版失败回滚代理；
  2. 邀请 5~10 名真实大学同学开展 20~30 分钟真实试用，匿名记录 7 项可用性与效果指标；
  3. 集中修复真实试用中暴露的问题（仅修 Bug 与微调参数）→ 统一重打最终 Windows `.exe` 安装包 → 截终版高清图、录 60 秒路演视频、模拟答辩并提交参赛。
