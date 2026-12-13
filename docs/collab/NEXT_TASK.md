# 第 4 阶段任务单（NEXT_TASK）— 1 项小微修 + 错题试卷分析与错题本（Qwen-VL/Mock + IndexedDB）+ 课堂总结与公式速查卡（DeepSeek）

- 签发日期：2026-12-13
- 对应模块：模块 4（错题试卷分析 + 课堂内容与公式总结）
- 赛事截止日：2026-12-25（剩余 12 天）

> **TRAE CN 省积分操作指引（3500 积分预算必看）**
> - **是否新开 TRAE 会话**：**强烈建议新开一个干净的 TRAE 会话**再发送执行提示词，切断第 3 阶段长上下文，最省积分。
> - **建议模型档位**：本阶段首次正式启用 `idb`（IndexedDB 图片存储）、封装图片压缩、打通 Qwen-VL 视觉分析（含高保真分学科 Mock 兜底）+ 掌握度联动扣分/复盘回升 + DeepSeek 课堂字幕/讲义公式卡片提炼，建议使用 **主力强编程档模型** 一次成型；完成后如仅微调小样式再切回 **轻量/快速档**。
> - **核心合规与暂跳过充值红线**：
>   - **严禁引入外部知识库或 `pdfjs-dist` 等 PDF 解析依赖**；课堂总结仅读取纯文本（`.srt` / `.txt` / `.md` 或直接粘贴）。
>   - **现阶段暂跳过通义千问 Qwen-VL 充值与真实扣费联调**：必须把 `callQwenVision` 真实请求协议完整写好，未填写 Qwen-VL Key 或开启视觉演示模式时，自动走**按三大学科定制的高保真本地 Mock 批改**，后续用户充值填 Key 后零代码改动直接切换实时识图。
>   - **范围边界**：严禁越界实现第 5 阶段（出题考考我、平板触屏笔手写画板）或第 6 阶段（PWA、Electron 打包）。

---

## 一、前置微修（1 项，约 1 分钟）

- **新课打卡同步推进章节进度显示（`src/store/AppContext.tsx`）**：
  - 在 `toggleStudyTask` 中，当 `task.type === 'new_chapter' && completing && task.chapterId` 激活该章知识点时，查找该章在当前学科（及英语子方向）大纲中的 `order`；
  - 若当前 `progressByKey[key]` 不存在，或该章 `order` 大于当前进度章节的 `order`，同步更新 `progressByKey[key]` 的 `currentChapterId` 为 `task.chapterId`，使首页概览的“当前进度”与已学知识点数完全一致。

---

## 二、第 4 阶段核心功能需求（模块 4：错题试卷分析 + 课堂内容与公式总结）

### 2.1 IndexedDB 图片存储与前端图片压缩（`src/lib/mediaDb.ts` + `src/lib/imageUtils.ts`）
- **新增 `src/lib/mediaDb.ts`（使用已安装的 `idb` 包）**：
  - 打开 IndexedDB 数据库（如 `studyflow_media_v1`，对象仓库 `images`），按 `{ id, accountId, dataUrl, createdAt }` 存储错题原图，避免大体积 base64 撑爆 LocalStorage 5MB 上限；
  - 提供清晰异步 API：`saveMediaImage(id, accountId, dataUrl)`、`getMediaImage(id)`、`deleteMediaImage(id)`、`deleteAccountMedia(accountId)`；
  - 在 `AppContext.tsx` 的 `deleteAccount(id)` 中顺手触发 `deleteAccountMedia(id)`（静默 catch），确保删号后图片存储一并清空；
  - 若运行环境不支持 IndexedDB（极少数隐私模式），平滑降级为内存 Map 或压缩后小图兜底不白屏。
- **新增 `src/lib/imageUtils.ts`（纯浏览器 Canvas 压缩 + 示例错题图生成）**：
  - `compressImageFile(file: File, maxEdge = 1280, quality = 0.82): Promise<string>`：把用户上传的 JPG / PNG / WebP 照片等比缩放并压缩为 DataURL（兼顾清晰度与体积，后续给 Qwen-VL 识图也更省 Token、不超时）；
  - `createDemoMistakeImage(subjectId, direction?): string`：用离屏 Canvas 实时绘制一张极简白底黑字“模拟手写/试卷错题预览图” DataURL（例如高数积分题、金融现值/久期题、英语长难句题），供“一键填入示例错题图”功能使用，让评委即使本地没有试卷照片也能 1 秒体验完整图文识别闭环！

### 2.2 数据契约微扩充与持久化（`src/types/study.ts`、`src/lib/storage.ts`、`src/store/AppContext.tsx`）
在保持向后兼容的前提下做最小扩充：
- `MistakeRecord` 可选补充字段：
  - `direction?: EnglishDirection`（支持英语子方向筛选与联动）
  - `imageKey?: string`（IndexedDB 图像键；保留 `imageDataUrl` 为可选或缩略/展示兼容，持久化到 LocalStorage 时**绝不存几百 KB 大图**，只存轻量 `imageKey` 与结构化文字，页面展示时按 `imageKey` 从 IndexedDB 异步加载）
  - `userNote?: string`（用户补充的卡壳点/自述错因）
  - `penaltyApplied?: number`（收录时对每个关联知识点实际扣减的分数记录，如 8 分）
  - `masteredBonusApplied?: number`（标记“已掌握”时回升的分数记录，如 6 分，防止反复切换状态刷分）
