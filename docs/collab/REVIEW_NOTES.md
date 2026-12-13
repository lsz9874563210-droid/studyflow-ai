# 架构顾问阶段审查记录（REVIEW_NOTES）

> 严格遵守比赛合规红线：所有审查均为完全只读检查，未直接修改仓库任何业务代码与工程文件。

---

## 第 2 阶段审查记录（2026-12-13）

- 审查对象：`main` 分支提交 `d860f73`（模块 2：三大学科摸底诊断闭环 + 5 项前置修复）
- 总体结论：**高质量验收通过（核心闭环与安全规范 100% 达标；仅检出 3 处极轻度体验细节，并入第 3 阶段前置微修）**

### 1. 核对结果汇总

| 检查项 | 结果 | 核对依据 |
| --- | --- | --- |
| 第 1 阶段 5 项前置修复 | 全部通过 | `getChapters` 默认回退首方向；JSX 双反斜杠已修复（扫描 0 处）；全仓直角引号扫描 0 处；`Settings.tsx` 保存与冗余项已清理；`idb` 已迁入 `dependencies` |
| 三大学科完整大纲 | 通过 | 金融学 8 章 38 知识点、高等数学 9 章 43 知识点、英语三子方向（CET-4/CET-6/IELTS）共 13 章节组 39 知识点，无外部知识库与 PDF 残留 |
| AI 出题与降级兜底 | 通过 | `aiClient.ts` 统一收口 `generateDiagnosticQuiz`，限定已学范围出 5 题，具备健壮 JSON 提取、防超纲校验与本地示范题库（`diagnosticDemo.ts`）无缝降级 |
| 批改、持久化与概览联动 | 通过 | `diagnostic.ts` 纯前端确定性判分与掌握度初始化；LocalStorage 按 `accountId` 隔离持久化；`Overview.tsx` 已真实联动已学掌握度、进度章节与英语子方向切换 |
| 安全与构建 | 通过 | 0 硬编码 Key、0 散落 `fetch`、`tsc -b && vite build` 零错误、`oxlint` 零 error 且新增代码零 warning |

### 2. 检出的 3 处轻度体验细节（列入第 3 阶段前置微修）

1. **游客模式调研年级无法切换**：`src/pages/SubjectDiagnostic.tsx:120-123` 的 `handleGradeChange` 在 `activeAccount.isGuest` 时直接跳过，且后续出题与报告直接读取 `activeAccount.grade`，导致评委在免登录游客模式下点击切换本/研年级不生效。建议引入局部 `surveyGrade` 状态，个人账号修改同步回写账号资料，游客模式修改也立即生效于本次摸底与报告。
2. **首次进入 `/subject` 未自动回填上次已选进度**：`src/pages/SubjectDiagnostic.tsx:81` 初始化 `currentChapterId` 为 `null`，仅在手动切换学科/子方向时才读 `getProgress`，用户从 `/overview` 回到 `/subject` 时默认学科上次勾选的章节不会自动回显。
3. **删除账号未清理学习状态缓存**：`src/store/AppContext.tsx:114-122` 的 `deleteAccount` 仅删除账号列表项，建议顺手清理 `studyStore[id]` 避免残留孤儿数据。

---

## 第 1 阶段审查记录（2026-12-13）

- 审查对象：`main` 分支第 1 阶段交付（模块 1：极简应用骨架与双模型配置）
- 总体结论：**验收通过**（当时检出的 5 项轻度瑕疵已在 `d860f73` 中全部修补完成）。
