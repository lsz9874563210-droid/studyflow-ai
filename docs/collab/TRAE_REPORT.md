# TRAE 阶段工作报告

> 项目：StudyFlow AI（极简 AI 学习助手）· 2026 TRAE AI 全国大学生创造力大赛
> 阶段：模块 5（出题考考我 + 平板触屏笔防误触手写画板与逐行批改）
> 日期：2026-12-13

---

## 一、阶段目标与范围

依据 `AGENTS.md` 与 `docs/collab/NEXT_TASK.md`，本阶段完成：

1. 2 项前置微修：真实 API Prompt 反斜杠转义示例、错题“已掌握”封顶截断后的精确对称回退。
2. 模块 5 数据契约扩充与掌握度闭环：答对 +4（封顶 95）、答错 -6（保底 15），收错题不二次扣分。
3. 统一 AI 服务层新增自适应出题、手写逐行批改、键盘文本批改，全部收口 `src/services/aiClient.ts`。
4. 原生 HTML5 Canvas + Pointer Events 手写画板：触屏笔防手掌误触、压感笔锋、撤销重做、三种底纸、示例推导与 PNG 导出，零第三方绘图库。
5. `/quiz` 完整考测工作台：学科 / 子方向、出题配置、选择题即时核对、主观题双作答模式、逐行批改报告与本轮总结。

严格未进入模块 6（PWA manifest / service worker、Electron 主进程与 Windows 安装包、KaTeX 拆包），未引入外部知识库、PDF 解析或任何新 npm 依赖。

---

## 二、完成情况

### 2.1 前置微修（2 项，完成）

| 项目 | 位置 | 处理结果 |
| --- | --- | --- |
| Prompt 反斜杠示例多写一层 | `src/services/aiClient.ts` | 错题分析与课堂总结 Prompt 修正为 `（如 \int 应写为 \\int）`，与摸底出题 Prompt 一致，避免真实调用时诱导模型输出双反斜杠 |
| 封顶截断后的精确回退 | `src/types/study.ts`、`src/store/AppContext.tsx` | `MistakeRecord` 新增 `masteredDeltas?: Record<string, number>`；切至 `mastered` 时逐知识点记录 `Math.max(0, Math.min(6, 95 - score))`，切回按该记录精确回退，兼容旧 `masteredBonusApplied` |

### 2.2 数据契约与掌握度闭环（完成）

- `src/types/study.ts` 新增：
  - `QuizDifficulty` / `QUIZ_DIFFICULTY_LABELS`、`QuizMode` / `QUIZ_MODE_LABELS`、`QuizTypePreset` / `QUIZ_TYPE_PRESET_LABELS`；
  - `QuizQuestion`（题型、难度、题干、选项、标准答案、解析、提示、章节与知识点）；
  - `HandwritingStepFeedback`、`HandwritingStepStatus` / `HANDWRITING_STEP_LABELS`、`HandwritingGradeResult`。
- `src/store/AppContext.tsx` 新增 `applyQuizOutcome(subjectId, direction, knowledgeId, correct)`：
  - 答对 `+4`（封顶 95，`>= 60` 解除薄弱）、答错 `-6`（保底 15，`< 60` 标记薄弱），同步 `lastPracticedAt`，返回实际变化值；
  - 未初始化画像时从内置大纲（游客使用示例画像）初始化并标记 `isLearned`，首页概览与课表即时联动。
- `addMistakeRecord(record, imageDataUrl?, options?: { skipPenalty?: boolean })`：
  - 默认行为完全保留模块 4 的 `-8` 扣分；
  - 模块 5 判分时已扣过掌握度，收录错题传 `skipPenalty: true`，只把画板 PNG 与批改详情写入 IndexedDB 与错题本。

### 2.3 AI 服务层（完成）

- `generateAdaptiveQuiz(params, deepseekConfig)`
  - 按“薄弱点 / 指定章节 + 三档难度 + 三种题型组合”构造中文 Prompt，要求严格 JSON；
  - 校验知识点必须来自本次目标范围、选择题选项与答案索引合法、题量符合组合；解析失败或题量不足自动降级演示题库并标注来源。
