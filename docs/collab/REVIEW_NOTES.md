# 第 1 阶段架构顾问审查记录（REVIEW_NOTES）

- 审查日期：2026-12-13
- 审查对象：`main` 分支第 1 阶段交付（对应 `docs/collab/TRAE_REPORT.md`）
- 审查方式：完全只读审查源码与配置（严守比赛红线，未修改任何项目业务代码）
- 总体结论：**验收通过（带 5 项轻度前置修复项，已合并入第 2 阶段任务单顺手修补）**

---

## 一、核心合规与规格核对结果

| 检查项 | 结果 | 核对依据 |
| --- | --- | --- |
| 彻底删除外部知识库与 PDF 导入 | 通过 | `package.json` 无 `pdfjs-dist`，全仓无“导入知识库/上传 PDF”入口与残留代码 |
| 三大固定内置学科 | 通过 | `src/types/study.ts` 与 `src/data/curriculum.ts` 锁定 `finance`、`advanced_math`、`english`（含 `cet4` / `cet6` / `ielts`） |
| 本/研年级硬性枚举 | 通过 | `GradeLevel` 严格限定 `undergrad_1`~`undergrad_4`、`grad_1`~`grad_3`，账号切换与设置页一致 |
| 双模型配置与请求收口 | 通过 | 全仓无组件内散落 `fetch`，全部收口在 `src/services/aiClient.ts`；DeepSeek 连通性测试 + Qwen-VL 槽位与高保真 Mock 兜底齐备 |
| 密钥安全与免登录体验 | 通过 | 全仓扫描无硬编码 API Key；首次打开免登录直接进入游客模式，本地账号 API Key 加密存储 |
| 工程构建与合规建档 | 通过 | `tsc -b && vite build` 零错误；`PROJECT_NOTES.md` 已记录开发过程、开源依赖与外部服务说明 |

---

## 二、检出的 5 处轻度瑕疵（纳入第 2 阶段前置修复项）

1. **英语大纲预览为空（功能瑕疵）**：
   - `src/data/curriculum.ts:106-110` 的 `getChapters(subjectId, direction)` 在学科含 `directions` 且 `direction` 未传时，执行 `c.direction === undefined` 过滤返回空数组；
   - `src/pages/SubjectDiagnostic.tsx:13` 调用 `getChapters(subject)` 未传子方向，导致点击“英语”卡片时大纲列表为空。
2. **KaTeX 公式 JSX 双反斜杠转义瑕疵**：
   - `src/pages/Overview.tsx:145,147` 在 JSX 普通双引号字符串属性中写入 `text="...$\\lim...$"`（实际写了双反斜杠 `\\lim`、`\\int`）。JSX 普通双引号属性不会把 `\\` 转义为单 `\`，会原样传给 KaTeX 导致渲染异常（需同步排查 `src/pages/Mistakes.tsx`）。
3. **文案残留 7 处直角引号（规范瑕疵）**：
   - `AGENTS.md` 规定全站界面与文档严禁使用直角引号，实查以下 7 处需统一替换为中文双引号或不加引号：
     - `src/pages/Overview.tsx:156`
     - `src/pages/Settings.tsx:172`、`src/pages/Settings.tsx:313`
     - `src/services/aiClient.ts:77`、`src/services/aiClient.ts:242`、`src/services/aiClient.ts:243`
     - `PROJECT_NOTES.md:17`
4. **设置页保存 DeepSeek 时的状态串联与冗余提示**：
   - `src/pages/Settings.tsx:103` 保存 DeepSeek 时传入了未保存的 Qwen 表单本地状态 `qwDemo || !qwKey`，应改为保留原 `ai.qwenVisionDemoMode`；
   - `src/pages/Settings.tsx:421` 的 `GOAL_LABELS` 提示文案与安全说明无关，建议移除以保持界面极简。
5. **依赖分组规范**：
   - `package.json` 中 `idb` 当前位于 `devDependencies`，建议移至 `dependencies`（运行态依赖）并同步更新 `PROJECT_NOTES.md`。
