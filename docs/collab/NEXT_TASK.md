# V1.2.1 阶段任务单：AI 答案纠错撤分、额度失败回滚护航、独立 7 天示例学习档案与赛前回归封板

> **版本定位**：V3 赛前升级最终冻结方案 —— 第 3 个迭代版本（对应排期：2026-12-19，完成全部功能封板，为 12 月 20 日开始的真实大学生试用做好防弹准备）
> **基线提交**：`b6aab7f`（V1.2 已验收通过，见 `docs/collab/REVIEW_NOTES.md`）
> **合规红线**：全部业务代码修改、自检构建与文档更新必须在 TRAE CN 中完成；严禁硬编码 API Key、严禁引入 `pdfjs-dist`、严禁做全局深色模式、严禁新增计划外重功能、所有代码与文档严禁出现直角引号。

---

## 0. TRAE 省积分建议与 V1.2 前置微抛光（先做）

### 0.1 省积分建议（3500 积分预算）
- 本轮聚焦“稳定性防弹 + 评委第一印象”封板，建议**新开干净 TRAE 会话 + 主力强编程档模型**一次拉通 AI 纠错撤分、服务端失败回滚额度、独立 7 天示例档案与回归验证；最后微调文档可切轻量档。
- **关于 Windows 安装包**：本轮**先不强制重打 122MB `.exe`**（等 12 月 20~22 日真实同学试用与修 bug 完成后，在 12 月 23 日统一封包终版安装包），但必须保证 `tsc -b`、`oxlint`、`vite build` 与 Electron 渲染兼容性零问题。

### 0.2 V1.2 审查发现的 4 处轻量前置微抛光
1. **`docs/collab/TRAE_REPORT.md`（L576）**：删去“0 直角引号”说明括号中的 4 个示例直角引号符号，恢复全仓严格 0 直角引号。
2. **`src/pages/Mistakes.tsx`（L1113 与 L1161）**：
   - 在刚提炼出的课堂总结卡片底部新增醒目文字按钮“根据本节讲义出 3 道巩固题 →”；
   - 将历史课堂总结每条旁的纯图标 `<Wand2>` 按钮升级为带文字的“出 3 题”按钮；
   - 点击后即使未绑定具体章节，也可直接调用 `generateLectureQuiz` 按总结大纲与公式生成 3 道巩固题并写入草稿跳入 `/quiz`。
3. **`src/components/AiTutorDrawer.tsx`**：
   - 在抽屉顶部展示一行紧凑的特征胶囊：“AI 已参考你的学习档案：`learnerTags`”（无标签时柔和提示“完成更多练习后将自动提炼你的学习特征”），让跨题学习记忆直观可见；
   - 当 `postSubmit === true` 时，在输入框上方提供两个一键快捷追问芯片：**“没看懂”**、**“换一种讲法”**，点击直接发送对应追问。
4. **到期复习零额度标识**：核对从首页/课表点击到期复习进入 `/quiz` 时，若命中历史错题或历史练习题，页面顶部清晰显示“复用历史题 · 不消耗 AI 额度”徽标。

---

## 模块 A：AI 答案纠错与争议撤分闭环（P0）

核心痛点：AI 生成的数学/专业题偶尔可能出现题干笔误、答案与解析矛盾或超纲，必须允许学生标记争议并立刻撤销其对掌握度的污染，同时做好出题前置校验。

### A1. 数据模型扩展（`src/types/study.ts` + `src/lib/snapshot.ts`）
- 新增类型：
  - `DisputeReason = 'question_error' | 'answer_error' | 'unclear_explanation' | 'out_of_scope'`
  - `DISPUTE_REASON_LABELS: Record<DisputeReason, string>`（题目有误 / 答案有误 / 解析看不懂 / 超出学习范围）
- `AttemptRecord` 增量补充可选字段（已有 `disputed?: boolean`）：
  - `disputeReason?: DisputeReason`
  - `disputedAt?: string`
  - `questionId?: string`（便于从题目快速定位对应作答记录）