- `LectureNote` 可选补充字段：
  - `direction?: EnglishDirection`
  - `title?: string`（课堂总结标题）
  - `chapterTitle?: string`
  - `formulaItems?: Array<{ name: string; latex: string; note: string }>`（结构化公式速查卡片，同时兼容填充 `formulaCards: string[]`）
  - `sourceType?: 'deepseek' | 'demo'`（标注 DeepSeek 实时提炼或演示模式）
- `AccountStudyData` 增加字段（并在 `loadStudyStore` 与 `createEmptyAccountStudyData` 中做向后兼容默认 `[]`）：
  - `mistakes: MistakeRecord[]`
  - `lectureNotes: LectureNote[]`
- `AppContext` 新增方法：
  - `getMistakes(subjectId?, direction?)`
  - `addMistakeRecord(record, imageDataUrl?)`：保存原图到 IndexedDB + 落盘错题元数据 + **自动扣减对应 `KnowledgeNode.masteryScore`**（每关联知识点 `-8` 分，最低 `15` 分，若 `< 60` 自动设 `isWeak = true`，并确保若个人账号此前未初始化该学科节点则先从大纲初始化对应节点为 `isLearned: true` 再扣分，保证首页概览与后续排课立即可见！）；
  - `updateMistakeStatus(mistakeId, status: MistakeReviewStatus)`：切换 `pending` / `reviewing` / `mastered`；当首次切至 `mastered` 时，给关联知识点回升 `+6` 分（封顶 `95`，重新计算 `isWeak`）并记录 `masteredBonusApplied`；从 `mastered` 切回 `pending`/`reviewing` 时对称回退 `masteredBonusApplied`，杜绝反复切换刷分；
  - `deleteMistakeRecord(mistakeId)`：删除错题元数据并同步清理 IndexedDB 图片；
  - `getLectureNotes(subjectId?, direction?)`、`addLectureNote(note)`、`deleteLectureNote(noteId)`。

### 2.3 统一 AI 错题视觉分析 & 课堂文本总结服务（`src/services/aiClient.ts` + `src/data/module4Demo.ts`）
所有大模型网络请求必须严格收口在 `src/services/aiClient.ts`，禁止在组件里写 `fetch`：
1. **错题试卷视觉分析 `analyzeMistakeImage(params, qwenConfig, forceDemo)`**：
   - 入参：图片 DataURL、`subjectId`、`direction`、`gradeLabel`、当前学科的可用知识点列表（供模型直接匹配真实 `knowledgeIds`）、用户可选备注 `userNote`；
   - **真实模式判断**：仅当 `!forceDemo && isModelConfigured(qwenConfig)` 时，调用 `callQwenVision` 发送结构化 Prompt，要求返回严格 JSON：`{ recognizedLatex, errorDiagnosis, standardSolution, knowledgeIds }`，复用 `extractJSON` 清洗并校验 `knowledgeIds` 必须全部来自当前学科大纲真实节点；
   - **暂跳过千问充值时的默认高保真降级（`src/data/module4Demo.ts`）**：
     - 当未填 Qwen-VL Key、开启了“视觉演示模式”或请求报错时，自动根据当前所选学科（金融学 / 高等数学 / 英语 CET-4 / CET-6 / IELTS）返回贴合该学科、含真实 LaTeX 公式（高数/金融）或长难句/语法结构（英语）、错因诊断、标准解析与**真实匹配本学科大纲 `knowledgeIds`** 的结构化分析结果，标注 `isDemo: true`；
     - 界面明确提示：“当前为视觉演示模式（Mock Demo），已完整演示错因分析与掌握度扣分联动；待充值配置通义千问 Qwen-VL API Key 后零改动切换实时识图。”
2. **课堂内容与公式总结 `summarizeLectureText(params, deepseekConfig)`**：
   - 新增纯前端字幕清洗工具（可放 `src/lib/subtitle.ts`）：解析上传的 `.srt` / `.txt` / `.md` 文件，自动剥离 `.srt` 编号行与 `00:01:23,450 --> 00:01:26,100` 时间轴，合并为干净课堂文本；支持字符截断保护（如超过 12000 字时温和提示并截取前 12000 字，防止超长上下文报错）；
   - 入参：清洗后的课堂文本、`source`（如文件名或“粘贴网课笔记”）、`subjectId`、`direction`、`gradeLabel`、用户指定或可选关联的章节清单；
   - 当 `isModelConfigured(deepseekConfig)` 时，调用 `chatDeepSeek` 要求返回严格 JSON：`{ title, chapterId, outline: string[], formulaItems: [{ name, latex, note }], highFreqPoints: string[] }`，复用 `extractJSON` 校验；
   - 未填 DeepSeek Key、游客模式或请求失败时，自动降级为 `module4Demo.ts` 的**按当前学科与文本关键词适配的高保真本地总结演示结果**（含真实 KaTeX 公式卡片，英语科目则为“核心句型 / 写作模板 / 语法结构卡片”），标注 `sourceType: 'demo'`。

