# TRAE 阶段工作报告

> 项目：StudyFlow AI（极简 AI 学习助手）· 2026 TRAE AI 全国大学生创造力大赛
> 阶段：模块 4（错题试卷分析 + 课堂内容与公式总结）
> 日期：2026-12-13

---

## 一、阶段目标与范围

依据 `AGENTS.md` 与 `docs/collab/NEXT_TASK.md`，本阶段完成：

1. 1 项前置微修：新课打卡同步推进“当前进度”章节显示。
2. IndexedDB 图片存储与前端 Canvas 图片压缩。
3. 错题试卷视觉分析：Qwen-VL 真实请求协议 + 未配置 / 演示开关时按学科定制的高保真 Mock。
4. 错题收录、掌握度扣分、复盘状态切换与掌握度回升的双向联动。
5. 课堂文本清洗、DeepSeek 提炼与本地演示兜底，输出知识大纲、公式速查卡与高频考点。
6. 双 Tab 极简工作区：错题试卷分析与错题本、课堂总结与公式速查卡。

严格未进入模块 5（出题考考我、手写画板）与模块 6（PWA、Electron），未引入外部知识库、PDF 解析或新 npm 依赖。

---

## 二、完成情况

### 2.1 前置微修（1 项，完成）

| 项目 | 位置 | 处理结果 |
| --- | --- | --- |
| 新课打卡同步推进章节进度 | `src/store/AppContext.tsx` | `new_chapter` 完成时比较章节 `order` 与当前进度，若更靠后则同步 `currentChapterId`，首页“当前进度”与已学知识点数一致 |

### 2.2 IndexedDB 与图片压缩（完成）

- 新增 `src/lib/mediaDb.ts`
  - 数据库 `studyflow_media_v1`、对象仓库 `images`，按 `{ id, accountId, dataUrl, createdAt }` 存储错题原图。
  - 提供 `saveMediaImage / getMediaImage / deleteMediaImage / deleteAccountMedia`。
  - 不支持 IndexedDB 时降级为内存 Map，页面不白屏。
  - `deleteAccount(id)` 同步触发 `deleteAccountMedia(id)`（静默 catch）。
- 新增 `src/lib/imageUtils.ts`
  - `compressImageFile(file, maxEdge = 1280, quality = 0.82)`：等比缩放并压缩为 JPEG DataURL，减少识图 Token 与超时风险。
  - `createDemoMistakeImage(subjectId, direction?)`：离屏 Canvas 绘制高数 / 金融 / CET-4 / CET-6 / IELTS 示例错题图，一键体验完整闭环。

### 2.3 数据契约与持久化（完成）

- `src/types/study.ts`
  - `MistakeRecord` 增加 `direction / imageKey / userNote / penaltyApplied / masteredBonusApplied`，`imageDataUrl` 改为可选仅兼容旧数据。
  - 新增 `FormulaItem`；`LectureNote` 增加 `direction / title / chapterTitle / formulaItems / sourceType`。
  - `AccountStudyData` 增加 `mistakes / lectureNotes`，`createEmptyAccountStudyData` 同步补空数组。
- `src/lib/storage.ts`
  - `loadStudyStore` 为旧账号数据补齐 `mistakes: []`、`lectureNotes: []`，升级不崩溃。

### 2.4 AppContext 方法（完成）

- `getMistakes(subjectId?, direction?)`、`getLectureNotes(subjectId?, direction?)`：按账号、学科、英语子方向过滤并按时间倒序。
- `addMistakeRecord(record, imageDataUrl?)`
  - 图片写 IndexedDB，LocalStorage 只存 `imageKey` 与结构化文字。
  - 每个关联知识点扣 8 分（最低 15 分），低于 60 分标记薄弱，更新最近练习时间。
  - 未初始化画像时从大纲初始化（游客使用示例画像），保证首页与课表立即可见。
- `updateMistakeStatus(mistakeId, status)`
  - 首次切至 `mastered`：每个关联知识点 +6 分（封顶 95），记录 `masteredBonusApplied`。
  - 从 `mastered` 切回：按记录对称回退，反复切换不刷分。
- `deleteMistakeRecord`：删除元数据并清理 IndexedDB 图片。
- `addLectureNote / deleteLectureNote`：课堂总结归档与删除。

### 2.5 AI 服务层（完成）

- `src/services/aiClient.ts` 新增 `analyzeMistakeImage(params, qwenConfig, forceDemo?)`
  - 仅当未强制演示且 Qwen-VL 已配置时调用 `callQwenVision`。
  - 要求返回严格 JSON `{ recognizedLatex, errorDiagnosis, standardSolution, knowledgeIds }`，复用 `extractJSON`，校验 `knowledgeIds` 必须全部来自本学科真实知识点。
  - 未配置、开启视觉演示模式或请求 / 解析失败时，自动降级 `src/data/module4Demo.ts` 的分学科 Mock，标注 `isDemo: true`。
- `src/services/aiClient.ts` 新增 `summarizeLectureText(params, deepseekConfig)`
  - 返回严格 JSON `{ title, chapterId, outline, formulaItems, highFreqPoints }`，校验 `chapterId` 属于本学科章节，结构化公式卡剥离首尾 `$`。
  - 未配置、请求失败或结构不合规时降级本地演示，标注 `sourceType: 'demo'`。