- `QuizQuestionDraftState` 与 `QuizHistoryAnswer` 增量补充可选字段：`disputed?: boolean`、`disputeReason?: DisputeReason`。
- `src/lib/snapshot.ts`：确认云端快照与离线 `.studyflow.json` 导入导出完整保留 `disputed / disputeReason / disputedAt`，恢复时经 `normalizeEvidence` 自动排除争议记录重算掌握度。

### A2. 争议撤分与全站联动重算（`src/store/appContext.ts` + `src/store/AppContext.tsx`）
- 新增 `markAttemptDisputed(attemptId: string, reason: DisputeReason, restore?: boolean): { updated: boolean; node: KnowledgeNode | null }`：
  - 当 `restore !== true`：将该 `attemptId` 标记为 `disputed: true`、`disputeReason: reason`、`disputedAt: now`；
  - 当 `restore === true`：清除 `disputed` 与 `disputeReason` 恢复计入；
  - **关键联动**：立即基于该学科（及子方向）过滤后的有效 `attempts` 重新调用 `recomputeKnowledgeNodes`，同步刷新 `knowledgeByKey`（连带刷新掌握度分数、五态等级、薄弱点清单、复习紧迫度与知识掌握地图、跨题学习特征摘要），严禁只改局部字段。

### A3. 答题页、摸底报告与历史回看的纠错入口（`src/pages/QuizMe.tsx` + `src/pages/SubjectDiagnostic.tsx`）
- 在每道已提交/展示解析的题目下方（含常规做题、专注模式解析区、历史练习回看、摸底结果复盘），增加轻量可展开条 **“对本题有疑问 / 纠错”**，提供 5 个按钮：
  1. **题目有误** / **答案有误** / **超出学习范围**：点击即调用 `markAttemptDisputed(attemptId, reason)` 将该次作答排除在掌握度之外，题卡上显示柔和状态条“已标记为争议题（暂不计入掌握度，学习档案已重算）”，并附“撤销标记”按钮；
  2. **解析看不懂**：提供快捷入口直接打开 `AiTutorDrawer`（自动切换“换种讲法”追问），不撤分但记录反馈；
  3. **重新核查**：调用文本模型（新增 `recheckQuizQuestion` 于 `src/services/aiClient.ts`，无额度或离线走本地一致性校验）复核题干、选项、答案与解析是否一致，在题下展示简短核查结论。

### A4. 选择题防错前置校验（`src/services/aiClient.ts`）
- 强化 AI 返回选择题的结构与一致性校验函数（在写入草稿前生效）：
  1. `options` 至少 2 项且无空白选项；
  2. 检测归一化后完全重复的选项（存在重复则剔除或判异常）；
  3. `answerIndex` 必须为整数且在 `[0, options.length - 1]` 合法区间；
  4. 解析一致性校验：若 `explanation` 中明确出现类似“故选 A / 答案为 B / 正确选项是 C”字样且与 `answerIndex` 冲突，自动记录校验告警或按合法选项修正/拒绝坏题，避免“答案和解析自相矛盾”。

---

## 模块 B：公共免费 AI 额度透明化与“失败不白扣”硬核护航（P0）

### B1. 服务端代理失败回滚计数（`functions/api/ai-proxy.ts` 与 `api/ai-proxy.ts` 同步改造）
- 彻底修复当前“先计数且上游失败/超时不退还”的策略：
  - 保留前置额度检查（`remaining <= 0` 直接返回 429）；
  - 新增 `unbump(map, key)` 回滚函数（计数减 1 且下限保底为 `0`）；
  - 当上游返回非 `2xx`（如 429 / 500 / 502 / 503）、发生 `AbortError` 超时或网络异常、或者返回体无法解析出有效 `choices[0].message.content` 时，**立即回滚本次 `visitorCounts` 与 `globalCounts`**，响应头 `X-AI-Remaining` 返回回滚后的真实剩余次数，并在中文错误提示中明确告知“本次失败未消耗免费体验额度”；
  - 仅在成功获得上游有效回复时才正式保留本次额度扣减。

