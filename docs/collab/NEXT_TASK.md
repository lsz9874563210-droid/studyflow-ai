# 第 5 阶段任务单（NEXT_TASK）— 2 项精准微修 + 出题考考我（自适应难度）+ 平板触屏笔防误触手写画板与逐行批改

- 签发日期：2026-12-13
- 对应模块：模块 5（出题考考我 + 平板触屏笔手写画板与逐行批改）
- 赛事截止日：2026-12-25（剩余 12 天）

> **TRAE CN 省积分操作指引（3500 积分预算必看）**
> - **是否新开 TRAE 会话**：**强烈建议新开一个干净的 TRAE 会话**再发送执行提示词，彻底切断第 4 阶段长上下文，最省积分。
> - **建议模型档位**：本阶段是整套参赛作品的核心亮点（自适应出题 + 原生 HTML5 Canvas + Pointer Events 触屏笔压感与防误触手写画板 + 导出 PNG 逐行批改 + 错题本与掌握度闭环），强烈建议使用 **主力强编程档模型** 一次性高水准落地；完成后若只微调画板细节再切 **轻量/快速档**。
> - **核心红线提醒**：
>   - **严禁引入臃肿第三方绘图库、外部知识库或 PDF 解析依赖**，手写画板完全基于原生 HTML5 Canvas + Pointer Events 实现。
>   - **继续暂跳过通义千问 Qwen-VL 充值**：逐行手写批改完整封装 `callQwenVision` 真实请求，未填 Qwen-VL Key 或开启视觉演示模式时，自动平滑走**高保真逐行步骤批改 Mock**，后续填 Key 零改动切换。
>   - **范围边界**：本阶段严禁提前做第 6 阶段（PWA manifest / service worker、Electron 主进程配置与 Windows 安装包构建、KaTeX 拆包）。

---

## 一、前置微修（2 项，约 2 分钟）

1. **修正真 API Prompt 中的反斜杠转义示例（`src/services/aiClient.ts`）**：
   - 将第 610 行与第 722 行中多写了一层的 `'（如 \\\\int 应写为 \\\\\\\\int）'` 修正为 `'（如 \\int 应写为 \\\\int）'`（与第 345 行保持一致），避免真实调用 DeepSeek / Qwen-VL 时输出多余双反斜杠。
2. **优化错题“已掌握”封顶回退精度（`src/types/study.ts` + `src/store/AppContext.tsx`）**：
   - 在 `MistakeRecord` 增加可选字段 `masteredDeltas?: Record<string, number>`；
   - `updateMistakeStatus` 切至 `mastered` 时，对每个关联知识点记录实际增加值 `Math.max(0, Math.min(6, 95 - node.masteryScore))`；切回 `pending` / `reviewing` 时优先按 `masteredDeltas[node.id]`（兼容旧记录回退到 `masteredBonusApplied ?? 0`）精确扣除，确保任何分数下绝对对称。

---

## 二、第 5 阶段核心功能需求（模块 5：出题考考我 + 平板触屏笔手写逐行批改）

### 2.1 数据契约扩充与闭环联动（`src/types/study.ts`、`src/store/AppContext.tsx`）
- 在 `src/types/study.ts` 新增模块 5 类型：
  - `QuizDifficulty = 'basic' | 'intermediate' | 'challenge'`（基础 / 进阶 / 挑战）及中文标签映射 `QUIZ_DIFFICULTY_LABELS`；
  - `QuizMode = 'weak_points' | 'chapter'`（薄弱点智能出题 / 按指定章节出题）；
  - `QuizTypePreset = 'mixed' | 'subjective' | 'choice'`（混合测验 2 选择 + 1 主观推导 / 专项手写推导 2 题 / 快速单选 4 题）；
  - `QuizQuestion`：
    - `id`、`type: 'choice' | 'subjective'`、`difficulty: QuizDifficulty`
    - `stem`（题干，支持 KaTeX）、`options?: string[]`（选择题 4 选项）
    - `referenceAnswer`（选择题为选项索引字符串 `'0'..'3'`；主观题为标准答案与核心步骤 LaTeX）
    - `explanation`（完整解析，支持 KaTeX）、`hint?: string`（主观题可选解题提示）
    - `chapterId`、`chapterTitle`、`knowledgeId`、`knowledgeName`
  - `HandwritingStepFeedback`：`{ step: string; status: 'correct' | 'error' | 'warning'; comment: string }`
  - `HandwritingGradeResult`：
    - `isCorrect: boolean`
    - `score: number`（0–100）
    - `recognizedSteps: HandwritingStepFeedback[]`（逐行推导批改，支持 KaTeX）
    - `errorSummary: string`（整体错因或改进建议）
    - `standardSolution: string`（标准推导过程，支持 KaTeX）
    - `isDemo: boolean`
