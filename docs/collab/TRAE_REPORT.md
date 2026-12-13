# TRAE 阶段工作报告

> 项目：StudyFlow AI（极简 AI 学习助手）· 2026 TRAE AI 全国大学生创造力大赛
> 阶段：模块 2（三大学科选择 + 本/研调研 + 已学进度点选 + 定向摸底闭环）
> 日期：2026-12-13

---

## 一、阶段目标

依据 `docs/collab/NEXT_TASK.md`，本阶段需先完成 5 项前置代码卫生修复，再完整交付模块 2 的业务闭环：

1. 三大学科选择（含英语 CET-4 / CET-6 / IELTS 子方向）。
2. 本/研年级 + 目标 + 每日时长 + 痛点调研。
3. 在总大纲中勾选当前已学到的章节，已学部分纳入摸底、未学部分留待排课。
4. 调用 DeepSeek 定向生成 5 题摸底（仅覆盖已学范围），未配置 Key 或请求失败时降级本地示范题库。
5. 自动批改 + 掌握度画像初始化 + 诊断报告，并联动到学习概览。

---

## 二、完成情况（对照 NEXT_TASK 逐项核验）

### 2.1 前置修复（5 项，全部完成）

| 项 | 位置 | 处理 |
| --- | --- | --- |
| `getChapters` 默认子方向 | `src/data/curriculum.ts` | 改为 `direction ?? curriculum.directions[0]`，英语未传方向时回退 cet4 |
| JSX 双反斜杠公式 | `Overview.tsx`、`Mistakes.tsx` | `text="...$\\lim..."` 改为 JS 字符串表达式 `text={'...$\\lim...'}`，确保 KaTeX 收到单反斜杠 |
| 直角引号 | 全仓 7 处 | 统一替换为中文双引号“”，复查 grep 为 0 |
| Settings 保存瑕疵 | `src/pages/Settings.tsx` | 保存时以 `ai.qwenVisionDemoMode` 作为视觉演示真值；移除冗余 `GOAL_LABELS` 提示行与未使用 import |
| idb 依赖分组 | `package.json` | 由 devDependencies 迁至 dependencies（运行时依赖），`npm install` 同步 lock |

### 2.2 三大学科大纲扩充（完成）

- 金融学：6 章 → **8 章 38 个知识点**（货币制度、利率与收益率曲线、金融市场、公司金融、投资学、固定收益与衍生品、商业银行与风险管理、央行货币政策与国际金融）。
- 高等数学：7 章 → **9 章 43 个知识点**（函数与极限、导数与微分、中值定理与导数应用、不定积分、定积分、定积分应用、多元函数微积分、无穷级数、常微分方程）。
- 英语：保留 CET-4 / CET-6 / IELTS 三子方向，共 **13 个章节组 39 个知识点**。
- 新增 `progressKey(subjectId, direction?)`（存储隔离键）与 `isChapterLearned` 工具；ID 命名保持兼容。

### 2.3 AI 摸底服务层（完成）

