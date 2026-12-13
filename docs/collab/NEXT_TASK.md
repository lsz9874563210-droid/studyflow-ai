# 第 7 阶段收官任务单（NEXT_TASK）— PWA 移动端安装 + Electron Windows NSIS 安装包 + 拆包清警告 + 极简视觉素材 + 全套参赛合规文档

- 签发日期：2026-12-13
- 对应模块：模块 7（最终收官交付：多端形态打包 + 工程优化 + 极简素材 + 合规文档）
- 赛事截止日：2026-12-25（剩余 12 天）

> **TRAE CN 省积分操作指引（3500 积分预算必看）**
> - **是否新开 TRAE 会话**：**强烈建议新开一个干净的 TRAE 会话**再发送执行提示词，彻底切断第 6 阶段长上下文，最省积分。
> - **建议模型档位**：本阶段涉及 Vite 8 拆包与 PWA 适配、Electron 桌面端主进程与 Windows NSIS 打包防坑、视觉素材接入以及全套参赛合规文档，建议用 **主力强编程档模型** 一次性拉齐；若打包后仅调整图标或文档文字，再切回 **轻量/快速档**。
> - **核心打包防坑与红线（请逐条严守，省去 90% 返工！）**：
>   1. **Electron 路由防白屏**：`src/main.tsx` 当前是 `BrowserRouter`，在 Electron `file://` 加载会 404/白屏，必须改为环境自适应（`file:` 用 `HashRouter`，`http:`/`https:` 用 `BrowserRouter`），且 `vite.config.ts` 必须设置 `base: './'`。
>   2. **ESM/CJS 零冲突**：`package.json` 已设 `"type": "module"`，Electron 主进程与预加载脚本**务必命名为 `electron/main.cjs` 与 `electron/preload.cjs`**（显式 CommonJS），避免 `require is not defined`。
>   3. **Vite 8 的 PWA 兼容防坑**：本项目使用 `vite ^8.4.0`。优先尝试安装 `vite-plugin-pwa`，若遇 Vite 8 peerDependency 或插件构建报错，**不要死磕降级 Vite**，立即改用零冲突标准 PWA 方案（`public/manifest.webmanifest` + 轻量 `public/sw.js` 离线 App Shell 缓存 + `src/lib/pwa.ts` 仅在 `http:`/`https:` 下注册、在 `file://` 桌面端自动跳过）。
>   4. **严禁把安装包提交进 Git**：`release/` 与 `dist-electron/` 必须加入 `.gitignore`，严禁把几十 MB 的 `.exe` 推到 GitHub；在报告中写明本地产物路径与精确文件大小即可。
>   5. **全仓安全与排版红线**：严禁提交 `.env.local` 或任何真实 Key，全仓（含新增 `README.md`、`docs/COMPETITION_POST.md`）严禁出现直角引号。

---

## 一、工程收尾优化（路由自适应 + 拆包消除体积告警 + 清零全部 Lint 警告）

1. **版本号升级与路由自适应**：
   - 将 `package.json` 的 `"version"` 由 `"0.0.0"` 升级为 `"1.0.0"`，补充 `"description"` 与 `"author"` 字段；
   - 改造 `src/main.tsx`：检测 `window.location.protocol === 'file:'` 时使用 `HashRouter`，Web / PWA（`http:`/`https:`）下继续使用 `BrowserRouter`（保证浏览器分享路径美观，同时 Electron 双击打开零白屏）。
2. **相对路径与 Vendor 拆包（`vite.config.ts` + `index.html`）**：
   - `vite.config.ts` 设置 `base: './'`；
   - 配置 `build.rollupOptions.output.manualChunks`（函数形式兼容性最佳，避免 Vite 8 / Rolldown 校验异常）：将 `node_modules` 中的 `katex` 拆入 `vendor-katex`、`@supabase` 拆入 `vendor-supabase`、`lucide-react` 拆入 `vendor-icons`、`react` / `react-dom` / `react-router-dom` 拆入 `vendor-react`，消除主包 `>500 kB` 体积警告；
   - 更新 `index.html`：图标路径改为 `./favicon.svg`、补充 `<link rel="manifest" href="./manifest.webmanifest" />`、`<link rel="apple-touch-icon" href="./icon-192.png" />` 与移动端全屏元标签（`apple-mobile-web-app-capable`、`apple-mobile-web-app-title`）。