- 在 `src/store/AppContext.tsx` 新增/微调两个闭环方法：
  - **新增 `applyQuizOutcome(subjectId, direction, knowledgeId, correct)`**：
    - 仅在某题首次判分时调用（页面状态防重复触发）：
    - 若 `correct === true`：对应 `KnowledgeNode.masteryScore` 增加 `+4`（封顶 `95`，`>= 60` 解除 `isWeak`），更新 `lastPracticedAt`，返回实际变化值 `delta`；
    - 若 `correct === false`：对应 `KnowledgeNode.masteryScore` 扣减 `-6`（保底 `15`，`< 60` 设为 `isWeak = true`），更新 `lastPracticedAt`，返回实际变化值 `delta`（如 `-6`）；
    - 若当前账号尚未初始化该学科画像，同样从大纲（游客从示例画像）初始化后再变更，并将对应节点标记 `isLearned: true`，确保首页概览与课表立即联动！
  - **微调 `addMistakeRecord(record, imageDataUrl?, options?: { skipPenalty?: boolean })`**：
    - 新增可选 `options.skipPenalty`（默认 `false`，保持模块 4 行为完全不变）；
    - 在模块 5 中，某道题答错时已经通过 `applyQuizOutcome` 扣过一次分，用户点击“一键收入错题本”时传入 `{ skipPenalty: true }`，即可把**手写画板导出 PNG 图 + 识别步骤 + 错因分析**完整写入 IndexedDB 与错题本，且不会重复扣两次分！

### 2.2 原生 HTML5 Canvas + Pointer Events 平板触屏笔防误触手写画板（`src/components/HandwritingPad.tsx`）
打造极具质感、响应跟手的极简学术草稿与手写答题画板（零外部绘图库依赖）：
1. **核心触屏笔防误触机制（必现亮点）**：
   - Canvas 元素强制设置 `style={{ touchAction: 'none' }}`（防止 iPad / 安卓平板 / 触摸屏笔记本手写时页面乱滚或误缩放），并在 `pointerdown` 时调用 `setPointerCapture(e.pointerId)` 保证快速运笔不断线；
   - 提供顶部工具栏开关：**“防手掌误触（仅笔/鼠标）”**（`penOnly` 状态）：
     - 开启时：只允许 `e.pointerType === 'pen'` 或 `e.pointerType === 'mouse'` 绘制，**彻底忽略 `e.pointerType === 'touch'`**（手掌贴屏稳如纸面，电脑鼠标依然可流畅测试！）；
     - 智能自动激活：当画布首次侦测到真实触屏笔事件 `e.pointerType === 'pen'` 时，自动打开 `penOnly` 并在工具栏显示小徽章“已识别触屏笔 · 防误触已开启”；
     - 关闭时：允许手指、触屏笔与鼠标共同书写（照顾无笔手机用户临时草稿）。
2. **丝滑笔锋与高分屏清晰度**：
   - 基于 `window.devicePixelRatio` 缩放内部像素缓冲区，字迹锐利不糊；窗口 `ResizeObserver` 尺寸变化时按矢量笔画历史（Strokes 数组）重绘，**绝不因横竖屏或面板展开而丢失已有笔迹**！
   - 使用二次贝塞尔曲线（中点平滑）连接点列，消除折线锯齿；
   - **压感粗细**：当 `e.pointerType === 'pen'` 且 `e.pressure > 0` 时，按压感平滑动态调节线宽；鼠标或无压感设备按所选档位（细 `2px` / 中 `3.5px` / 粗 `5.5px`）稳定绘制。