### 2.4 完整实现 `src/pages/Mistakes.tsx`（极简双 Tab 工作区）
保持浅色高对比极简风，桌面端与移动端自适应：
- **顶部区域**：学科切换（金融学 / 高等数学 / 英语 + 英语 `CET-4 / CET-6 / IELTS` 子方向切换）+ 清晰的双标签页切换：
  - Tab 1：**错题试卷分析与错题本**（带当前学科待复盘计数徽章）
  - Tab 2：**课堂总结与公式速查卡**（带已保存笔记计数徽章）
- **Tab 1（错题试卷分析与错题本）**：
  1. **上传与诊断区**：
     - 图片选择区（支持点击选择 / 拖拽上传 JPG/PNG/WebP，手机端支持拍照选取）+ **一键“加载示例错题图体验”按钮**（立刻生成对应学科的示例错题图预览）；
     - 可选输入框：“补充我的卡壳点或错误思路（可选）”；
     - 主按钮：“AI 识别题目与错因分析”（带当前模式状态提示：视觉演示模式 Mock / Qwen-VL 实时识图）。
  2. **诊断结果预览与入库确认卡**：
     - 展示识别出的题干（KaTeX `MathText` 渲染）、错因诊断、标准解析；
     - 展示匹配到的关联知识点标签，并允许用户微调勾选本学科其他知识点；
     - 主按钮：“收入错题本并扣减掌握度（-8 分）”→ 点击后写入 IndexedDB 与账号状态，给出清晰联动反馈（“已收录至错题本，关联知识点掌握度已更新，首页与课表将优先复盘”）。
  3. **错题本列表区**：
     - 状态筛选器（全部 / 待复盘 / 复盘中 / 已掌握）；
     - 错题卡片展示缩略图（点击可查看大图弹窗）、LaTeX 题干、关联知识点、演示/真实模式角标、复盘状态三段切换按钮（切至“已掌握”时提示“已掌握，关联知识点掌握度 +6 分”）以及删除按钮。
- **Tab 2（课堂总结与公式速查卡）**：
  1. **课堂文本导入与提炼区**：
     - 支持上传 `.srt` / `.txt` / `.md` 文件（提示“仅支持纯文本字幕或讲义，不解析 PDF”）或直接粘贴网课笔记/课堂逐字稿；
     - 提供一键“填入本学科示例课堂文本”按钮，方便评委零准备体验；
     - 可选选择关联章节（也可默认“由 AI 自动匹配章节”）；
     - 主按钮：“提炼知识大纲与公式速查卡”。
  2. **总结展示与历史公式卡库**：
     - 当前总结结果分成 3 个清爽板块：**核心知识大纲**（有序列表）、**重要公式 / 核心结构速查卡片**（响应式 2 列卡片网格，KaTeX 渲染公式 + 名称 + 适用条件，支持一键复制 LaTeX 源码）、**高频考点**（简洁标签）；
     - 下方列出该学科已保存的课堂总结历史卡片，点击可切换回看，支持删除。

---

## 三、本阶段自检与交接标准

1. **构建与静态检查**：运行 `npm run build`（`tsc -b && vite build`）和 `npm run lint`，零 error，新增代码零 warning。
2. **核心链路自测（必做）**：
   - **前置微修复查**：在 `/plan` 勾选完成一个未学章节的 `new_chapter` 任务后，切回 `/overview` 确认“当前进度”同步前进至该章；
   - **错题识别与掌握度联动**：在 `/mistakes` 选高等数学 → 点击“加载示例错题图体验” → 点击分析（确认走视觉演示模式 Mock、提示清晰、KaTeX 公式渲染无乱码无裸反斜杠）→ 点击“收入错题本并扣减掌握度” → 刷新浏览器确认错题与图片（来自 IndexedDB）仍完整显示 → 切到 `/overview` 确认对应知识点掌握度已扣分；回到错题本切换为“已掌握”确认分数回升，反复切换不刷分；
   - **课堂总结与公式卡片**：切换到 Tab 2 → 点击“填入示例课堂文本”或上传 `.srt` 字幕 → 生成大纲、KaTeX 公式卡片与高频考点 → 验证复制公式按钮正常、刷新后历史记录保留；
   - **多学科与账号隔离**：切金融学、英语 `IELTS` 均正常演示，新建本地账号后错题本与课堂总结互不串号；
   - **安全与红线复查**：0 硬编码 API Key、0 散落 `fetch`、0 `pdfjs-dist`、0 直角引号。
3. **报告与提交**：
   - 更新 `PROJECT_NOTES.md`（追加第 4 阶段开发过程、IndexedDB 方案说明、解决的问题与阶段勾选进度）；
   - 更新 `docs/collab/TRAE_REPORT.md`（记录本阶段改动文件、构建与实测结果、Qwen-VL Mock 与 DeepSeek 课堂总结说明）；
   - 复查无凭据泄露后 `git add`、`git commit`、`git push origin main`。