3. **清零遗留 2 条 `oxlint` Warning**：
   - 修复 `src/pages/Settings.tsx` 的 `react/set-state-in-effect` warning（例如给表单子组件传 `key={activeAccount.id}` 自然重置状态，消除 effect 内同步 `setState`）；
   - 修复 `src/store/AppContext.tsx` 的 Fast Refresh 警告（将纯类型/Context 实例或 `useApp` 合理拆分至 `src/store/useApp.ts` 并保持对外导入向后兼容，或在 `AppContext.tsx` 保持干净导出）；
   - 目标：`npm run lint` 达到 **0 error、0 warning**！

---

## 二、极简视觉素材与多端图标制作接入（仅作装饰，绝不拼装 UI）

参考 Notion / Apple 浅色高对比极简学术风，全部放在 `public/` 与 `build/`（保持标准文件名，后续若需用 Nano Banana 定制生图可直接同名覆盖零改代码）：
1. **品牌 Logo 与多端应用图标**：
   - 设计简洁高辨识度的极简几何学术 Logo（如蓝白钢笔尖/书页流动曲线）：
     - `public/favicon.svg` 与 `public/logo.svg`（清晰矢量）；
     - 通过轻量 Node 脚本或 Canvas/PNG 生成标准位图：`public/icon-192.png`（192×192）、`public/icon-512.png`（512×512，供 PWA 使用）以及 `build/icon.png`（512×512 或 256×256 PNG，供 `electron-builder` 自动转换为 Windows `.ico` 图标）；
   - 在桌面侧边栏 `Sidebar.tsx` 与移动端顶栏 `TopBar.tsx` 左上角展示 `logo.svg`。
2. **三大学科封面微插画与空状态配图（极简线条浅色 SVG）**：
   - `public/assets/cover-finance.svg`（金融学：极简曲线、货币/柱状线条微插画）；
   - `public/assets/cover-math.svg`（高等数学：极简积分号、坐标系曲线微插画）；
   - `public/assets/cover-english.svg`（英语：极简书页、气泡/字母微插画）；
   - `public/assets/empty-study.svg`（极简桌面书本与钢笔空状态插画）；
   - 优雅接入：在 `SubjectDiagnostic.tsx` 三大学科选择卡片中以克制的右上角/顶部浅色横幅微装饰展示对应学科 SVG；在 `Overview.tsx`、`DailyPlan.tsx`、`Mistakes.tsx` 的空状态引导卡中展示 `empty-study.svg`（固定宽高、不挤压主内容、绝不替代可交互 UI）。

---

## 三、PWA 移动端 / 平板安装支持

1. **Web App Manifest（`public/manifest.webmanifest`）**：
   - `name`: `"StudyFlow AI · 智学伴"`、`short_name`: `"StudyFlow AI"`
   - `description`: `"面向大学生的极简多端 AI 学习闭环助手"`
   - `start_url`: `"./"`、`scope`: `"./"`、`display`: `"standalone"`
   - `background_color`: `"#ffffff"`、`theme_color`: `"#ffffff"`
   - `icons`: 指向 `./icon-192.png` 与 `./icon-512.png`（`purpose: "any maskable"`）