3. **极简学术工具栏**：
   - 书写工具：钢笔（3 档粗细）/ 橡皮擦（基于 `destination-out` 或白色覆盖，推荐记录在笔画栈中以便完美支持撤销/重做与更换底纸！注意：若底纸单独作为 CSS 背景或导出前底层绘制，橡皮擦可用透明擦除或记录 `isEraser` 在独立笔迹层合成，这样换底纸、撤销、重做全都不会擦掉底纸网格，体验极佳！）；
   - 墨水色：深黑 `#0f172a`（默认）、深蓝 `#1d4ed8`、批注红 `#dc2626`；
   - 底纸模式：纯白 / 横线笔记纸 / 数学方格网格；
   - 操作按钮：撤销（Undo）、重做（Redo）、清空画布、放大/还原画布高度（方便长公式推导）；
   - **一键“填入示例手写推导”（评委零硬件友好按钮）**：用离屏或矢量模拟在画布上快速绘制一段清晰的“模拟手写推导草稿”（按当前题目学科生成，含 3~4 行清晰公式/步骤且带 1 处典型易错步骤），让没有手写笔的评委 1 秒体验导出 PNG + 逐行批改闭环！
   - **导出功能**：暴露 `exportPngDataUrl(): string`（合成纯白背景 + 清晰高对比笔迹，去掉杂乱网格线以提高视觉模型识字率，输出 PNG DataURL），并提供“保存 PNG 图片”辅助下载按钮与主按钮回调。

### 2.3 统一 AI 自适应出题 + 手写逐行批改服务（`src/services/aiClient.ts` + `src/data/module5Demo.ts`）
所有大模型调用继续严格收口在 `src/services/aiClient.ts`：
1. **`generateAdaptiveQuiz(params, deepseekConfig)`**：
   - 入参：`gradeLabel`、`subjectId`、`subjectLabel`、`direction`、`directionLabel`、`mode`（`weak_points` / `chapter`）、`difficulty`（`basic` / `intermediate` / `challenge`）、`typePreset`（`mixed` / `subjective` / `choice`）、目标知识点列表（`weak_points` 模式传薄弱/低分已学知识点，`chapter` 模式传该章节下知识点）；
   - 当 `isModelConfigured(deepseekConfig)` 时，调用 `chatDeepSeek` 返回严格 JSON 题目数组（按 `typePreset` 生成对应数量的选择题与主观推导题；主观题必须适合在草稿纸/画板上分步推导或书写关键句子/公式），复用 `extractJSON` 清洗并严格校验 `knowledgeId` 来自当前学科大纲、反斜杠提示写法规范；
   - 未填 DeepSeek Key、游客模式或调用失败时，平滑降级到 `src/data/module5Demo.ts` 的**分学科（金融学 / 高数 / 英语三子方向）× 三档难度 × 选择与主观推导题库**，按当前模式与目标知识点筛选出题并标注“演示题库模式（配置 DeepSeek API Key 可解锁实时自适应出题）”。
2. **`gradeHandwritingAnswer(params, qwenConfig, forceDemo)`**：
   - 入参：`question: QuizQuestion`、`imageDataUrl: string`（画板导出 PNG）、`gradeLabel`、`subjectLabel`；
   - 仅当 `!forceDemo && isModelConfigured(qwenConfig)` 时，调用 `callQwenVision` 对手写推导图片做逐行步骤审阅，要求返回严格 JSON `{ isCorrect, score, recognizedSteps: [{ step, status, comment }], errorSummary, standardSolution }`；
   - 未填 Qwen-VL Key、开启视觉演示模式或请求失败时，自动走 `module5Demo.ts` 的**与当前主观题强匹配的高保真逐行批改 Mock**（例如：第 1 步设元/列式 `correct` ✓、第 2 步计算/符号/语法出现典型失误 `error` ✗ 并给出精准纠偏、第 3 步最终结论 `warning` 提示，附带综合得分、KaTeX 标准解析，并清晰提示“视觉演示模式 Mock，待配置通义千问 Qwen-VL Key 后零改动切换实时逐行批改”）。
3. **`gradeTextSubjectiveAnswer(params, deepseekConfig)`（可选键盘作答支持）**：
   - 允许主观题切换到“键盘文本作答”，配置 DeepSeek 时走 `chatDeepSeek` 逐条批改，无 Key 时走本地关键词/高保真演示批改，保证纯电脑端同样顺手。

### 2.4 完整实现 `src/pages/QuizMe.tsx`（极简自适应考测 + 触屏笔手写答题工作台）
1. **顶部学科与子方向选择**：金融学 / 高等数学 / 英语（含 `CET-4` / `CET-6` / `IELTS` 子方向）。
2. **紧凑出题配置卡（支持折叠与重新出题）**：
   - 出题模式切换：**针对薄弱点智能出题**（动态显示当前识别到的薄弱知识点数；若暂无薄弱点自动基于已学/基础知识点出题并温和提示） / **按指定章节出题**（章节下拉框）；
   - 难度三档选择：**基础 / 进阶 / 挑战**；
   - 题型组合选择：**混合测验（2 选择 + 1 主观手写，默认） / 专项手写推导（2 主观） / 快速单选（4 选择）**；
   - 主按钮：“开始出题”（显示生成来源徽章：“DeepSeek 实时出题” / “演示题库模式”）。