- `gradeHandwritingAnswer(params, qwenConfig, forceDemo)`
  - 未强制演示且 Qwen-VL 已配置时调用 `callQwenVision`，要求返回 `{ isCorrect, score, recognizedSteps, errorSummary, standardSolution }`；
  - 校验得分区间、步骤状态与必填字段，失败或未配置时降级与当前主观题强匹配的逐行批改 Mock。
- `gradeTextSubjectiveAnswer(params, deepseekConfig)`
  - 键盘作答走 DeepSeek 逐条批改；无 Key 时用字符二元组覆盖率做本地关键词评估，保证纯电脑端同样顺手。

### 2.4 演示题库与逐行批改 Mock（完成）

- 新增 `src/data/module5Demo.ts`：
  - 五个题库池（金融学、高等数学、英语 CET-4 / CET-6 / IELTS），每池 4 道选择 + 2 道主观推导，覆盖基础 / 进阶 / 挑战；
  - 题目以“章节序号 + 知识点名称”运行时解析大纲真实 id，避免与 `curriculum` 硬耦合；
  - 主观题内含逐行批改 Mock：正确步骤 ✓、典型易错步骤 ✗（漏负号、复利底数写错、逗号粘连、麦考利久期未除以 `(1+y)` 等）、结论待完善 ⚠，附带 KaTeX 标准推导；
  - 按学科生成示例手写推导文本，供评委一键体验。

### 2.5 手写画板（完成，零第三方绘图库）

- 新增 `src/components/HandwritingPad.tsx`：
  - Canvas 强制 `touch-action: none`，`pointerdown` 调用 `setPointerCapture`，快速运笔不断线；
  - “防手掌误触（仅笔/鼠标）”开关：开启时忽略 `pointerType === 'touch'`，首次侦测到真实触屏笔自动开启并显示“已识别触屏笔 · 防误触已开启”徽章；关闭时手指、笔、鼠标均可书写；
  - `devicePixelRatio` 缩放内部像素缓冲，`ResizeObserver` 检测宽度变化后按比例缩放矢量笔画点列并整体重绘，横竖屏与画布加高均不丢笔迹；
  - 二次贝塞尔中点平滑；触屏笔 `pressure` 动态调线宽，鼠标按所选 2 / 3.5 / 5.5px 稳定绘制；
  - 钢笔三档粗细、深黑 / 深蓝 / 批注红、笔画栈橡皮擦、撤销 / 重做、清空、纯白 / 横线 / 方格底纸、画布加高；
  - 一键“填入示例手写推导”与“保存 PNG”；`exportPngDataUrl()` 以 2 倍分辨率合成纯白背景 + 高对比笔迹（不含底纸网格），提高视觉模型识字率。

### 2.6 考测工作台（完成）

- 重写 `src/pages/QuizMe.tsx`：
  - 顶部三大学科与英语三子方向切换；
  - 可折叠出题配置：薄弱点智能出题（显示薄弱点数量，无薄弱点时温和提示并基于已学 / 基础知识点出题）/ 按指定章节出题，难度三档，题型组合三选一（混合 2 选择 + 1 主观 / 专项手写 2 主观 / 快速单选 4 选择），生成来源徽章；
  - 选择题：选项即时标绿标红、展开解析、掌握度 `+4 / -6` 实时提示，答错可一键收入错题本（`skipPenalty: true`）；
  - 主观题：手写画板 / 键盘文本双模式，Hint 可展开，主按钮“导出手写图并提交逐行批改”；
  - 逐行批改报告：模式徽章、得分、掌握度变化、逐行步骤时间线（正确 / 错误定位 / 需完善）、整体错因、KaTeX 标准推导，支持把本次手写稿与批改收入错题本并跳转 `/mistakes`；
  - 本轮测验总结条：正确率、平均得分、答对题数与掌握度净变化，“再来一组（巩固薄弱点）”与“提升难度挑战”。