2. **Service Worker 离线缓存与注册（`vite-plugin-pwa` 优先，遇 Vite 8 冲突立刻走标准 `public/sw.js`）**：
   - 缓存策略：App Shell 与静态资源（CSS/JS/字体/图标/SVG）采用 Stale-While-Revalidate / Cache-First，**显式放行外部 AI API（DeepSeek / DashScope）与 Supabase 网络请求走 Network-Only**（绝不误缓存大模型或同步接口！）；
   - 在 `src/lib/pwa.ts` 注册 Service Worker（**仅在 `http:`/`https:` 非 Electron 环境注册**），并监听 `beforeinstallprompt` 事件；
   - 在“设置与模型配置”页底部新增紧凑的“多端安装与桌面版”提示卡片：
     - 浏览器触发 `beforeinstallprompt` 时显示一键“安装到主屏幕 / 桌面（PWA）”按钮；
     - iOS Safari / 已安装 / Electron 桌面端时显示对应的简洁中文引导说明（桌面端显示“当前运行在 StudyFlow AI 桌面客户端”）。

---

## 四、Electron 桌面端与 Windows NSIS 安装包构建

1. **安装开发依赖**：
   - 安装 `electron` 与 `electron-builder` 至 `devDependencies`（若国内拉取二进制较慢，可在命令中临时加 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 与 `ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/` 加速）；
   - 将新增开发依赖及其开源协议（`electron`: MIT、`electron-builder`: MIT 等）如实写入 `PROJECT_NOTES.md`。
2. **主进程与预加载脚本（CommonJS `.cjs`）**：
   - 新增 `electron/main.cjs`：
     - 单实例锁（`app.requestSingleInstanceLock()`），防止重复打开多个桌面窗；
     - 创建安全 `BrowserWindow`（`width: 1280, height: 820, minWidth: 920, minHeight: 620`，`backgroundColor: '#ffffff'`，`autoHideMenuBar: true`，`icon: path.join(__dirname, '../build/icon.png')`）；
     - `webPreferences`: `{ preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }`；
     - 开发模式（检测到 `process.env.VITE_DEV_SERVER_URL`）加载开发地址，生产模式 `win.loadFile(path.join(__dirname, '../dist/index.html'))`；
     - 拦截 `setWindowOpenHandler`，仅放行 `https:`/`http:` 外部链接交给系统默认浏览器 `shell.openExternal` 打开。
   - 新增 `electron/preload.cjs`：通过 `contextBridge.exposeInMainWorld('studyflowDesktop', { isElectron: true, platform: process.platform })` 暴露极简只读桌面端标识（并在 `src/types/global.d.ts` 声明对应 `Window` 类型）。
3. **`electron-builder.yml` 与脚本配置**：
   - 在根目录新增 `electron-builder.yml`：
     ```yaml
     appId: com.studyflow.ai
     productName: StudyFlow AI
     asar: true
     compression: normal
     directories:
       output: release
       buildResources: build
     files:
       - "dist/**/*"
       - "electron/**/*"
       - "package.json"
     win:
       target:
         - target: nsis
           arch:
             - x64
       icon: build/icon.png
       signAndEditExecutable: false
     nsis:
       oneClick: false
       allowToChangeInstallationDirectory: true
       createDesktopShortcut: true
       createStartMenuShortcut: true
       shortcutName: StudyFlow AI
       artifactName: "StudyFlow-AI-Setup-${version}.exe"
     ```
   - 在 `package.json` 新增 `"main": "electron/main.cjs"` 与脚本：
     - `"electron:dev"`：启动 Electron 桌面预览（连开发服）；
     - `"electron:build:dir"`：`npm run build && electron-builder --win --dir --publish never`（快速验证 unpacked 可执行程序）；
     - `"electron:build:win"`：`npm run build && electron-builder --win nsis --publish never`（产出 Windows NSIS 安装包 `.exe`）。
   - 在 `.gitignore` 追加 `release/` 与 `dist-electron/`，**严禁将安装包提交进 Git**！
   - 实际运行 `npm run electron:build:win` 验证产出 `release/StudyFlow-AI-Setup-1.0.0.exe`（若遇网络无法下载 Electron/NSIS 缓存，如实记录报错并给出已验证的 `npm run build` 与打包配置状态）。

---