- `src/services/aiClient.ts` 新增 `generateDiagnosticQuiz(params, deepseek)`：
  - 构造限定已学范围的中文 Prompt，要求模型返回严格 JSON（5 道四选一单选，含题干 / 知识点 id / 选项 / 正确项索引 / 解析）。
  - 健壮 JSON 提取：去除 ``` 代码块围栏、截取首尾括号、兼容外层对象或数组。
  - 题目规范化：校验知识点不超纲（非法 id 按名称回退、再回退首个已学知识点），答案索引规范化（数字 / 数字字符串 / 选项文本匹配）。
  - 降级策略：未配置 / 未启用 DeepSeek 或请求报错、解析失败 → 自动走本地示范题库并标注来源（`source: 'demo'`），不向上抛错。
- 新增 `src/data/diagnosticDemo.ts`：金融学 / 高数 / 英语三子方向示范题库，题目按“章节序号 + 知识点名称”在运行时解析到真实知识点 id（避免与大纲 id 硬耦合），仅从已学章节抽 5 题，不足循环补足。

### 2.4 纯前端批改与掌握度初始化（完成）

- 新增 `src/lib/diagnostic.ts`（纯函数，无网络依赖）：
  - `gradeQuestion`：单选按选中项索引与正确项索引判分。
  - `buildMasteryFromDiagnostic`：未学章节 mastery=0 且不薄弱；已学被抽中且答对 82~90 分、答错 35~45 分并标记薄弱；已学未抽中按本次整体正确率估算 50~80 分（<60 标记薄弱）；得分用知识点 id 哈希稳定取整，刷新不变。
  - `buildDiagnosticReport`：生成整体得分、各知识点得分映射、薄弱点列表与中文文字评估。

### 2.5 数据契约与按账号隔离持久化（完成）

- `src/types/study.ts`：`DiagnosticQuestion` 扩充 `type / options / explanation / knowledgeName / userCorrectnessNote`；`DiagnosticSurvey` 增加 `painPoint`；新增 `AccountStudyData`。
- `src/lib/storage.ts`：新增 `studyflow_study_data_v1`，按账号 id 隔离存储 `progressByKey / knowledgeByKey / diagnostics`（保留最近 10 条）。
- `src/store/AppContext.tsx`：挂载 studyData，暴露 `getProgress / saveProgress / getKnowledgeNodes / saveDiagnosticResult / getLatestDiagnostic`；切换账号自动隔离；游客未摸底兼容演示数据，个人账号未摸底返回空数组。

### 2.6 页面与真实数据联动（完成）

- `src/pages/SubjectDiagnostic.tsx` 重写为极简 4 步向导：
  1. 选择学科（英语含子方向）；
  2. 年级（本科 / 研究生分组，个人账号修改同步账号资料）+ 目标 + 每日时长 + 痛点；
  3. 勾选进度终点（已学 / 未学可视化，实时显示已学 / 未学知识点计数）；
  4. 5 题作答（选项点击 + 作答进度）→ 提交后展示诊断报告（得分、逐题复盘含正确答案高亮与解析、掌握度画像、薄弱点列表）。
  - 提供“查看上次报告 / 重新摸底 / 前往课表 / 查看概览”导航。
- `src/pages/Overview.tsx` 重写：掌握度圆环仅统计已学知识点均值；展示已学知识点数、当前进度章节、薄弱知识点数与 Top 5；支持英语子方向切换；个人账号未摸底展示引导卡片。

---

## 三、自检结果

- `npm run build`：TypeScript 编译 + Vite 打包 **零错误**（仅保留 KaTeX 字体导致的 chunk 体积提示，与第 1 阶段一致，非阻塞）。
- `npm run lint`（oxlint）：**0 error**；2 条 warning 均为第 1 阶段已存在于 `Settings.tsx` 的 `react/set-state-in-effect` 提示，**本阶段新增代码零警告**。
- 开发服务器冒烟：`http://localhost:5173` 返回 200，`/src/main.tsx` 与 `/src/pages/SubjectDiagnostic.tsx` 模块均成功转换，应用挂载无运行时致命错误。
- 全仓直角引号复查：0 处。

---

## 四、给 Reviewer 的复核建议

1. **数据隔离**：在设置页新建第二个个人账号，分别为两个账号做不同学科的摸底，确认 `getKnowledgeNodes` / `getProgress` 返回互不串号（LocalStorage `studyflow_study_data_v1` 按 accountId 分桶）。
2. **降级链路**：游客模式（无 Key）走 `/subject` 完成摸底，确认题目来源显示“演示题库模式”且能正常批改出报告；在设置页填入可用 DeepSeek Key 后重做，确认来源切换为“DeepSeek 实时出题”且不超纲。
3. **进度不超纲**：在第 3 步只勾选到靠前章节（如高数第 2 章），生成的 5 题应全部来自第 1~2 章知识点。
4. **概览联动**：摸底提交后立即跳 `/overview`，确认掌握度圆环、已学 / 薄弱计数、Top 5 与报告一致；切换英语子方向时数据随之切换。
5. **公式渲染**：摸底题 / 解析中的 `$...$` 与 `$$...$$` 应正确渲染，无裸露反斜杠或白屏。
6. **遗留（非本阶段范围）**：`npm run build` 的 chunk >500kB 提示建议在模块 6 打包前通过动态导入拆包优化；`Settings.tsx` 的 2 条 `set-state-in-effect` 警告为既有模式，可在后续重构时一并处理。

---

## 五、本次未做（严格遵守阶段边界）

- 未生成真实学习计划（模块 3 范围，当前 `/plan` 仍为游客示例课表）。
- 未触碰错题分析 / 课堂总结 / 出题考考我 / PWA / Electron（模块 4~6 范围）。
- 未对已运行正常的模块 1 做过度重构（除 NEXT_TASK 明确要求的 5 项前置修复外）。