---

## 三、自检与浏览器实测

### 3.1 构建与静态检查

- `npm run build`：TypeScript 编译与 Vite 生产构建通过，零错误；仅保留 KaTeX 相关 chunk 大于 500 kB 的非阻塞提示。
- `npm run lint`：0 error；2 条 warning 与第 4 阶段一致（既有 `Settings.tsx` 状态同步提示、`AppContext.tsx` Fast Refresh 提示），本阶段新增代码零 warning。

### 3.2 出题与逐行批改闭环实测（浏览器）

- 进入 `/quiz`，默认高等数学，出题配置保持“针对薄弱点智能出题 + 进阶 + 混合测验”，点击“开始出题”成功生成题目。
- 第一道选择题选择 A 后点击“核对答案”，出现“回答正确 · 掌握度 +4 分”，解析以 KaTeX 正常渲染。
- 主观题点击“填入示例手写推导” → “导出手写图并提交逐行批改”，出现“视觉演示模式 Mock · 62 / 100 · 掌握度 -6 分”，逐行步骤为：
  - 正确：将 `tan x` 展开为 `x + x³/3 + o(x³)`；
  - 错误定位：`tan x - x = x³/3` 漏写余项 `o(x³)`；
  - 需完善：极限结论 `1/3` 正确但缺少余项趋于 0 的说明。
- 点击“将本次手写稿与逐行批改收入错题本”，按钮变为“已收入错题本”，并出现前往 `/mistakes` 的入口。
- 打开 `/mistakes`，错题本出现该条记录（题干、知识点“泰勒公式”、手写原图缩略图），页面无红色报错。

### 3.3 安全与排版复查

- `fetch(` 全仓检索仅命中 `src/services/aiClient.ts` 的统一 `safeFetch`。
- 未发现硬编码 API Key；未引入 `pdfjs-dist`、外部知识库或第三方绘图库；直角引号检索为 0。
- 本机未配置真实 DeepSeek / Qwen-VL Key，未进行真实扣费联调；未配置 Key 的降级链路已完整实测。

---

## 四、主要改动文件

- `src/types/study.ts`
- `src/store/AppContext.tsx`
- `src/services/aiClient.ts`
- `src/data/module5Demo.ts`（新增）
- `src/components/HandwritingPad.tsx`（新增）
- `src/pages/QuizMe.tsx`
- `PROJECT_NOTES.md`
- `docs/collab/TRAE_REPORT.md`

---

## 五、给 Reviewer 的复核建议

1. 在平板或触摸屏笔记本上用真实触屏笔书写：首次落笔后确认工具栏出现“已识别触屏笔 · 防误触已开启”，手掌贴屏不产生笔迹、页面不滚动。
2. 反复切换“横线 / 方格 / 纯白”底纸、窗口缩放与画布加高，确认已写笔迹不丢失、橡皮擦不会擦掉底纸网格。
3. 反复切换同一错题的“已掌握 / 待复盘”，确认 92 分等封顶场景下掌握度严格对称回退（不再固定 -6）。
4. 关闭“防手掌误触”后用触屏手机手指书写，确认可正常草稿。
5. 配置真实 Qwen-VL Key 并关闭视觉演示模式，导出手写图，确认徽章切换为“Qwen-VL 实时批改”，步骤状态全部合法。
6. 切换金融学、英语 CET-4 / CET-6 / IELTS 与不同难度、不同题型组合，确认出题与批改均正常，刷新后错题与掌握度持久保留。
7. 模块 6 打包前统一处理 KaTeX chunk 拆包与既有 lint warning，本阶段未做无关重构。

---

## 六、本次未做（严格遵守阶段边界）

- 未集成 PWA manifest / service worker、Electron 主进程或 Windows 安装包。
- 未新增外部知识库、PDF 导入、真实 API Key 或任何新 npm 依赖。
- 未做 KaTeX 拆包优化。