### B2. 前端额度扣前提示与零额度离线保障
- 当用户当前处于**公共免费体验通道**（未填个人 Key 且未解锁通行码）时：
  - 在消耗公共额度的主生成按钮旁（摸底生成、AI 排课、AI 出题、错题识图、针对错因再练、讲义出题、AI 老师发问）展示克制小提示：“预计消耗 1 次 · 今日余 X 次”（识图显示“识图今日余 X 次”）；
  - 当剩余额度为 0 时，不弹窗阻断，仅在页面顶部给出友好提示条：“今日免费 AI 额度已用完，您仍可免费复盘历史错题、查看历史练习、使用本地课表与演示题库；或前往设置页填写个人 AI 服务 / 体验通行码”。
- 在免费复盘场景（历史练习回看、复用历史题 3 分钟复习、错题本翻阅、本地排课）明确显示“免费复盘 · 不消耗 AI 额度”。

---

## 模块 C：独立隔离的“7 天体验示例学习档案”（评委 1 分钟神级体验，P0）

核心目标：让评委在 1 分钟内直观体验一个大一学生连续学习 7 天后的完整产品价值，同时 100% 诚实标注示例性质并与真实用户数据严格隔离。

### C1. 打造真实故事线 7 天模拟数据集（`src/data/demo.ts`）
重构 `demo.ts`，提供确定性、可一键复原的完整 7 天示例学习档案（大一本科生，主示例学科：高等数学，兼顾金融学与英语基础演示）：
- **昵称与身份**：明确命名为 `示例档案 · 大一高数同学`（`isGuest: true`），严禁伪装成真实用户数据；
- **完整 7 天连贯记录（全部由真实结构派生，绝不硬编码假分数）**：
  1. **1 份已完成的水平测评报告**（5 天前记录，展示已学至“函数极限”的知识点精确锚点 `teacherStoppedKnowledgeId` 与 `learnedKnowledgeIds`）；
  2. **20~24 条跨越过去 7 天的 `AttemptRecord`**：经 `recomputeKnowledgeNodes` 自动派生出五态俱全的知识掌握地图：
     - 熟练掌握 + “稳定掌握”跨天徽章（含进阶/挑战独立答对且跨天复习）；
     - 1~2 个 **经典对照点**（历史掌握度 90 熟练掌握，但已 9 天未复习 → 亮起独立橙色到期复习提示“历史掌握度不衰减，建议 3 分钟快测”）；
     - 基本掌握（仅完成基础题，判断依据提示“完成 1 次进阶题独立答对即可升至熟练掌握”）；
     - 需要加强（连续 2 次遇阻，关联高频错因如 `formula_error` 公式记忆错误）；
     - 正在评估（仅测 1~2 题，不给误导百分制）与待测评（已学待测）；
  3. **4~5 道典型错题**（覆盖公式记忆错误、概念不清、计算错误、审题错误等 `ErrorType`，可一键体验修改错因、点击灯箱缩放、针对错因再练一道）；
  4. **1 份正在进行中的个性化灵活课表**（附考试倒计时如 14 天、星期差异化时长、前几天已完成打卡 + 今日待办，让首页连续学习天数、本周学习时长、已攻克薄弱点成长条全部自然真实呈现）；
  5. **2 组已归档的历史练习记录**（可一键 0 额度回看并测试争议题撤分重算）；
  6. **1 份课堂总结与数学公式速查卡**（如“等价无穷小与洛必达法则课堂精要”，可直接一键体验“根据本节讲义出 3 道巩固题”）。