## 五、全套参赛合规文档交付（全文零直角引号）

1. **完善根目录 `README.md`**：
   - 项目定位与参赛信息（2026 TRAE AI 全国大学生创造力大赛 · 学习科研赛道）；
   - 核心 7 步学习闭环全景图（文字流程图 + 模块功能表：三大学科固定大纲、本/研年级与已学进度点选、DeepSeek 定向摸底与动态排课、错题识图/Mock 与课堂公式速查卡、触屏笔防误触手写逐行批改、Supabase 跨端云同步与离线脱敏备份、PWA + Windows 桌面安装包）；
   - **评委 3 分钟免登录零门槛体验路线**（无需配置任何 API Key 或 Supabase，开箱即可走通全部核心模块）；
   - 本地开发启动、环境变量（`.env.example` 与 `docs/supabase_schema.sql`）、PWA 与 Electron Windows 安装包构建命令；
   - API Key 安全隔离声明（仅本机加密存储、严禁上云、零硬编码）与开源协议说明。
2. **终版核齐 `PROJECT_NOTES.md`**：
   - 追加第 7 阶段完整开发与调试记录（含 PWA、Electron NSIS 打包产物路径与文件大小、拆包前后体积对比、0 warning 清零过程）；
   - 核齐最终全量第三方开源依赖表（覆盖 `dependencies` 与 `devDependencies` 所有包名、真实版本、用途与开源协议）；
   - 核齐素材与外部服务授权说明（`lucide-react` ISC、KaTeX MIT、原创极简 SVG 视觉素材、DeepSeek / 阿里云百炼 Qwen-VL 用户自带 API、Supabase 免费层用户自带项目）；
   - 7 阶段进度清单全部勾选，保留并更新“参赛交付核对”区块（留出第 3~7 阶段截图归档位）。
3. **新增大赛专区作品展示帖初稿 `docs/COMPETITION_POST.md`**：
   - 面向大赛评委与社区观众，文风真诚、简洁有亮点：
     - 标题建议（2~3 个备选）；
     - 大学生真实痛点（跨端割裂、排课死板、理工科公式与推导过程难批改）；
     - 作品亮点与 60 秒路演剧本（电脑大屏排课 ↔ 平板触屏笔手写答题逐行批改 ↔ 云端秒同步）；
     - 技术架构与安全设计（强调全流程在国区 TRAE CN 从 0 到 1 完成、零外部重依赖、API Key 本地隔离脱敏）；
     - 截图与演示视频插入占位引导。

---

## 六、本阶段自检与终审交接标准

1. **构建、拆包与零告警自检**：
   - 运行 `npm run build`：零编译错误，且**消除主 JS chunk >500 kB 警告**（在报告中列出拆包后的 chunk 体积清单）；
   - 运行 `npm run lint`：**0 error、0 warning**；
2. **PWA 与视觉素材自测**：
   - 浏览器打开开发/预览服，确认 `manifest.webmanifest` 正常加载、Logo 与三大学科微插画与空状态配图清晰无破图、无控制台报错；
3. **Electron Windows 打包实测**：
   - 执行 `npm run electron:build:win`，验证成功生成 `release/StudyFlow-AI-Setup-1.0.0.exe`（记录精确路径与体积）；
   - 启动 `release/win-unpacked/StudyFlow AI.exe`（或等效打包目录程序）冒烟验证窗口正常打开、非白屏、`HashRouter` 切换全部 6 个路由顺畅无 404；
4. **终审安全与合规复查**：
   - `git status` 确认 `release/`、`.env.local`、`.exe` 均未被跟踪；
   - 全仓（含 `README.md`、`PROJECT_NOTES.md`、`docs/COMPETITION_POST.md`）确认：0 硬编码 API Key / Supabase 凭据、0 散落业务 `fetch`、0 `pdfjs-dist`、0 直角引号；
   - 更新 `docs/collab/TRAE_REPORT.md` 并 `git add`、`git commit`、`git push origin main`。
