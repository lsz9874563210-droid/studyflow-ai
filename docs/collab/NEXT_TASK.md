# 第 7.1 阶段轻量微调任务单（NEXT_TASK）— 接入 Nano Banana 极简 3D 视觉素材（方案 B）+ 顺手文档微修 + 重打 Windows 安装包

- 签发日期：2026-12-13
- 决策依据：用户已通过 UI 实景对比预览明确选定 **方案 B（Nano Banana 定制极简 3D 编辑风视觉素材）**
- 对应范围：轻量级静态素材替换 + 1 处文档字样微调 + 重新生成 Windows 安装包（不改动任何业务逻辑！）

> **TRAE CN 省积分操作指引（强烈省流）**
> - **是否新开 TRAE 会话**：**建议新开一个干净的 TRAE 会话**。
> - **建议模型档位**：本任务仅为**纯外科式素材替换与精准路径修改**（每处行号已标死，无复杂业务开发），直接选用 **轻量 / 快速档模型** 即可 2 分钟完成，极省积分！
> - **合规红线**：仅替换 Logo、三大学科封面插画与空状态配图，不拼装可交互 UI；在 `PROJECT_NOTES.md` 与 `README.md` 中如实声明这 5 组视觉素材由 Nano Banana（AI 生图模型）生成并经本机压轻处理；`release/` 依然不提交进 Git。

---

## 一、复制已预处理好的标准多端素材包到项目目录

视觉素材设计师（Antigravity）已将 5 组素材按多端规范压缩与切图完毕，存放在本机目录：
`C:\Users\23586\.gemini\antigravity\scratch\trae-study-assistant-docs\visual-preview\delivery-ready\`

请将其中的 8 个文件按对应相对路径复制到本仓库（覆盖同名图标文件）：
1. `build/icon.png`（512×512 抗锯齿圆角透明底 PNG，Windows 桌面图标）
2. `public/logo.png`（256×256 PNG，侧栏与顶栏品牌 Logo）
3. `public/icon-192.png`（192×192 满铺 PNG，PWA 与 Apple Touch 图标）
4. `public/icon-512.png`（512×512 满铺 PNG，PWA 图标）
5. `public/assets/cover-finance.jpg`（800×450，约 18 KB）
6. `public/assets/cover-math.jpg`（800×450，约 23 KB）
7. `public/assets/cover-english.jpg`（800×450，约 21 KB）
8. `public/assets/empty-study.jpg`（640×480，约 21 KB）

> 可选清理：原 `public/assets/cover-*.svg`、`public/assets/empty-study.svg`、`public/logo.svg` 可保留作为降级备份，或直接清理保持仓库整洁（如清理请同步检查无悬空引用）。

---

## 二、精准更新 8 处素材引用路径（外科式修改）

1. **`index.html`（第 5 行）**：
   - 将 `<link rel="icon" type="image/svg+xml" href="./favicon.svg" />` 改为 `<link rel="icon" type="image/png" href="./icon-192.png" />`（浏览器标签页也同步展示新品牌 Logo）。
2. **`src/components/layout/Sidebar.tsx`（第 8 行）**：
   - `./logo.svg` → `./logo.png`（保留 `rounded-lg object-cover` 使其呈现柔和圆角）。
3. **`src/components/layout/TopBar.tsx`（第 112 行）**：
   - `./logo.svg` → `./logo.png`（保留 `rounded-lg object-cover`）。
4. **`src/pages/SubjectDiagnostic.tsx`（第 64~66 行）**：
   - `finance: './assets/cover-finance.jpg'`
   - `advanced_math: './assets/cover-math.jpg'`
   - `english: './assets/cover-english.jpg'`
   - 确保封面 `<img>` 容器带 `overflow-hidden rounded-lg` 且图片使用 `w-full aspect-video object-cover`（或兼容现有高度并加 `object-cover` 铺满无白边）。
5. **`src/pages/Overview.tsx`（第 154 行）、`src/pages/DailyPlan.tsx`（第 304 行）、`src/pages/Mistakes.tsx`（第 741 行）**：
   - `./assets/empty-study.svg` → `./assets/empty-study.jpg`（可加 `rounded-lg mix-blend-multiply` 或保持纯白卡片无缝融合，尺寸克制不挤压正文）。
6. **`public/sw.js`（第 8、15、16 行）**：
   - 将缓存版本 `SHELL_CACHE` 升级为 `'studyflow-shell-v2'`（确保旧版浏览器升级时自动清掉旧缓存）；
   - 将 `SHELL_ASSETS` 中的 `'./favicon.svg'`、`'./logo.svg'` 更新为 `'./logo.png'`（其余 `'./icon-192.png'`、`'./icon-512.png'` 保持不变）。

---

## 三、同步更新合规文档与大赛展示帖（如实披露 AI 素材）

1. **`PROJECT_NOTES.md`**：
   - 在“一、开发与调试过程记录”末尾追加一条简短的 `2026-12-13 · 第 7.1 阶段（视觉素材升级）` 记录；
   - 更新“三、素材与外部服务授权说明 → 3. 视觉素材”：如实说明品牌 Logo、三大学科封面微插画与空状态配图由参赛者使用 Nano Banana（AI 生图模型）定制生成并经无损/轻量压缩后接入（**仅用作视觉装饰，未用于拼装任何可交互 UI**），且多端 PNG 图标由同一品牌 Logo 规范缩放生成；
   - 更新“5.2 打包产物记录”中最新一次 `StudyFlow-AI-Setup-1.0.0.exe` 的实际体积。
2. **`README.md`**：
   - 更新“七、开源协议与素材说明”表格中的品牌 Logo 与插画来源行，与 `PROJECT_NOTES.md` 保持一致（注明 Nano Banana 定制生成 + 仅作静态视觉装饰）。
3. **`docs/COMPETITION_POST.md`（第 59 行顺手修正）**：
   - 将第 59 行中的“`file://` 下自动切换 HashRouter”修正为“`app://` 本地协议下自动切换 HashRouter”，与 `electron/main.cjs` 实际实现 100% 一致。

---

## 四、自检、重打包与提交

1. 运行 `npm run build`（零错误、零 >500 kB chunk 告警）和 `npm run lint`（保持 **0 error、0 warning**）；
2. 运行 `npm run electron:build:win` 重新产出带全新圆角品牌图标的 `release/StudyFlow-AI-Setup-1.0.0.exe`；
3. 浏览器预览 `/subject`、`/overview` 验证新 Logo、三大学科封面与空状态插画均清晰渲染且无 404；
4. 复查 `git status`（`release/`、`.env.local`、`.exe` 未被跟踪）及全仓 0 直角引号、0 硬编码 Key；
5. 更新 `docs/collab/TRAE_REPORT.md`，`git add`、`git commit`、`git push origin main`。