### C2. 严格隔离、诚实标识与一键重置（`src/store/AppContext.tsx` + `AccountSwitcher.tsx` + `Overview.tsx`）
- **双保险隔离**：
  - 示例档案固定使用 `guest` 账号空间，与用户自建的所有真实个人账号完全隔离；
  - 云端同步逻辑（`AppContext.tsx`）明确检查：当 `activeAccount.isGuest === true` 时，**严禁**将示例档案自动上传或覆盖用户的 Supabase 云端快照（在设置页与同步菜单也明确提示“请先切换到个人学习账号后再使用云端同步”）。
- **评委友好入口与诚实横幅**：
  - 在顶栏 `AccountSwitcher` 与个人空白账号的首页状态 4 中，提供醒目入口 **“体验 7 天示例学习档案”**；
  - 处于示例档案期间，页面顶部显示一条清爽克制的浅琥珀声明条：“当前为示例学习档案（7 天模拟学习记录，与真实个人账号完全隔离）”，右侧附两个小按钮：**“重置示例状态”**（1 秒还原干净初始 7 天数据，方便多轮演示）与 **“创建我的真实账号”**。

---

## 模块 D：`docs/supabase_schema.sql` 补齐 `GRANT` 与幂等安全加固（P0）

更新 `docs/supabase_schema.sql`，使其与线上已修复的生产库完全一致、可重复执行且零 42501 权限坑：
- 在 3 条 `create policy` 前补充 `drop policy if exists ... on public.user_study_snapshots;`；
- 补充显式表级授权与匿名回收：
  - `revoke all on table public.user_study_snapshots from anon;`
  - `grant usage on schema public to authenticated;`
  - `grant select, insert, update, delete on table public.user_study_snapshots to authenticated;`
- 在文件顶部注释说明上述授权用于避免新版 Supabase 报 `42501 permission denied`，且保持 RLS 行级隔离不变。

---

## 模块 E：全链路回归验收与文档收口（必须写入 `TRAE_REPORT.md`）

1. **零容忍构建与静态检查**：
   - `tsc -b` → **0 error**；
   - `oxlint` → **0 error & 0 warning**；
   - `vite build` → 成功且无 >500 kB chunk 告警（若 `index` 体积接近上限，请按页面做路由懒加载或合理拆包）。
2. **核心逻辑实测（临时校验脚本跑完删除，把断言结果如实写入报告）**：
   - **争议题撤分重算**：3 条有效作答（2 对 1 错）标记 1 条错题为 `disputed: true` 后，`evidenceCount` 变为 2、等级与薄弱态即时重算；撤销标记后恢复原值；
   - **选择题防错校验**：构造重复选项、越界 `answerIndex`、解析与选项字母矛盾 3 类坏数据，验证均被拦截或修正；
   - **7 天示例档案派生校验**：验证示例档案一次生成即包含五态齐全节点、到期复习对照节点、4+ 错题、2 组历史练习、1 份课堂总结与正向成长数据，且切换真实账号零数据串扰、重置按钮可复原初始态；
   - **代理失败回滚核对**：检查 `functions/api/ai-proxy.ts` 与 `api/ai-proxy.ts` 在上游非 2xx / 超时 / 异常分支均执行 `unbump` 回滚。
3. **合规红线与文档同步**：
   - 全仓库源码与所有文档 **0 直角引号**（特别复检 `TRAE_REPORT.md` L576 已清理）；
   - **0 硬编码 API Key**；**无 `pdfjs-dist`**；**无全局深色模式**；`release/` 与 `.env.local` 未入库；
   - 更新 `docs/collab/TRAE_REPORT.md`、`PROJECT_NOTES.md`、`README.md`（同步最新五态模型、知识地图、AI 三层引导、争议纠错与“1 分钟体验 7 天示例学习档案”路线）；
   - 本阶段暂不重打 122MB Windows `.exe`（留待 12/20~22 真实同学试用修完问题后统一打终版包）；
   - 提交清晰 commit（如 `feat(v1.2.1): dispute recrunch, proxy rollback, 7-day sample profile and supabase grant`）并 `git push origin main`。