- 新增 `src/data/module4Demo.ts`
  - 错题演示按三大纲与英语三子方向定制，含真实 LaTeX 错因与标准解析，知识点通过名称在运行时解析真实 id。
  - 课堂总结演示含大纲、4 张公式 / 结构卡、高频考点与示例课堂文本。
- 新增 `src/lib/subtitle.ts`
  - 剥离 `.srt` 序号、时间轴与 HTML 标签，合并连续重复行；超过 12000 字截断并提示；仅接受 `.srt / .txt / .md`。

### 2.6 页面工作区（完成）

- `src/pages/Mistakes.tsx` 重写为双 Tab：
  - 顶部：三大学科切换、英语 CET-4 / CET-6 / IELTS 子方向切换、双 Tab 计数徽章。
  - Tab 1：选择 / 拖拽 / 拍照上传、一键示例错题图、可选卡壳点、AI 识别（模式徽章）、识别结果预览、知识点微调勾选、收录扣分、状态筛选、缩略图大图预览、三段复盘状态与删除。
  - Tab 2：上传字幕 / 讲义或粘贴文本、一键示例课堂文本、可选关联章节、提炼、知识大纲、公式速查卡（KaTeX + 一键复制）、高频考点、历史总结回看与删除。
  - 明确提示“视觉演示模式（Mock Demo），待配置 Qwen-VL API Key 后零改动切换实时识图”。

---

## 三、自检与浏览器实测

### 3.1 构建与静态检查

- `npm run build`：TypeScript 编译与 Vite 生产构建通过，零错误；仅 KaTeX 相关 chunk 大于 500 kB 的非阻塞提示。
- `npm run lint`：0 error；2 条 warning 与第 3 阶段一致（既有 `Settings.tsx` 状态同步提示、`AppContext.tsx` Fast Refresh 提示），本阶段新增代码零 warning。

### 3.2 错题闭环实测（浏览器）

- 进入 `/mistakes`，高数学科点击“加载示例错题图体验”，Canvas 示例试卷图正常显示。
- 点击“AI 识别题目与错因分析”，出现“视觉演示结果”徽章与识别题干“求不定积分：∫ x cos x dx”，错因诊断与标准解析均为 KaTeX 正常渲染，无裸反斜杠。
- 点击“收入错题本并扣减掌握度（-8 分）”，提示“已收录至错题本，关联知识点掌握度已更新”，列表变为“共 1 道，待复盘 1 道”，新卡片含 LaTeX 题干与“待复盘”状态。
- 页面无红色报错；错题图片已写入 IndexedDB，刷新后仍可由 `imageKey` 异步加载。

### 3.3 课堂总结闭环实测（浏览器）

- 切换到“课堂总结与公式速查卡”，点击“填入本学科示例课堂文本”，文本框载入清洗后的字幕文本。
- 点击“提炼知识大纲与公式速查卡”，生成：核心知识大纲 5 条、公式速查卡 4 张（牛顿—莱布尼茨公式、定积分换元、分部积分、反常积分定义）、高频考点 3 项。
- 历史课堂总结由 0 条增至 1 条，标题为“定积分的换元法与分部积分 · 课堂总结”；复制公式按钮可用，页面无红色报错。

### 3.4 安全与排版复查

- `fetch(` 全仓检索仅命中 `src/services/aiClient.ts` 的统一 `safeFetch`。
- 未发现硬编码 API Key；未引入 `pdfjs-dist` 或外部知识库；直角引号检索为 0。
- 本机未配置真实 Qwen-VL / DeepSeek Key，未进行真实扣费联调；未配置 Key 的降级链路已完整实测。

---

## 四、主要改动文件

- `src/types/study.ts`
- `src/lib/storage.ts`
- `src/lib/mediaDb.ts`（新增）
- `src/lib/imageUtils.ts`（新增）
- `src/lib/subtitle.ts`（新增）
- `src/data/module4Demo.ts`（新增）
- `src/services/aiClient.ts`
- `src/store/AppContext.tsx`
- `src/pages/Mistakes.tsx`
- `PROJECT_NOTES.md`
- `docs/collab/TRAE_REPORT.md`

---

## 五、给 Reviewer 的复核建议

1. 配置真实 Qwen-VL Key 并关闭视觉演示模式，上传试卷照片，确认识别来源徽章切换为“Qwen-VL 实时识图”，并检查返回的 `knowledgeIds` 是否全部来自当前学科大纲。
2. 反复切换同一错题的“已掌握 / 待复盘”，核对关联知识点分数始终 `+6 / -6` 对称，`masteredBonusApplied` 正确记录。
3. 在个人账号未摸底状态收录错题，确认对应知识点被标记已学、分数降至 15 分并出现在首页薄弱列表。
4. 上传超过 12000 字的 `.srt` 文件，确认温和截断提示且提炼不报错；上传 PDF 应被明确拒绝。
5. 切换英语 CET-4 / CET-6 / IELTS 与两个本地账号，确认错题与课堂总结数据完全隔离。
6. 模块 6 打包前再统一处理 KaTeX chunk 拆包与既有 lint warning，本阶段未做无关重构。

---

## 六、本次未做（严格遵守阶段边界）

- 未实现“出题考考我”、平板触屏笔手写画板或逐行批改。
- 未集成 PWA、Electron 或 Windows 安装包。
- 未新增外部知识库、PDF 导入、真实 API Key 或任何新 npm 依赖。