3. **流畅答题与即时反馈区**：
   - **选择题卡片**：渲染题干与选项（KaTeX `MathText`），选中并点击“核对答案”后立即标绿/标红、展开解析、调用 `applyQuizOutcome` 显示掌握度实时变化（`+4 分` 或 `-6 分`）；答错时出现一键**“收入错题本”**按钮（传 `skipPenalty: true`，点击后变“已收入错题本”防重复收录）。
   - **主观推导题卡片（核心展示区）**：
     - 展示题干（KaTeX）、难度与知识点标签、可展开的“查看解题提示（Hint）”；
     - 提供双作答模式切换标签：**“触屏笔手写画板（推荐）”** / **“键盘文本作答”**；
     - 手写模式下嵌入 `HandwritingPad`（含防误触开关、压感、笔粗/颜色/橡皮/撤销重做/底纸切换、一键“填入示例手写推导”、一键“保存 PNG”）；
     - 点击主按钮**“导出手写图并提交逐行批改”**（未落笔时温和提醒“请先在画板书写，或点击填入示例手写推导快速体验”）；
     - **逐行批改报告卡片**：
       - 顶部显示模式徽章（“Qwen-VL 实时批改” / “视觉演示模式 Mock”）、得分徽章（如 `65 / 100`）与掌握度变动提示（`+4` / `-6`）；
       - **逐行步骤时间线/列表**：清晰列出每一步识别出的表达式（KaTeX 渲染）+ 状态图标（绿钩 `正确` / 红叉 `错误定位` / 黄标 `需完善`）+ 逐行点评；
       - 展示整体错因总结与 KaTeX 标准推导过程；
       - 提供醒目按钮：**“将本次手写稿与逐行批改收入错题本”**（把画板导出的 PNG 存入 IndexedDB 并写入错题本，带 `skipPenalty: true` 不二次扣分，点击后可直达 `/mistakes` 查看！）。
4. **本轮测验总结条**：
   - 当本组题目全部完成批改后，汇总本轮正确率、平均分与知识点掌握度净变化，提供“再来一组（巩固薄弱点）”或“提升难度挑战”一键按钮。

---

## 三、本阶段自检与交接标准

1. **构建与静态检查**：运行 `npm run build`（`tsc -b && vite build`）和 `npm run lint`，零 error，新增代码零 warning。
2. **核心链路自测（必做）**：
   - **前置微修复查**：核对 `aiClient.ts` 反斜杠示例与 `AppContext.tsx` 封顶回退精度；
   - **出题与选择题联动**：进入 `/quiz` → 选高等数学 → “针对薄弱点智能出题” + “进阶” + “混合测验（2 选择 + 1 主观手写）” → 生成题目，完成 2 道选择题核对，确认 KaTeX 渲染正常、掌握度 `+4 / -6` 联动生效；
   - **平板触屏笔手写画板全链路**：在主观推导题中，测试钢笔绘制、切换颜色/粗细、橡皮擦、撤销/重做、切换网格/横线底纸、打开“防手掌误触（仅笔/鼠标）”开关、以及点击“填入示例手写推导” → 点击“导出手写图并提交逐行批改” → 确认输出逐行正确/错误高亮报告（演示模式提示清晰）→ 点击“将手写稿收入错题本” → 切到 `/mistakes` 确认该条手写错题及画板 PNG 图完整显示且来自 IndexedDB，切到 `/overview` 确认掌握度已更新且未双重扣分；
   - **多学科与账号隔离**：切金融学、英语 `IELTS` 及不同难度档位均正常出题与批改，刷新后已入错题本与掌握度变更持久保留；
   - **安全与红线复查**：0 硬编码 API Key、0 散落 `fetch`、0 `pdfjs-dist`、0 直角引号、0 第三方重型画板依赖。
3. **报告与提交**：
   - 更新 `PROJECT_NOTES.md`（追加第 5 阶段开发记录、原生 Canvas + Pointer Events 防误触方案说明与阶段勾选进度）；
   - 更新 `docs/collab/TRAE_REPORT.md`（记录本阶段改动文件、构建与浏览器实测结果、画板与逐行批改说明）；
   - 复查无凭据泄露后 `git add`、`git commit`、`git push origin main`。
