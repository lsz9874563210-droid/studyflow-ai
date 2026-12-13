# 架构顾问阶段审查记录（REVIEW_NOTES）

> 严格遵守比赛合规红线：所有审查均为完全只读检查，未直接修改仓库任何业务代码与工程文件。

---

## 第 4 阶段审查记录（2026-12-13）

- 审查对象：`main` 分支提交 `a58f024`（模块 4：新课进度同步微修 + 错题试卷分析与错题本 + 课堂内容与公式速查卡）
- 总体结论：**高质量验收通过（IndexedDB 存图、图文双模型降级闭环、掌握度扣分/回升联动及安全规范全部达标；检出 2 处极小细节并入第 5 阶段前置微修）**

### 1. 核对结果汇总

| 检查项 | 结果 | 核对依据 |
| --- | --- | --- |
| 第 3 阶段前置微修 | 通过 | `AppContext.tsx` 的 `toggleStudyTask` 完成新课打卡时已同步推进 `progressByKey[key].currentChapterId` |
| IndexedDB 存图与前端压缩 | 通过 | `mediaDb.ts` 规范使用 `idb` 建库并按 `accountId` 索引，删号触发 `deleteAccountMedia`，不支持环境降级内存 Map；`Mistakes.tsx` 落盘只存 `imageKey`，未将大图塞入 LocalStorage；`imageUtils.ts` 实现等比压缩与示例错题图绘制 |
| 错题视觉分析与课堂总结 | 通过 | `aiClient.ts` 统一收口 `analyzeMistakeImage`（Qwen-VL 真实协议 + 暂跳过充值高保真分学科 Mock）与 `summarizeLectureText`（DeepSeek + 演示兜底）；`subtitle.ts` 清洗 `.srt / .txt / .md` 且明确拒绝 PDF |
| 闭环联动 | 通过 | 收录错题自动扣 8 分（保底 15）并更新首页与课表薄弱画像；切至“已掌握”回升 6 分（封顶 95），切回对称回退 |
| 安全、排版与构建 | 通过 | 全仓 0 硬编码 API Key、0 散落 `fetch`、0 PDF 残留、0 直角引号、0 KaTeX 双反斜杠瑕疵；`npm run build` 零错误、`oxlint` 0 error（新增代码 0 warning） |

### 2. 检出的 2 处小细节（列入第 5 阶段前置微修）

1. **真实 API Prompt 反斜杠示例多写了一层转义**：
   - `src/services/aiClient.ts:610` 与 `src/services/aiClient.ts:722` 在 JS 单引号字符串中写了 `'（如 \\\\int 应写为 \\\\\\\\int）'`，运行态传给模型的是 `（如 \\int 应写为 \\\\int）`，真实调用 Qwen-VL / DeepSeek 时可能诱导模型输出多余双反斜杠导致 KaTeX 断行。应改为 `'（如 \\int 应写为 \\\\int）'`（对齐第 345 行写法）。
2. **封顶截断后的错题掌握度精确对称回退**：
   - `src/store/AppContext.tsx:465-486` 中，若某知识点原分高于 89（例如 92 分），切“已掌握”加分被 95 封顶（实际只加 3 分），但 `masteredBonusApplied` 记录了固定 6 分，切回“待复盘”会倒扣 6 分至 89 分。建议改为按知识点 ID 记录实际增量 `masteredDeltas?: Record<string, number>`（向后兼容旧 `masteredBonusApplied`），确保任意分数下绝对对称。

---

## 第 3 阶段审查记录（2026-12-13）

- 审查对象：`main` 分支提交 `b87ee1b`（模块 3：动态排课与学习概览联动）
- 总体结论：**验收通过**（新课进度同步小补强已在 `a58f024` 中完成）。

---

## 第 2 阶段审查记录（2026-12-13）

- 审查对象：`main` 分支提交 `d860f73`（模块 2：三大学科摸底诊断闭环 + 5 项前置修复）
- 总体结论：**验收通过**（3 处体验细节已在 `b87ee1b` 中修补完成）。

---

## 第 1 阶段审查记录（2026-12-13）

- 审查对象：`main` 分支第 1 阶段交付（模块 1：极简应用骨架与双模型配置）
- 总体结论：**验收通过**（5 项轻度瑕疵已在 `d860f73` 中修补完成）。
