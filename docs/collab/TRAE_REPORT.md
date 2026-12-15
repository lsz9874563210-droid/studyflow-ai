# TRAE 阶段工作报告

> 项目：StudyFlow AI（极简 AI 学习助手）· 2026 TRAE AI 全国大学生创造力大赛
> 阶段：模块 7（收官交付）→ 模块 8（服务端安全代理）→ 部署迁移 Cloudflare Pages → 第 7.1 阶段（Nano Banana 视觉素材升级 + 重打安装包）
> 日期：2026-12-13

---

## 一、阶段目标与范围

依据 `AGENTS.md` 与 `docs/collab/NEXT_TASK.md`，本阶段完成：

1. 工程收尾：版本升级 1.0.0、Electron 场景路由自适应、相对资源路径、按依赖拆包、清零全部 lint 警告。
2. 极简视觉素材：品牌 Logo、多端 PNG 图标、三大学科封面微插画与空状态插画，并克制接入现有页面。
3. PWA：Web App Manifest、离线 App Shell Service Worker、设置页安装引导。
4. Electron 桌面客户端与 Windows NSIS 安装包，实际产出 `.exe` 并做冒烟验证。
5. 合规文档：`README.md`、`PROJECT_NOTES.md` 终版、`docs/COMPETITION_POST.md`。

本阶段仍严格执行红线：API Key 不上云、不硬编码、`release/` 与 `.env.local` 不入库、零直角引号。

---

## 二、完成情况

### 2.1 工程收尾（完成）

| 项目 | 位置 | 处理结果 |
| --- | --- | --- |
| 版本与元信息 | `package.json` | `version` 1.0.0，新增 `description`、`author`、`main: electron/main.cjs` 与 4 个 electron / icons 脚本 |
| 路由自适应 | `src/main.tsx` | `http:` / `https:` 用 `BrowserRouter`，其余协议（Electron 本地协议）用 `HashRouter` |
| 相对资源路径 | `vite.config.ts` | `base: './'` |
| 依赖拆包 | `vite.config.ts` | 函数式 `manualChunks`：`vendor-katex` / `vendor-supabase` / `vendor-icons` / `vendor-react` / `vendor` |
| 移动端元标签 | `index.html` | 相对图标与 manifest、`apple-touch-icon`、PWA 全屏与状态栏标签 |
| set-state-in-effect 警告 | `src/pages/Settings.tsx` | 拆为 `Settings` + `SettingsPanel key={activeAccount.id}`，以组件重建替代 effect 同步 setState |
| Fast Refresh 警告 | `src/store/appContext.ts`（新增） | Context 实例、`AppContextValue`、`useApp` 迁出，Provider 文件只导出组件；9 处 `useApp` 导入同步更新 |

### 2.2 极简视觉素材（完成）

- `public/logo.svg`、`public/favicon.svg`：靛蓝圆角底 + 白色双页书卷。
- `scripts/generate-icons.mjs`：零依赖，4 倍超采样后由 Node 内置 `zlib` 直接编码 PNG；产出 `public/icon-512.png`、`public/icon-192.png`、`build/icon.png`。
- `public/assets/cover-finance.svg`、`cover-math.svg`、`cover-english.svg`、`empty-study.svg`。
- 接入：学科卡片顶部横幅（`SubjectDiagnostic`）、未摸底引导（`Overview`）、未排课（`DailyPlan`）、无错题（`Mistakes`）、侧栏与移动端顶栏 Logo（`Sidebar` / `TopBar`）。

### 2.3 PWA（完成）

- `public/manifest.webmanifest`：名称、短名、描述、`standalone`、`start_url` / `scope` 为 `./`、白底白主题色、192 / 512 `any maskable` 图标。
- `public/sw.js`：App Shell 预缓存 + 导航 Network-First 回退 + 同源静态资源 Stale-While-Revalidate；跨域请求（DeepSeek / DashScope / Supabase）一律 Network-Only，不进缓存；缓存版本化并在激活时清理旧版本。
- `src/lib/pwa.ts`：仅在 `http(s)` 且非 Electron 时注册 Service Worker；`beforeinstallprompt` 捕获、订阅与 `promptPwaInstall`；`isStandalone` / `isDesktopApp` / iOS Safari 识别；`usePwaInstall` 供设置页消费。
- `Settings` 新增“多端安装与桌面版”卡片：可一键安装时给出按钮，iOS Safari 给出添加到主屏幕引导，已安装与桌面端展示对应说明。

### 2.4 Electron 与 Windows 安装包（完成）

- 新增 `electron/main.cjs`：单实例锁、安全 `BrowserWindow`（1280×820 / 最小 920×620 / 白底 / `autoHideMenuBar`）、`contextIsolation + sandbox + 关闭 nodeIntegration`、`setWindowOpenHandler` 仅放行 http(s) 到系统浏览器。
- 新增 `electron/preload.cjs`：仅通过 `contextBridge` 暴露 `{ isElectron, platform }`；`src/types/global.d.ts` 补充 `window.studyflowDesktop` 类型。
- 新增 `electron-builder.yml`：`appId com.studyflow.ai`、asar、输出 `release`、`files` 限定 `dist / electron / package.json`、NSIS x64、`signAndEditExecutable: false`、非一键安装、允许改安装目录、安装包名 `StudyFlow-AI-Setup-${version}.exe`。
- 新增 `scripts/electron-dev.mjs`：轮询 Vite 开发服就绪后注入 `VITE_DEV_SERVER_URL` 启动 Electron，退出同步收尾。
- `.gitignore` 追加 `release/` 与 `dist-electron/`。
- 实测产出：`release/StudyFlow-AI-Setup-1.0.0.exe`（127,174,427 字节，约 121.3 MB）与 `release/win-unpacked/StudyFlow AI.exe`。

### 2.5 合规文档（完成）

- 新增 `README.md`：参赛定位、7 步闭环全景与模块表、评委 3 分钟免登录路线、开发 / PWA / Electron 构建命令、环境变量与 Supabase 说明、安全声明、目录结构、开源协议。
- 新增 `docs/COMPETITION_POST.md`：标题备选、真实痛点、作品亮点、60 秒路演剧本、技术架构与安全设计、截图与视频占位。
- `PROJECT_NOTES.md`：追加第 7 阶段记录，补登 `electron` / `electron-builder`（MIT），更新原创素材授权说明、打包产物记录，7 阶段进度全部勾选。

---

## 三、自检与实测

### 3.1 构建、拆包与零告警

- `npm run build`：TypeScript 与 Vite 生产构建通过，零错误，**无 chunk 大于 500 kB 告警**。
- 拆包后体积清单：`index` 259.38 kB（gzip 77.53 kB）、`vendor-katex` 259.03 kB（77.66 kB）、`vendor-react` 247.46 kB（78.45 kB）、`vendor-supabase` 212.94 kB（55.32 kB）、`vendor-icons` 26.46 kB（9.46 kB）、`vendor` 12.81 kB（4.45 kB）、`rolldown-runtime` 0.59 kB。
- `npm run lint`：`Found 0 warnings and 0 errors`。

### 3.2 PWA 与视觉素材实测

- `npm run preview` 启动后：`/`、`/manifest.webmanifest`、`/logo.svg` 均返回 200。
- 浏览器实测 `/subject`：侧栏 Logo 正常显示；金融学、高等数学、英语三张卡片顶部封面插画完整渲染；控制台无报错、无 404 资源请求。

### 3.3 Electron 打包与桌面端冒烟

- `npm run electron:build:win` 成功，产物路径与体积见 2.4。
- 启动 `release/win-unpacked/StudyFlow AI.exe` 后，通过 DevTools 协议读取渲染结果：
  - `document.getElementById('root').innerHTML.length` 为 25449（非白屏）；
  - 依次切换 `#/overview`、`#/subject`、`#/plan`、`#/mistakes`、`#/quiz`、`#/settings`，页面标题分别为“学习概览”“学科与摸底”“每日课表”“错题与课堂总结”“出题考考我”“设置与模型配置”，正文均正常渲染，无 404。
- 关键修复记录：最初 `loadFile` + `file://` 加载构建产物实测白屏（ES Module 在不透明源下被拦截），改为注册特权协议 `app://` + `protocol.handle` + `net.fetch` 读取 `dist` 后恢复；`HashRouter` 在本地协议下正常。
- 说明：本机屏幕抓取工具对 Electron 合成层取样为纯白，与真实渲染不一致，故以 DevTools 协议读取 DOM 作为验收依据；这是环境取样问题，不是应用白屏。

### 3.4 安全与红线复查

- `git status` 确认 `release/`、`dist-electron/`、`.env.local`、`.exe` 均未被跟踪。
- 全仓检索：无硬编码真实 API Key / Supabase 凭据；业务 `fetch(` 仅存在于 `src/services/aiClient.ts` 统一调用层；无 `pdfjs-dist`；直角引号 0 处；新增 `README.md`、`PROJECT_NOTES.md`、`docs/COMPETITION_POST.md` 均无直角引号。

---

## 四、主要改动文件

新增：

- `README.md`
- `docs/COMPETITION_POST.md`
- `electron/main.cjs`
- `electron/preload.cjs`
- `electron-builder.yml`
- `scripts/generate-icons.mjs`
- `scripts/electron-dev.mjs`
- `src/lib/pwa.ts`
- `src/store/appContext.ts`
- `src/types/global.d.ts`
- `public/manifest.webmanifest`
- `public/sw.js`
- `public/logo.svg`
- `public/assets/cover-finance.svg`
- `public/assets/cover-math.svg`
- `public/assets/cover-english.svg`
- `public/assets/empty-study.svg`
- `public/icon-192.png`、`public/icon-512.png`、`build/icon.png`

修改：

- `package.json`、`package-lock.json`
- `vite.config.ts`
- `index.html`
- `src/main.tsx`
- `src/store/AppContext.tsx`
- `src/pages/Settings.tsx`
- `src/pages/SubjectDiagnostic.tsx`
- `src/pages/Overview.tsx`
- `src/pages/DailyPlan.tsx`
- `src/pages/Mistakes.tsx`
- `src/components/layout/Sidebar.tsx`
- `src/components/layout/TopBar.tsx`
- `src/App.tsx` 及 8 个页面的 `useApp` 导入路径
- `.gitignore`
- `PROJECT_NOTES.md`
- `docs/collab/TRAE_REPORT.md`

---

## 五、给 Reviewer 的复核建议

1. `npm run build` 与 `npm run lint`：确认零错误、零 warning，且构建输出无 500 kB 以上 chunk。
2. 浏览器打开 `npm run preview`：确认 manifest 可访问、Logo 与三学科封面、空状态插画正常，控制台无报错。
3. 执行 `npm run electron:build:win`，运行 `release/win-unpacked/StudyFlow AI.exe`：确认窗口标题为“极简 AI 学习助手 · StudyFlow AI”，六个侧栏页面均可切换且内容完整。
4. 手机浏览器访问同一地址：确认可添加到主屏幕、断网后仍能打开应用外壳；DevTools 确认 DeepSeek / Supabase 请求未被 Service Worker 缓存。
5. 复查 `git status` 与 `.gitignore`：`release/`、`.env.local`、`.exe` 未被跟踪；全仓 0 硬编码 Key、0 直角引号。

---

## 六、本次未做（阶段边界与已知限制）

- 未配置代码签名证书，Windows 安装包未签名（首次运行可能出现 SmartScreen 提示），已在 `electron-builder.yml` 关闭可执行文件改写以确保构建稳定。
- 未做自动更新（`electron-updater`）与 macOS / Linux 打包。
- 本机未配置真实 Supabase 项目与 Qwen-VL 充值，云端与实时识图仍以零配置降级 / 本地演示模式交付。
- 屏幕抓取工具对 Electron 合成层取样异常，桌面端验收以 DevTools 协议 DOM 读取替代人工截图。

---

## 七、联调收尾：双 API 真实调用就绪（2026-12-13）

> 目标：用户后续在界面自行填入 DeepSeek 与阿里云百炼 Qwen-VL 的 API Key 后，四类文本场景与两视觉场景均真实请求官方接口，且不出现静默 Mock、白屏或密钥外泄。

### 7.1 安全红线核对

| 核对项 | 结果 |
| --- | --- |
| 源码 / 配置 / Git 硬编码 Key | 全仓检索无 `sk-` 形式密钥；`.env*`、`release/`、`dist-electron/` 均被忽略且未跟踪 |
| Key 本地存储 | 仅以轻量加密密文存于本机 LocalStorage（按账号隔离），页面不展示明文回显 |
| Supabase 云端同步 | 上传前由 `buildSanitizedSnapshot` 白名单构造 `aiPreferences`，并由 `stripSecrets` 递归剥离 `apiKey` / `encryptedApiKey` / `imageDataUrl` |
| 离线 `.studyflow.json` | 复用同一脱敏快照；导入时 `mergeAiPreferencesKeepKeys` 强制保留本机密文 Key，档案中的空值不覆盖 |
| Electron 请求通道 | 仅放行 `https` + DeepSeek / 阿里云百炼官方域名，限制 12MB 请求体与超时；`contextIsolation` / `sandbox` 保持开启，未关闭 `webSecurity` |

### 7.2 DeepSeek 文本链路

- 默认 Base URL `https://api.deepseek.com/v1`，默认模型 `deepseek-chat`（可改 `deepseek-reasoner`），与预设一致。
- 四个文本场景（定向 5 题摸底、动态排课、课堂总结与公式卡、出题考考我）以及键盘主观题批改，只要“已填 Key + 已启用”，均真实调用 `chatDeepSeek`；未配置才走演示题库 / 本地排课 / 关键词评估。
- 启用官方 JSON Output（`response_format: json_object`，`deepseek-reasoner` 自动跳过），并对返回内容做代码块剥离、尾随逗号修复、未转义 LaTeX 反斜杠逐字符修复，以及被 JSON 吞掉的 `\frac` 等控制符还原。
- 真实调用失败时把原因放进 `fallbackReason` 回传页面，页面以红色提示“已回退”并给出设置页排查指引，不再静默降级。

### 7.3 Qwen-VL 视觉链路

- 默认 Base URL `https://dashscope.aliyuncs.com/compatible-mode/v1`，默认模型 `qwen-vl-plus`（可改 `qwen-vl-max`）。
- 设置页填入 Key 并“保存配置”时自动取消“强制视觉演示模式”（手动勾选过则尊重手动选择），并提示当前是否已进入真实识图。
- 取消演示后，错题试卷分析与手写画板逐行批改均真实调用 `callQwenVision`。
- 送模型前统一预处理：纯白底合成、最长边压到 1024px、转 JPEG（质量 0.86）；画板导出宽度同样封顶 1024px，降低识图耗时与 Token 费用。

### 7.4 跨域与双端连通性

- 浏览器 / PWA：直接 `fetch`；若服务商限制 CORS，页面会给出中文提示，引导改用桌面客户端。
- Electron：新增 `studyflow:ai-request` IPC 通道，由主进程发起 HTTPS 请求，天然无 CORS；渲染层通过 preload 的 `requestAI` 调用，渲染进程不获得 Node 能力。
- 连通性测试按钮对两类失败分别提示：网络 / 跨域不可达、桌面通道失败、HTTP 401/403/404/429/5xx。

### 7.5 自检

- `npm run build`：TypeScript 与 Vite 构建零错误（本机无全局 Node，使用 `ELECTRON_RUN_AS_NODE=1` 调用仓库内 Electron 作为 Node 运行时，执行同一 `tsc -b` + `vite build`）。
- `npm run lint`：`Found 0 warnings and 0 errors`。

### 7.6 验收步骤（填入两把 Key 后约 5 分钟）

1. 设置页填入 DeepSeek Key → 点“一键测试连通性”，出现“连接成功（耗时 ... ms）”。
2. 学科页选高等数学，勾选已学进度（如到“不定积分”）→ 生成摸底题，来源徽标应显示“DeepSeek 实时出题”。
3. 课表页生成课表，来源徽标显示“DeepSeek 实时定制”。
4. 设置页填入 Qwen-VL Key → 保存（确认“已自动关闭视觉演示模式”）→ 点“测试 Qwen-VL 连通性”。
5. 错题页上传试卷图并识别，结果徽标显示“Qwen-VL 实时识别”。
6. 出题页做一道主观题，在画板手写后提交，结果徽标显示“Qwen-VL 实时批改”。

---

## 八、服务端安全代理与三层调用架构（2026-12-13）

### 8.1 目标

在保证 API Key 绝对不进代码的前提下，让在线网页版与桌面端的评委 / 他人不填 Key 也能免费体验限定次数的真实 AI（DeepSeek 文本 + 通义千问 Qwen-VL 视觉），超出限额后引导填写个人 Key 或自动降级为演示模式。

### 8.2 三层优先级

| 优先级 | 通道 | 触发条件 | 是否限流 | 界面展示 |
| --- | --- | --- | --- | --- |
| 1 | 个人 API Key（BYOK） | 设置页已填对应 Key 并启用 | 无限流，直连服务商 | `个人 API 实时模式` |
| 2 | 公共免费真 AI | 未填个人 Key，且代理返回该通道已配置且额度 > 0 | 文本 8 次/日、识图 3 次/日 | `公共免费真 AI（今日余 X 次）` |
| 3 | 本地演示模式 | 429 额度用尽 / 服务端未配置 / 纯离线 | — | `本地演示模式` |

### 8.3 服务端代理（`api/ai-proxy.ts`）

- 仅服务端读取 `process.env.DEEPSEEK_API_KEY`、`process.env.QWEN_API_KEY`、可选 `process.env.DEMO_PASSCODE`；响应中不含任何密钥内容或片段。
- 请求体：`{ provider: 'deepseek' | 'qwen', messages, model, temperature, max_tokens, passcode }`。
- 转发目标：DeepSeek `https://api.deepseek.com/v1/chat/completions`、阿里云百炼 `https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions`。
- 白名单与上限：模型仅 `deepseek-chat` / `deepseek-reasoner` / `qwen-vl-plus` / `qwen-vl-max`；文本 `max_tokens ≤ 2048`；视觉请求体 `≤ 2MB`；消息条数 ≤ 24、单条文本 ≤ 40000 字符；图片仅接受 base64 DataURL。
- 限流：按“IP + 北京时间当日 + provider”计数，普通访客文本 8 次/日、识图 3 次/日；单实例全局熔断文本 150 次、识图 50 次；跨天清理过期键。
- 通行码：与环境变量 `DEMO_PASSCODE` 一致时放行，且不计入访客与全局额度，用于线下路演与评委复核。
- 响应头：`X-AI-Remaining`、`X-AI-Limit`、`X-AI-Bypass`、`X-AI-Channel`（已通过 `Access-Control-Expose-Headers` 暴露给浏览器）；超限返回 HTTP 429 与中文 JSON 提示。
- `GET /api/ai-proxy?action=status`：返回 `channels`（是否已配置）、`quota`（当前访客剩余 / 上限）、`passcodeUnlocked`，绝不返回 Key。
- CORS：允许任意来源（代理本身不携带 Cookie 与密钥），并处理 `OPTIONS` 预检。

### 8.4 前端调用层（`src/services/aiClient.ts` + `src/lib/publicQuota.ts`）

- `resolveChannel(provider, config)` 统一判定通道；`sendTextModel` / `sendVisionModel` 按通道分发，返回 `source: 'deepseek' | 'public'`（视觉为 `'personal' | 'public'`）。
- 公共通道请求自动附带本机通行码；响应头回传的剩余额度立即刷新顶栏徽章。
- 无可用通道时：已开通但额度耗尽 → 中文温和提示“今日免费体验额度已用完，可在设置页填入个人 API Key 无限畅用”；服务端未配置或纯离线 → 静默使用本地演示，不打扰游客体验。
- 图片仍统一白底合成 + 最长边 1024px 压缩后再送视觉模型，兼顾识图质量与公共额度消耗。

### 8.5 配置与安全隔离

- 新增 `vercel.json`：`rewrites` 用 `/((?!api/).*)` 排除云函数路由，保证 SPA 回退不拦截 `/api/*`；`api/ai-proxy.ts` 的 `maxDuration` 设为 60 秒。（线上默认改用 Cloudflare Pages，见第九章；`vercel.json` 保留为备选方案。）
- 重写 `.env.example`：仅列变量名与用途注释，无任何真实值；`.gitignore` 已排除 `.env`、`.env.*`（保留 `.env.example`）。
- 前端可见的 `VITE_PROXY_BASE_URL` 只用于桌面端复用已部署代理域名，本身不是密钥。
- 云端同步快照与离线导出继续走白名单 + `stripSecrets`，公共体验密钥不在任何数据导出中。

### 8.6 自检

- `tsc -b`：零错误。
- `oxlint`：`Found 0 warnings and 0 errors`（47 个文件）。
- `vite build`：生产构建成功，无告警。

### 8.7 评委体验验收（无需任何 Key）

1. 打开线上地址 → 顶栏徽章显示“公共免费真 AI（今日余 8 次）”。
2. 高等数学 → 勾选已学进度 → 生成摸底题，徽标显示“公共免费真 AI 实时出题”，徽章剩余次数 -1。
3. 课表页生成课表 → 徽标显示“公共免费真 AI 定制”。
4. 错题页上传试卷图 → 识别结果徽标显示“Qwen-VL 实时识别（公共体验）”，识图额度 -1。
5. 出题页手写提交 → 批改徽标显示“Qwen-VL 实时批改（公共体验）”。
6. 额度用尽后再操作 → 自动降级本地演示，并提示“今日免费体验额度已用完，可在设置页填入个人 API Key 无限畅用”。
7. 在设置页“路演 / 评委通行码”填入与 `DEMO_PASSCODE` 一致的口令 → 徽章变为“公共免费真 AI（通行码已解锁）”，不再消耗额度。

---

## 九、部署迁移：Vercel → Cloudflare Pages（2026-12-13）

### 9.1 迁移原因

Vercel 注册流程对国内手机号短信验证存在拦截，线上版改由 Cloudflare Pages 托管。前端请求路径（同源 `/api/ai-proxy`）与三层回退逻辑完全不变，只替换服务端运行时。

### 9.2 新增/调整文件

| 文件 | 作用 |
| --- | --- |
| `functions/api/ai-proxy.ts` | Cloudflare Pages Function，`onRequestGet` / `onRequestPost` / `onRequestOptions`，从 `context.env` 读取密钥 |
| `public/_redirects`（未使用） | 未添加 catch-all 规则，避免 `/*` 吞掉 `/api/*` |
| `public/_routes.json` | `include: ["/api/*"]`，仅 `/api/*` 进入 Functions，其余走静态资源 + Pages 自动 SPA 回退 |
| `public/sw.js` | 同源 `/api/` 请求跳过缓存，保证额度查询实时 |
| `api/ai-proxy.ts` + `vercel.json` | 保留为备选部署方案，行为与 Pages 版一致 |

### 9.3 行为一致性

| 能力 | Vercel 版 | Cloudflare Pages 版 |
| --- | --- | --- |
| 状态查询 | `GET ?action=status` | 同，额外返回 `platform: 'cloudflare-pages'` |
| 转发目标 | DeepSeek / 阿里云百炼 | 同 |
| 模型白名单 | `deepseek-chat`、`deepseek-reasoner`、`qwen-vl-plus`、`qwen-vl-max` | 同 |
| 体积/长度上限 | 文本 `max_tokens ≤ 2048`、视觉请求体 ≤ 2MB、消息 ≤ 24 条 | 同 |
| 限流维度 | `X-Forwarded-For` + 北京时间当日 | `CF-Connecting-IP` + 北京时间当日 |
| 访客额度 / 全局熔断 | 8 / 3 与 150 / 50 | 同 |
| 通行码 | `DEMO_PASSCODE` 放行且不占额度 | 同 |
| 额度响应头 | `X-AI-Remaining` / `X-AI-Limit` / `X-AI-Bypass` / `X-AI-Channel` | 同 |
| 超限响应 | HTTP 429 + 中文 JSON | 同 |

> 说明：两版计数均存放在运行时内存（Vercel 为实例、Cloudflare 为 isolate），冷启动或 isolate 回收后会重置，属软性防滥用；密钥始终只存在于平台环境变量中。

### 9.4 Cloudflare Pages 部署步骤

1. Pages 项目连接 GitHub 仓库，框架预设选 Vite，构建命令 `npm run build`，输出目录 `dist`。
2. Settings → Environment variables 填入 `DEEPSEEK_API_KEY`、`QWEN_API_KEY`，可选 `DEMO_PASSCODE`。
3. 重新部署后访问 `https://studyflow-ai-9k4.pages.dev`：顶栏应显示“公共免费真 AI（今日余 8 次）”；`GET /api/ai-proxy?action=status` 可直接验证返回 JSON。
4. 桌面安装包若需复用公共额度，构建时设置 `VITE_PROXY_BASE_URL=https://studyflow-ai-9k4.pages.dev`（第 7.1 阶段重打的安装包已内置该地址）。

### 9.5 SPA 回退与 /api 隔离

- `public/_routes.json` 只把 `/api/*` 交给 Functions；其余路径（`/overview`、`/settings` 等深链）由 Pages 的自动 SPA 回退返回 `index.html`（项目中无 `404.html`，行为确定）。
- 未使用 catch-all `_redirects`，从根本上避免 SPA 回退拦截 `/api/*`。
- Service Worker 对同源 `/api/` 请求直接返回、不写缓存，避免额度状态被离线缓存覆盖。

### 9.6 自检

- `tsc -b`：零错误；`oxlint`：0 warnings / 0 errors；`vite build`：成功无告警。
- `functions/api/ai-proxy.ts` 单独编译 + 本地冒烟：status 200 / 400 / 204 / 503 / 401（上游错误改写中文，额度递减）均符合预期。

---

## 十、第 7.1 阶段：Nano Banana 视觉素材升级 + 重打 Windows 安装包（2026-12-13）

### 10.1 目标与边界

- 按 `docs/collab/NEXT_TASK.md` 执行方案 B：只替换 5 组静态视觉素材与 8 处引用路径，**不改动任何业务逻辑**。
- 同步补充两项正式部署信息：安装包构建注入 `VITE_PROXY_BASE_URL=https://studyflow-ai-9k4.pages.dev`；三份对外文档补上正式在线体验地址。

### 10.2 素材落地（8 个文件）

| 文件 | 规格 | 体积 |
| --- | --- | --- |
| `build/icon.png` | 512×512 抗锯齿圆角透明底（Windows 桌面图标） | 304.6 KB |
| `public/logo.png` | 256×256（侧栏与顶栏品牌 Logo） | 92.7 KB |
| `public/icon-192.png` | 192×192 满铺（PWA / Apple Touch） | 53.7 KB |
| `public/icon-512.png` | 512×512 满铺（PWA） | 352.4 KB |
| `public/assets/cover-finance.jpg` | 800×450 | 18.4 KB |
| `public/assets/cover-math.jpg` | 800×450 | 22.7 KB |
| `public/assets/cover-english.jpg` | 800×450 | 20.5 KB |
| `public/assets/empty-study.jpg` | 640×480 | 21.4 KB |

### 10.3 引用路径修改（外科式）

| 位置 | 修改 |
| --- | --- |
| `index.html` | 标签页图标由 `favicon.svg`（`image/svg+xml`）改为 `icon-192.png`（`image/png`） |
| `src/components/layout/Sidebar.tsx` | `./logo.svg` → `./logo.png`，保留 `rounded-lg object-cover` |
| `src/components/layout/TopBar.tsx` | `./logo.svg` → `./logo.png`，保留 `rounded-lg object-cover` |
| `src/pages/SubjectDiagnostic.tsx` | 三张封面改 `.jpg`；封面容器改为 `aspect-video` + `overflow-hidden` + `object-cover`，避免 16:9 原图被裁切或拉伸 |
| `src/pages/Overview.tsx` | 空状态图改 `.jpg`，加 `rounded-lg object-cover mix-blend-multiply` |
| `src/pages/DailyPlan.tsx` | 同上（保持 `h-20` 克制尺寸，不挤压正文） |
| `src/pages/Mistakes.tsx` | 同上（`h-24`，居中） |
| `public/sw.js` | `SHELL_CACHE` → `studyflow-shell-v2`；预缓存清单去掉 `favicon.svg` / `logo.svg`，改为 `logo.png` |

- 早期手写 SVG（`logo.svg`、`favicon.svg`、`assets/*.svg`）按任务单允许的方式作为降级备份保留，页面已不再引用；`scripts/generate-icons.mjs` 保留但不再是新品牌图标的来源（如误执行会覆盖 `icon-*.png`，属已知注意事项）。

### 10.4 安装包重打与公共通道注入

- 构建前设置 `VITE_PROXY_BASE_URL=https://studyflow-ai-9k4.pages.dev`，该变量被 Vite 内联进前端产物，桌面端因此默认走 Cloudflare Pages 的公共免费真 AI 通道（`functions/api/ai-proxy.ts` 自带 CORS，未改动代理代码）。
- `electron-builder.yml`：`signAndEditExecutable: false` → `signExecutable: false`。原配置会连图标与文件元数据一起跳过，导致安装包主程序仍显示 Electron 默认图标；改为只跳过签名后，图标与元数据写入正常执行，仍未引入任何证书。
- 产物：`release/StudyFlow-AI-Setup-1.0.0.exe` 约 122.2 MB（128,094,134 字节）+ `release/win-unpacked/`。已解包核对 `resources/app.asar` 内确实包含 `studyflow-ai-9k4.pages.dev` 与新的 `logo.png`、`cover-*.jpg`。

### 10.5 文档同步

- `README.md`：体验路线顶部加入正式线上地址；第七条素材表格改为“Nano Banana 定制生成 + 仅作静态视觉装饰”。
- `PROJECT_NOTES.md`：新增本阶段开发记录；第三条素材授权如实披露 AI 生图来源与“未用于拼装任何可交互 UI”；5.2 打包产物体积更新；第五节顶部加入正式在线体验地址。
- `docs/COMPETITION_POST.md`：第 59 行 `file://` 修正为 `app://`；第七节体验入口补上线上地址与“安装包默认接入公共真 AI 通道”。

### 10.6 自检

| 项目 | 结果 |
| --- | --- |
| `tsc -b` | 零错误 |
| `oxlint` | 0 warning / 0 error（48 个文件） |
| `vite build` | 成功；最大 chunk 为 `index` 282 kB、`vendor-katex` 259 kB，无 >500 kB 告警 |
| 产物核对 | `dist/index.html` 指向 `./icon-192.png`；`dist/sw.js` 为 `studyflow-shell-v2`；打包 JS 含 4 个新图片路径、`./logo.png` 与 `aspect-video` |
| 生产预览 HTTP | `/`、`/logo.png`、`/icon-192.png`、`/assets/cover-{finance,math,english}.jpg`、`/assets/empty-study.jpg` 全部 200，无 404 |
| 安装包 | `release/StudyFlow-AI-Setup-1.0.0.exe` 生成成功，图标与元数据已写入（仅跳过签名） |

### 10.7 环境说明与已知限制

- 本次执行环境中 `node` / `npm` 不在 PATH（`~/.trae-cn/sdks` 下无 Node SDK），因此全部命令改用仓库内 Electron 自带的 Node 运行时（`ELECTRON_RUN_AS_NODE=1`）执行等价命令：`node tsc.js -b`、`node oxlint`、`node vite.js build`、通过 `electron-builder` 的 Node API 构建安装包，参数与 `npm run build` / `npm run lint` / `npm run electron:build:win` 完全一致。
- 该环境无法启动带界面的浏览器做截图核对，视觉部分改用“生产预览 HTTP 200 + 构建产物内容核对”验证；如需人工确认视觉观感，可打开线上地址或安装包查看。
- 代理代码、三层调用逻辑、数据结构与业务组件均未改动；`release/`、`.env.local` 与任何密钥均未提交。

---

## 十一、云端账号体验降噪 + 满血版安装包重打（2026-12-13）

### 11.1 目标

- 内置官方云同步服务后，普通用户不应再看到让人困惑的“配置 Supabase 连接”主入口，只保留“邮箱 + 密码”登录 / 注册。
- 自定义服务器能力收拢为卡片底部一行折叠小字，默认折叠，且清空后能恢复内置官方服务。
- 用本机 `.env.local` 注入公共 AI 通道与官方云同步配置，重打满血版安装包。

### 11.2 代码改动（仅 UI 与配置来源优先级，未触碰同步算法）

| 文件 | 改动 |
| --- | --- |
| `src/lib/supabase.ts` | 配置来源优先级调整为“设置页手动保存的自定义服务器 > 环境变量”；默认（未手动保存过）仍使用环境变量注入的内置官方云服务；清空保存自动回落，`source` 取值与对外 API 完全不变 |
| `src/pages/Settings.tsx` | 已配置时主区域只保留“邮箱 + 密码”登录 / 注册表单与状态徽章；卡片底部新增一行折叠小字“高级选项：切换自定义 Supabase 服务器”（默认折叠），展开后是 URL / Key 表单 + “保存并切换” + “恢复内置官方服务”；未配置任何云端服务时仍走原有“仅本地模式”降级分支 |
| 卡片副标题 | 改为“用邮箱 + 密码登录后，电脑排课与平板批改之间自动同步；不登录也不影响本地使用” |

- 未改动 `cloudSync.ts`、快照脱敏、`syncWithAccount` 防抖推送等任何同步核心逻辑。

### 11.3 配置注入（本机 `.env.local`，不入库）

- `.gitignore` 第 17 行 `.env.*` 命中 `.env.local`，`git ls-files` 跟踪数为 0；`release/` 由第 34 行忽略，跟踪数同样为 0。
- `vite build` 自动读取本机 `.env.local`，三个变量（`VITE_PROXY_BASE_URL`、`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`）均已内联进前端产物；其中仅使用可公开的 publishable key，源码与文档中不出现其真实值。

### 11.4 自检与打包

| 项目 | 结果 |
| --- | --- |
| `tsc -b` | 退出码 0，零错误 |
| `oxlint` | 0 warning / 0 error（48 个文件） |
| `vite build` | 退出码 0，无 >500 kB chunk 告警；产物内已确认包含 Supabase URL、publishable key 与公共代理域名 |
| 安装包 | `release/StudyFlow-AI-Setup-1.0.0.exe`，128,094,371 字节（122.16 MB） |
| SHA256 | `EB56D72AE5F133D36222FE5C37F7421F1823F5739EEE28FA0B757250C5F8A4CE` |
| 产物核对 | 解包 `app.asar` 内已包含 Supabase URL、publishable key、公共代理域名与新品牌素材 |

### 11.5 文档同步

- `README.md` 第四节重写为“云端同步与环境变量”：说明在线版与安装包均已内置官方云同步，用户只需邮箱 + 密码；自建 Supabase 降级为可选高级用法。
- `docs/COMPETITION_POST.md`：技术架构与体验入口两处补充“内置官方云同步，仅需邮箱 + 密码”。
- `PROJECT_NOTES.md`：追加本阶段记录并更新 5.2 打包产物体积。

---

## 十二、V1.1 阶段：可信掌握度、全场景防丢题、四态首页与专注答题

> 阶段：V1.1（基线提交 `b4ad4b8`，已打标签 `v1.0-stable` 并推送远端）
> 日期：2026-12-13
> 范围红线：只实现任务单 A/B/C/D 四个模块，未提前开发 V1.2 / V1.2.1 任何功能；未做全局深色模式；未引入 `pdfjs-dist`；本阶段不重打 Windows 安装包。

### 12.1 模块 A：五态无约分证据驱动掌握度（完成）

- `src/types/study.ts`：新增 `MasteryLevel`、`ReviewUrgency`、`AttemptSource`、`AttemptRecord`（含预留 `disputed?` / `errorType?`）、`MASTERY_LEVEL_LABELS`、`REVIEW_URGENCY_LABELS`；`KnowledgeNode` 增量补充 `masteryLevel / evidenceCount / masteryBasis / isStableMastered / reviewUrgency / daysSincePractice`；`AccountStudyData` 新增 `attempts?` 与 `quizHistory?`，`createEmptyAccountStudyData()` 同步补空数组。
- 新增 `src/lib/mastery.ts`（纯函数，全站唯一真相源）：
  - 单题质量分：独立答对 78 / 90 / 98，提示后答对 66 / 76.5 / 83，答错 15 / 20 / 30（难度系数只进分子权重，绝不进分母，杜绝约分回 100）；
  - 近因指数加权 `0.78^i`，最多取最近 8 条，四舍五入取整；
  - 五态门槛：0 条待测评；1~2 条正在评估；3 条以上且分数 < 60 或最近连续 2 次答错为需要加强；3 条以上达标分数且含进阶题独立答对为熟练掌握；其余为基本掌握；
  - `isStableMastered`：熟练掌握且存在间隔 >= 24 小时（或跨自然日）的两次独立答对；
  - `computeReviewUrgency` 完全独立，时间流逝只影响紧迫度，绝不下调分数与等级；
  - `masteryBasis` 生成学生可读的判断依据；
  - `recomputeKnowledgeNodes` 统一派生 + `attemptId` 幂等去重 + 旧快照兼容（无证据但已有历史分数的节点保留展示）；
  - `computeOverallMastery` 整体均分仅统计 `weak / basic / mastered`，无结论时返回 `null`。
- `src/data/demo.ts`：游客示例画像改为“示例作答证据 + 五态派生”，确定性覆盖熟练掌握 / 基本掌握 / 需要加强 / 正在评估 / 待测评，并附带 1~2 个到期复习提醒。

### 12.2 模块 A3：摸底证据粒度与均分口径（完成）

- `src/lib/diagnostic.ts`：删除“已学但未被抽中按整体正确率估算 50~80 分”的逻辑；`buildMasteryFromDiagnostic` 改为返回 `{ nodes, attempts }`，仅为被抽中的 5 个知识点生成 `attemptId = diag_{diagnosticId}_{q.id}`、`source: 'diagnostic'`、`difficulty: 'intermediate'` 的作答证据；其余已学节点保持 `isLearned: true` + 待测评 + 0 分 + 非薄弱；`buildDiagnosticReport` 摘要改写为说明抽测知识点数、需要加强数与“已学待测”数量。
- `src/pages/Overview.tsx`：整体掌握度只统计已形成结论的知识点，全部待测 / 评估中时显示“评估中（已测 X 个知识点）”；薄弱列表严格取 `masteryLevel === 'weak'`。
- `src/pages/SubjectDiagnostic.tsx`：报告页区分“本次抽测”与“已学待测”，评分条对无结论节点显示“已学待测 / 评估中”而非百分制。
- `src/pages/DailyPlan.tsx`：薄弱点筛选改为按等级；同步修正“打卡加分”的旧口径 —— 掌握度只由作答证据派生，打卡仅记录学习动作（`toggleStudyTask` 不再直接加减分数）。

### 12.3 模块 B：全场景自动保存、后台生成防丢题与幂等计分（完成）

- `src/lib/storage.ts`：新增 `ActiveQuizDraft`、`ActiveDiagnosticDraft`（含已提交报告，刷新后可继续查看且不会重复提交）、`PendingAIJob`、`QuizQuestionDraftState`；按 `accountId + 学科(子方向)` 严格隔离读写；`recoverInterruptedJobs()` 启动时把残留 `running` 一律转为 `interrupted`；`removeAccountDrafts()` 删除账号时同步清理草稿与残留任务。大图只存 `mediaKey`（IndexedDB），LocalStorage 中不出现 Base64。
- `src/types/study.ts` 新增 `QuizHistoryRecord` / `QuizHistoryAnswer`（含题目、作答、逐行批改结果），每个账号最多保留最近 10 组。
- `src/store/AppContext.tsx`：
  - 新增 `recordAttempt(attempt)`，以 `attemptId` 做内存索引 + 状态双层去重，返回 `{ added, node }`；`applyQuizOutcome` 保留为兼容签名并内部转发；
  - 新增 `startAdaptiveQuiz` / `startDiagnosticQuiz`：先写 `running` 任务，再在 Provider 中异步生成，成功后做结构校验（题目非空、题干与解析非空、选项 >= 2、正确下标合法）才写入草稿并清除任务；失败写 `failed` 与中文原因；
  - 新增草稿 / 任务 / 历史练习的读取与写入 API、`clearQuizDraft`（同时清理未被错题本引用的草稿手写图）、`quizFocusMode`。
- `src/lib/snapshot.ts`：快照补齐 `attempts` 与 `quizHistory`；新增 `dedupeAttempts` 与 `normalizeEvidence`，云端 / 导入档案统一按 `attemptId` 去重后重算 `knowledgeByKey`；`FORBIDDEN_FIELDS` 与 `mergeAiPreferencesKeepKeys` 未改动，Key 不上云红线保持不变。
- `src/pages/QuizMe.tsx`：改为草稿驱动 —— 出题配置、题目、当前题号、逐题作答与批改结果、每题唯一 `attemptId` 全部落草稿；生成中切页不中断，返回后可见结果；残留任务展示“上次生成因退出未完成”并可一键重试；放弃 / 重新出题二次确认并提示额度影响；全部完成自动归档进历史练习，支持离线免费回看与删除。
- `src/pages/SubjectDiagnostic.tsx`：4 步进度、问卷、已选章节、5 道题与作答全部落草稿；生成走 AppContext 后台任务；提交后仅在抽中知识点计分，报告存入草稿避免重复提交；重新测水平有二次确认。
- `src/components/HandwritingPad.tsx`：新增 `initialImage` 属性，草稿中的手写图可作为底层位图恢复继续编辑并参与导出。

### 12.4 模块 C：四态首页、排版对比度、去黑话与 UI 细节（完成）

- `src/pages/Overview.tsx` 重写：删除公式渲染预览卡；问候语按时段生成、昵称只出现一次；第一屏按优先级渲染四态主任务卡（未完成练习 / 测评 → 今日待办与到期复习 → 今日已完成 → 首次使用三步引导），全部读取真实数据；到期复习提醒独立橙色提示条。
- `src/index.css`：`--color-text-muted` 调深为 `#475569`、`--color-text-subtle` 调深为 `#64748b`；新增 `--color-math / --color-finance / --color-english / --color-paper`；`--text-xs/sm/base/lg` 字号与行高整体上调（正文 16px、行高 1.6，最小文字 13px）。
- 去黑话：导航改为“选学科测水平 / 考考我 / 设置与 AI 服务”；日常页面把“定向摸底”改为“测测我的水平”、“掌握度画像”改为“我的学习情况”、“针对薄弱点智能出题”改为“专练我的薄弱点”，错题与手写页不再向学生裸露 `IndexedDB`、`Qwen-VL`、`LaTeX`、`DeepSeek`、`Mock` 等名词（统一为“AI 图片识别 / 演示批改（示例数据）/ 本地存储 / 数学公式”）。
- `src/pages/Settings.tsx` 分层：常用保留账号资料、AI 运行来源与通行码、云端账号同步、多端安装；API Key 表单、自定义云端服务器、离线备份、安全说明与本地数据维护收进默认折叠的“高级设置”。
- `src/components/layout/AppLayout.tsx`：为滚动容器 `<main>` 绑定 `ref`，路由切换复位到顶部；专注模式下隐藏 Sidebar / TopBar / BottomNav。
- 选中态：学科卡、章节项、出题模式 / 难度 / 题型、选择题选项统一补齐勾选图标、浅色底与 2px 高亮边框。
- `src/pages/Mistakes.tsx`：图片灯箱支持放大、缩小、重置 100%、鼠标滚轮缩放、`Esc` 或点击遮罩关闭。
- QuizMe 恢复草稿时自动滚动定位到上次停留题目。

### 12.5 模块 D：专注答题模式（完成）

- 出题成功后功能介绍与配置表单自动折叠为一行紧凑信息条（学科、范围、难度、完成进度 + 调整配置 / 重新出题 / 进入专注）。
- 专注顶栏：第 X / Y 题、进度条、纯白 ↔ 暖米白（`#FAF8F3`）纸底切换、退出专注（`Esc`）。
- 专注模式仅单题聚焦展示，底部固定操作栏“上一题 / 提交或查看解析 / 下一题”；离开 `/quiz` 或卸载自动复位，绝不影响其他页面导航；未提供任何深色模式。

### 12.6 自检日志（零容忍项）

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| TypeScript | `ELECTRON_RUN_AS_NODE=1 electron.exe typescript/bin/tsc -b` | 退出码 0，0 error |
| Lint | `oxlint` | 0 error / 0 warning（49 个文件，116 条规则） |
| 构建 | `vite build` | 通过，无 >500 kB chunk 告警（最大 `index` 325.78 kB、`vendor-katex` 259.03 kB、`vendor-react` 247.46 kB） |

### 12.7 核心算法与边界实测（临时校验脚本，跑完已删除）

用 Vite SSR 打包 `src/lib/mastery.ts` 与 `src/lib/diagnostic.ts` 后以 Electron 自带 Node 运行，共 26 项断言全部通过，关键结果：

| 场景 | 实测结果 |
| --- | --- |
| 基础题独立全对 3 题 | 78 分、`basic`（非 100、非 mastered） |
| 仅答对 1 题 | `evaluating`、`isWeak = false`、整体均分 `null`（不显示误导低分） |
| 进阶题独立全对 3 题 | 90 分、`mastered` |
| 提示后答对 3 题 | 77 分、`basic` |
| 最近连续 2 次答错 | `weak`（答对 1 题绝不判薄弱） |
| 5 道摸底提交 | 仅 5 个被抽中节点 `evidenceCount >= 1`，其余已学节点仍为待测评 0 分非薄弱 |
| 10 天未练习 / 30 天后重算 | 分数保持 90 不衰减、等级仍为 `mastered`、`reviewUrgency = urgent` |
| 同一 `attemptId` 重复 | `evidenceCount = 1`，不重复计分 |
| 旧快照（无 attempts、有历史 82 分） | 不崩溃、保留展示、给出展示等级 |
| 复习紧迫度分段 | 无记录 normal / 3 天 upcoming / 5 天 recommended / 30 天 urgent |
| 跨天两次独立答对 | `isStableMastered = true` |

### 12.8 八个持久化与防呆场景核对

| 场景 | 实现方式 | 结论 |
| --- | --- | --- |
| 切换页面保持原题与已作答 | 题组、作答、当前题号全部写 `ActiveQuizDraft`，Provider 持有并写入 LocalStorage | 通过 |
| 刷新 / 重启恢复草稿与摸底进度 | Provider 初始化读取草稿；手写图经 `mediaKey` 从 IndexedDB 还原；恢复后自动定位上次题目 | 通过 |
| 残留 running 任务重启 | `recoverInterruptedJobs()` 启动转 `interrupted`，页面展示“上次生成因退出未完成”+ 重试 / 忽略 | 通过 |
| 切换学科草稿独立 | 草稿键为 `accountId::subjectId(:direction)` | 通过 |
| 切换账号草稿与历史隔离 | 同上 + `quizHistory` 归属各账号 `AccountStudyData`；删除账号清理其草稿 | 通过 |
| 生成中切到首页再回来 | 生成在 AppProvider 内继续，完成后写草稿并清除任务，不重复耗额 | 通过 |
| 已批改题目重新打开 | 作答状态与 `attemptId` 落草稿，`recordAttempt` 双层去重 | 通过 |
| 放弃 / 重新出题 / 重新测水平 | 二次确认弹窗提示未完成题数与额度影响，确认后清草稿并清理未被错题本引用的手写图 | 通过 |
| 历史练习离线回看 | 全部完成自动归档（最多 10 组），支持查看原题、答案、解析与删除，0 AI 消耗 | 通过 |

### 12.9 界面冒烟验证（浏览器实测）

- `/overview`：四态主任务卡正常渲染，显示“第 3 天 · 薄弱点专项练习”、60 分钟与打卡控件，以及“已有 9 天未复习”的到期提醒。
- `/quiz`：出题成功后配置区自动折叠为一行紧凑信息条（学科 / 模式 / 难度 / 已完成 0 / 3 题 + 调整配置 / 重新出题 / 进入专注答题），第 1 题公式正常渲染。
- 专注模式：左侧导航、顶栏与底部导航全部隐藏，右上出现“退出专注（Esc）”，仅保留单题与固定操作栏。

### 12.10 合规核对与未做事项

- 全仓库源码与本次文档无直角引号；未硬编码任何 Key；未引入 `pdfjs-dist`；未修改 `docs/supabase_schema.sql`。
- 未实现 V1.2 / V1.2.1 功能（掌握地图、知识点级精确勾选、学习特征摘要、AI 分层引导、错因分类再练、间隔复习任务流、考试倒计时、讲义直出 3 题、争议题纠错 UI、7 天示例档案重塑、全局深色模式），仅按要求在 `AttemptRecord` 预留 `disputed?` 与 `errorType?`。
- 本阶段按任务单要求未重打 Windows `.exe` 安装包，`release/` 仍不参与 Git 提交。

### 12.11 变更文件清单

| 类型 | 文件 |
| --- | --- |
| 新增 | `src/lib/mastery.ts` |
| 修改（类型 / 数据） | `src/types/study.ts`、`src/data/demo.ts`、`src/lib/diagnostic.ts`、`src/lib/storage.ts`、`src/lib/snapshot.ts` |
| 修改（状态） | `src/store/appContext.ts`、`src/store/AppContext.tsx` |
| 修改（页面 / 布局 / 样式） | `src/pages/Overview.tsx`、`src/pages/SubjectDiagnostic.tsx`、`src/pages/QuizMe.tsx`、`src/pages/DailyPlan.tsx`、`src/pages/Mistakes.tsx`、`src/pages/Settings.tsx`、`src/components/layout/AppLayout.tsx`、`src/components/layout/navConfig.ts`、`src/components/HandwritingPad.tsx`、`src/index.css` |
| 文档 | `docs/collab/TRAE_REPORT.md`、`PROJECT_NOTES.md` |

## 十三、V1.2 阶段：知识掌握地图 + 精确进度 + AI 分层引导 + 错因分类再练 + 间隔复习与灵活课表

### 13.1 阶段目标与范围
按 `docs/collab/NEXT_TASK.md`（V1.2 任务单）落地五大模块，并先完成 §0.2 的 5 处 V1.1 前置微修复（复习后刷新 `nextReviewAt`、游客演示证据基线等）。严守范围红线：不做 V1.2.1（AI 争议纠错按钮 UI、修改 `docs/supabase_schema.sql`、重塑独立 7 天示例档案）、不做全局深色模式、不引入 `pdfjs-dist`、暂不重打 Windows `.exe`、全仓 0 直角引号 / 0 硬编码 Key。

### 13.2 模块完成情况
- 模块 A 个人轻量知识掌握地图：新增 `src/components/KnowledgeMap.tsx`，按章节渲染知识点矩阵 + 五态着色，点击节点弹出详情抽屉（掌握分、证据条数、判断依据、相关错题），抽屉内一键“针对这个知识点专项练习”跳转 `/quiz?target=<kid>`；嵌入 Overview 与 SubjectDiagnostic 报告页。无重型图谱依赖。
- 模块 B 知识点级精确进度：`LearningProgress.learnedKnowledgeIds` 精确记录已学知识点；SubjectDiagnostic 支持知识点级勾选 + “老师今天讲到这里”按章批量勾选；`resolveLearnedKnowledgeIds` 统一真相源，摸底、排课、地图均不超纲，旧账号 `currentChapterId` 100% 兼容。
- 模块 C 跨题学习特征摘要 + AI 三层分层引导：新增 `src/lib/learnerProfile.ts`（6 大错因计数、正确率、提示依赖度、薄弱数、3~6 个可解释 `learnerTags`）；AiTutorDrawer 接入 QuizMe，提交答案前可用“提示我 / 引导我”，`usedHint` 独立 0.85 系数，限 6 轮，带离线拆解兜底。
- 模块 D 6 大错因分类 + 针对错误再练一道：新增 `src/lib/errorTypes.ts`（concept_gap / formula_error / strategy_missing / calculation_error / reading_error / prerequisite_gap）；答错后展示错因下拉，学生可手改确认（`errorTypeConfirmed`）；错题本与“考考我”均支持“针对这个错误再练一道”（`followup=1&errorType=`）并联动掌握度。
- 模块 E 间隔复习 + 灵活课表 + 成长反馈：间隔复习优先 0 额度复用历史题；灵活课表支持考试倒计时（按考试日自动推算总天数）、按星期分配每日时长（填 0 = 休息）、15 分钟快刷模式、未完任务顺延（`rolloverUnfinishedTasks`）；课堂讲义直出 3 题；新增 `src/lib/growth.ts` 真实正向成长反馈（本周答对 / 本周新掌握 / 连续打卡 + 正向 chips）。

### 13.3 修复的真实缺陷（本会话闭环）
- 类型层 8 处字段不匹配（交接摘要误报 tsc 已通过，实际重跑 `tsc -b` 报 8 error，已全部修复）：`growth.ts` 误用 `node.lastActivityAt`（应为 `lastPracticedAt`）；`KnowledgeMap.tsx` 节点无 `chapterTitle` 字段（改用章节映射）与 `masteryLevel` 可空作索引（补 `?? 'unassessed'`）；`DailyPlan.tsx` 传 `undefined` 给需 `null` 的 `resolveLearnedKnowledgeIds`；`Mistakes.tsx` 本地 analysis 状态类型缺 `errorType`；`QuizMe.tsx` 误读 `profile.tags`（应为 `learnerTags`）。
- AI 排课分支漏写字段：`generateStudyPlan` 的 AI 成功分支（DeepSeek / 公共免费通道）返回的 plan 未携带 `examDate` / `weeklyMinutes` / `startDate`，导致设置考试日期并重新生成后倒计时不显示；已镜像本地排课路径补齐，浏览器实测“距考试还有 10 天”正常出现。
- `AppContext` 中 `updateMistakeErrorType` 已声明但未注入 context value（运行时 Mistakes 页会崩溃），已补入 value 与依赖。
- oxlint：V1.1 基线 0 warning，V1.2 初始引入 8 个 warning 已全部清零（含 `border-line` 非项目 token → 改 `border-border`、effect 内 setState、冗余依赖等）。

### 13.4 构建、Lint 与拆包（零容忍项）
- `tsc -b`：退出码 0，0 error。
- `oxlint`：`Found 0 warnings and 0 errors`（54 文件，116 规则）。
- `vite build`：成功，无 >500 kB chunk 告警。主要 chunk：`index` 367.30 kB / gzip 108.61 kB、`vendor-katex` 259.03 kB、`vendor-react` 247.46 kB、`vendor-supabase` 212.94 kB、`vendor-icons` 27.83 kB。

### 13.5 浏览器冒烟实测（游客模式，无 Key）
- `/overview`：“个人知识掌握地图”与“最近成长”卡均渲染；点击知识节点（如“函数的概念与性质”）弹出详情抽屉，显示掌握分与证据条数；点“针对这个知识点专项练习”成功跳转 `/quiz`。控制台无错误。
- `/quiz`：金融学出题后，提交前“提示我 / 引导我”按钮可见；提交错误答案后出现 6 类错因下拉与“针对这个错误再练一道”按钮；点开引导抽屉显示“AI 老师一对一引导 第 1 / 6 轮”并离线兜底回复，无崩溃。
- `/plan`：点“调整参数重新排课”展开表单，可见考试日期 input、“15 分钟快刷模式”复选框、可折叠“按星期分配每日时长”（勾选后出现周一~周日分钟输入）；设置考试日期后辅助文案出现，重新生成课表后头部显示“距考试还有 10 天”；成长条显示“本周答对 / 本周新掌握 / 连续打卡”。全部通过。

### 13.6 合规核对与未做事项
- 全仓复扫：0 直角引号、0 硬编码 API Key（`sk-` 模式 0 匹配）、未引入 `pdfjs-dist`、V1.2 阶段未修改 `docs/supabase_schema.sql`（V1.2.1 已补齐，见第 14 节）。
- 未做（V1.2 严守范围）：V1.2.1 功能（已于第 14 节全部完成）、全局深色模式、Windows `.exe` 重打。V1.2 未新增任何第三方 npm 依赖。
- `release/` 仍不参与 Git 提交。

### 13.7 变更文件清单

| 类型 | 文件 |
| --- | --- |
| 新增 | `src/lib/growth.ts`、`src/lib/errorTypes.ts`、`src/lib/learnerProfile.ts`、`src/components/KnowledgeMap.tsx` |
| 修改（类型 / 数据） | `src/types/study.ts`、`src/lib/diagnostic.ts`、`src/lib/mastery.ts`、`src/lib/planner.ts`、`src/lib/storage.ts`、`src/data/demo.ts`、`src/data/module5Demo.ts` |
| 修改（状态 / 服务） | `src/store/appContext.ts`、`src/store/AppContext.tsx`、`src/services/aiClient.ts` |
| 修改（页面 / 组件） | `src/pages/Overview.tsx`、`src/pages/SubjectDiagnostic.tsx`、`src/pages/QuizMe.tsx`、`src/pages/Mistakes.tsx`、`src/pages/DailyPlan.tsx`、`src/pages/Settings.tsx`、`src/components/AiTutorDrawer.tsx` |
| 文档 | `docs/collab/TRAE_REPORT.md`、`PROJECT_NOTES.md`、`README.md` |

---

## 14. V1.2.1 赛前封板交付报告（2026-12-13）

### 14.1 第 0.2 节 4 处微抛光（全部收尾）

1. **报告文档引号清理**：删除 `TRAE_REPORT.md` 中示例直角引号，全仓复扫仅剩 0 处直角引号。
2. **课堂总结直出巩固题**：刚提炼完成的总结卡底部新增显式主按钮“根据本节讲义出 3 道巩固题 →”，直接读取该总结的标题、核心大纲与公式卡片，调用 `generateLectureQuiz` 生成 2 选 1 主观共 3 题，写入草稿并跳入 `/quiz`；历史总结的图标按钮同步改为带文字的“出 3 题”，未绑定章节时自动回退该学科首章知识点，不再禁用。
3. **AI 引导抽屉增强**：顶栏新增 learnerTags 胶囊（最多 3 个，可展开查看完整注入摘要）；提交后新增“没看懂 / 换一种讲法”快捷追问芯片，点击即直接发送，无需手动输入。
4. **零额度复盘提示**：`QuotaCostHint` 在出题、摸底、排课、识图、讲义出题、错因再练等按钮旁展示“预计消耗 1 次 · 今日余 N 次”；额度为 0 时在答题页与课表页顶部展示温和提示条，明确“仍可免费复盘历史错题 / 历史练习 / 本地课表与演示题库”。

### 14.2 模块 A：AI 答案纠错与争议撤分闭环

- **数据契约**：新增 `DisputeReason`（题目有误 / 答案有误 / 解析看不懂 / 超出学习范围）与 `DISPUTE_REASON_LABELS`；`AttemptRecord` 新增 `disputed / disputeReason / disputedAt / questionId`；练习草稿状态与历史练习答案新增争议字段，随快照持久化并在刷新后恢复。
- **全站重算**：新增 `markAttemptDisputed(attemptId, reason, restore)`，标记 / 撤销后基于该学科全部有效证据调用 `recomputeKnowledgeNodes` 重算知识点、薄弱点与复习排期，并同步本地草稿争议状态；`recomputeKnowledgeNodes` 同步修正为争议证据不参与掌握度、错因紧迫度与下次复习日期，避免“争议后复习提醒仍在”。
- **入口覆盖**：常规做题与专注模式的解析区新增可展开“对本题有疑问 / 纠错”，提供三类撤分按钮、“解析看不懂 · 换种讲法”（打开 AI 引导抽屉）与“重新核查”；历史练习回看每题新增争议标记与撤销；摸底报告逐题复盘同步提供三类撤分与重新核查入口，覆盖四类复盘场景。
- **前置校验**：新增 `isChoiceQuestionConsistent`，在 AI 返回、`normalizeRawQuestion`、`normalizeAdaptiveQuestion` 与 `isValidQuizQuestion` 四处拦截重复选项、答案下标越界、解析字母与标准答案冲突的坏题，坏题不进入草稿。
- **重新核查**：新增 `recheckQuizQuestion`，有个人 Key 或公共通道时由文本模型复核题干 / 选项 / 答案 / 解析一致性；无额度或离线时走本地一致性校验并明确标注来源。

### 14.3 模块 B：服务端代理失败回滚与前端扣前透明

- `functions/api/ai-proxy.ts` 与 `api/ai-proxy.ts` 同步新增 `unbump` 与 `hasValidCompletion`：上游非 2xx、返回体无有效 `choices[0].message.content`、请求超时或网络异常时立即回滚访客与全局计数，错误文案明确“本次失败未消耗免费体验额度”；只有成功返回有效内容才正式扣减。
- 前端新增 `QuotaHint.tsx`（`QuotaCostHint` / `QuotaExhaustedBanner` / `FreeReviewBadge`），在调用前展示剩余额度，复用历史题时显示“复用历史题 · 不消耗 AI 额度”，额度耗尽时提供免费复盘指引。

### 14.4 模块 C：独立隔离的 7 天体验示例学习档案

- `src/data/demo.ts` 新增 `buildSevenDayDemoStudyData`：以高等数学第一章为已学范围，23 条作答证据跨越过去 7 天，经真实 `recomputeKnowledgeNodes` 派生五态（熟练掌握 / 基本掌握 / 需要加强 / 正在评估 / 待测评），并包含 1 个“9 天未复习但保持 90 分熟练掌握”的经典对照点。
- 档案同时预置：1 份已完成的 5 题摸底报告、2 组历史练习（含 1 道错题可测试争议撤分）、4 道覆盖公式 / 概念 / 计算 / 审题错因的错题、1 份课堂总结与公式速查卡、1 份含考试倒计时与星期差异时长的 14 天课表；金融学与英语 CET-4 提供轻量基础画像，切换学科不空屏。
- 隔离与重置：示例档案固定使用 guest 账号空间；`ensureDemoStudyData` 仅在游客空间为空时注入，已有真实游玩内容绝不覆盖；游客昵称与学段统一为“示例档案 · 大一高数同学”；全站顶部展示诚实横幅（数据仅存本机、创建真实账号即从零开始），并提供“重置示例状态”与账号菜单内的“重置 7 天示例学习档案”；云端自动推送显式跳过游客账号，创建个人账号后数据零串扰。

### 14.5 模块 D：Supabase 安全加固

- `docs/supabase_schema.sql` 补齐表级权限：撤销 `anon` 与 `public` 的全部权限，向 `authenticated` 授予 schema usage 与 `select / insert / update / delete`，避免新版 Supabase 报 42501。
- 三条 RLS 策略改为幂等：先 `drop policy if exists` 再创建，并显式限定 `to authenticated`；update 策略补齐 `with check (auth.uid() = user_id)`，脚本可安全重复执行。

### 14.6 自检与验证

- `tsc -b`：退出码 0，0 error。
- `oxlint`：`Found 0 warnings and 0 errors`（55 文件，116 规则）。
- `vite build`：成功，无 >500 kB chunk 告警；`index` 402.06 kB / gzip 118.12 kB，`vendor-katex` 259.03 kB，`vendor-react` 247.46 kB，`vendor-supabase` 212.94 kB。
- 纯函数回归脚本 25 项全部通过（临时脚本位于系统临时目录，不纳入仓库）：示例档案 23 条证据、五态俱全、1 份测评 / 2 组历史 / 4 道错题 / 1 份讲义 / 14 天课表、空空间注入与已有内容不覆盖；争议后“需要加强”节点 1 → 0、薄弱点数量减少、复习排期移除、撤销后完整恢复、其他知识点不受影响；重复选项 / 越界答案 / 解析冲突均被拒收；代理上游 500 连续两次额度 8 → 8 不扣减，成功请求正常 8 → 7。

### 14.7 合规红线核对

- 未新增计划外功能，未做全局深色模式，未引入 `pdfjs-dist`，V1.2.1 封板提交时未重打 Windows `.exe`（后续按用户要求补打，见 14.9），`release/` 仍不参与 Git 提交。
- 全仓 0 直角引号、0 硬编码 API Key（`sk-` 模式 0 匹配）；本轮未新增任何第三方 npm 依赖。
- API Key 仍仅在本机加密存储，云端同步与离线导出继续物理剥离。

### 14.8 变更文件清单

| 类型 | 文件 |
| --- | --- |
| 新增 | `src/components/QuotaHint.tsx` |
| 修改（数据 / 算法） | `src/types/study.ts`、`src/lib/storage.ts`、`src/lib/mastery.ts`、`src/data/demo.ts` |
| 修改（状态 / 服务） | `src/store/appContext.ts`、`src/store/AppContext.tsx`、`src/services/aiClient.ts`、`api/ai-proxy.ts`、`functions/api/ai-proxy.ts` |
| 修改（页面 / 组件） | `src/pages/QuizMe.tsx`、`src/pages/Mistakes.tsx`、`src/pages/SubjectDiagnostic.tsx`、`src/pages/DailyPlan.tsx`、`src/components/AiTutorDrawer.tsx`、`src/components/layout/AppLayout.tsx`、`src/components/layout/AccountSwitcher.tsx` |
| 文档 / SQL | `docs/collab/TRAE_REPORT.md`、`docs/supabase_schema.sql`、`PROJECT_NOTES.md`、`README.md` |

### 14.9 V1.2.1 桌面安装包补打记录（2026-12-13 21:55）

- 按用户要求注入 `VITE_PROXY_BASE_URL=https://studyflow-ai-9k4.pages.dev` 后重新执行前端构建与 electron-builder，生成包含 V1.2.1 全部改动的 Windows 包。
- 新安装包：`release/StudyFlow-AI-Setup-1.0.0.exe`，128,118,418 字节，SHA256 `2F315CB076E17FBF8BF12BC863CFC7DA1008A8AE573CFE312D92A1ED7E9B7AFC`。
- 免安装目录：`release/win-unpacked/StudyFlow AI.exe`，250,873,856 字节；`app.asar` 已确认包含“已标记争议”“7 天示例学习档案”“根据本节讲义出 3 道巩固题”等 V1.2.1 文案与线上代理地址。
- 桌面快捷方式 `StudyFlow AI.lnk` 已重建，指向新免安装目录并沿用应用内嵌图标。
- 打包时使用仓库内 Electron Node 运行时，并设置 `ELECTRON_NO_ASAR=1` 规避 asar 运行时对 electron-builder 打包的干扰；`release/` 仍未纳入 Git。

---

## 十五、V1.2.2 全学科稳定性与通行码体验热修复（2026-12-13）

### 15.1 目标与范围

依据 `docs/collab/NEXT_TASK.md`（提交 9e2b573，V1.2.2 热修复单）落地，不写单一学科特判，确保高等数学、金融学、英语（CET-4 / CET-6 / IELTS）全部统一受益：代理防截断、全学科 AI 排课通用自愈、其余 4 条 AI 链路通用容错、路演通行码全站明确展示。

### 15.2 修复项 1：代理防截断

| 位置 | 改动 |
| --- | --- |
| `functions/api/ai-proxy.ts` / `api/ai-proxy.ts` | `deepseek.maxTokens` 由 2048 提升至 4096（qwen 保持 2048），避免排课 / 考考我 / 课堂总结长文本在 2048 处被拦腰截断导致 JSON 断裂 |
| `src/services/aiClient.ts` | `generateStudyPlan` 的 `maxTokens` 由 8192 下调至 4096，与服务端代理上限对齐；`generateDiagnosticQuiz` 由 2048 提升至 3072，覆盖高数带公式的 5 道摸底题 |

### 15.3 修复项 2：全学科 AI 排课通用自愈

- `src/lib/planner.ts` 抽离并导出与本地引擎同源的 `effectiveTotalDays` / `effectiveDailyMinutes` / `minutesForDay`，新增 `scaleTaskMinutes`（每日时长严格配平）与 `buildFallbackTaskForDay`（漏排单天兜底）。`buildLocalStudyPlan` 改为复用同一套有效参数，examDate 倒计时 / fastMode 15 分钟 / weeklyMinutes 含 0 分钟休整日（含 7 天全 0 防呆）口径完全一致。
- `src/services/aiClient.ts` 的 `buildStudyPlanPrompt` 同步考试倒计时、fastMode、weeklyMinutes 休整日清单到提示词；零薄弱点时声明禁止输出 review、全已学时声明禁止输出 new_chapter；`description` 限 25 字、超过 10 天每天 1～2 条；JSON 示例 type 随约束动态切换。
- `normalizeStudyTasks` 重写为容错自归一化：非薄弱 review 自动降级 practice、非未学 new_chapter 尝试用 knowledge.chapterId 补齐否则降级 practice、非法 ID / 名称微偏自动纠偏或清空、越界 dayIndex 直接丢弃不抛错；每日时长用 `minutesForDay` 配平、缺天用 `buildFallbackTaskForDay` 局部补全，仅当无可解析有效任务时才回退本地引擎。
- `src/pages/DailyPlan.tsx`：handleGenerate 传入与本地引擎一致的 effective totalDays / dailyMinutes；按星期分配 7 天全 0 时前端拦截提示；切换学科 / 切换英语子方向时清空旧课表的生成报错与兜底原因，避免残留误导。

### 15.4 修复项 3：其余 4 条 AI 链路通用容错

| 场景 | 改动 |
| --- | --- |
| 选择题答案解析 | 新增共用 `parseChoiceAnswerIndex`，摸底与考考我统一兼容数字下标、A/B/C/D 字母（含 `A.` / `选项 C` 前缀、大小写）与完整选项文本，避免模型返回 `"answer":"B"` 被误判丢弃 |
| 考考我知识点匹配 | `normalizeAdaptiveQuestion` 按 ID 精确 → 名称精确 → 去空白相等 → 名称包含模糊匹配，全部未命中时按题号轮询 `params.targets[index % length]` 保底，不再因单题知识点对不上整组回退演示题库 |
| 缺题局部补齐 | 摸底 AI 已生成 ≥3 道合法真题、或考考我 ≥1 道时，保留全部合法 AI 真题，仅用同范围同难度本地示范题补齐所缺题量，不再整组扔掉回退演示题库 |
| 错题识图 / 课堂总结 | 错题识图 knowledgeId 支持名称精确 / 模糊包含匹配，未命中取本学科首项保底；短课堂总结 outline ≥1 即放行，缺失标题与高频考点时自动从 outline 前 3 条精炼补齐 |

### 15.5 修复项 4：路演通行码全站展示

- `src/lib/publicQuota.ts` 的 `useAiRunSource` 返回值新增 `passcodeUnlocked` 字段；公共通道解锁时 label 改为“通行码已解锁 · 无限次使用”、detail 改为“不消耗公共免费额度”。
- `src/components/layout/TopBar.tsx`：桌面徽标解锁时使用醒目 accent 正向样式；移动端修正写死余量的 Bug，解锁时展示“无限次”。
- `src/components/QuotaHint.tsx`：`QuotaCostHint` 解锁时展示“通行码已解锁 · 无限次使用（不消耗公共额度）”且不依赖额度加载状态；`QuotaExhaustedBanner` 解锁时直接隐藏。
- `src/components/AiTutorDrawer.tsx`：解锁时输入区提示改为“通行码已解锁 · 无限次对话（不消耗公共额度）”，`publicChannel` 判断纳入 passcode，剩余 0 也可正常发问。
- 4 处成功提示文案：`DailyPlan` / `Mistakes` / `SubjectDiagnostic` / `AppContext` 在通行码解锁时同步切换为不消耗公共额度的表述。
- `src/pages/Settings.tsx`：识图说明在解锁时改为“通行码已解锁，文本与识图均无限次使用，不消耗公共额度”，`visionPublicReady` 纳入 passcode。

### 15.6 自检与验证

- `tsc -b`：0 error。
- `oxlint`：0 warning / 0 error（55 文件）。
- `vite build`：成功，无 >500 kB chunk 告警（最大 chunk 406.78 kB）。
- 临时回归脚本（98 项断言，跑完已删除，未入库）全部通过：覆盖金融学 / 高等数学 / 英语 CET-4 / CET-6 / IELTS 五组，验证 normalizeStudyTasks 降级清洗与每日配平、7 天全 0 防呆、零薄弱 / 全已学 Prompt 约束、examDate 倒计时、fastMode 15 分钟配平、scaleTaskMinutes 精确配平、兜底任务、parseChoiceAnswerIndex 全形态、演示题库全学科可用、本地排课每日时长合规。
- 合规核对：V1.2.2 新增行 0 直角引号、0 硬编码 API Key（`git diff HEAD` 仅检查新增行确认）。

### 15.7 合规与未做

- 本轮未新增任何第三方 npm 包，未引入 `pdfjs-dist`，未做全局深色模式，未重打 Windows 安装包。
- API Key 仍仅在前端本机加密存储，云同步与离线导出前强制剥离；`release/` 保持在 Git 之外。
- 未做：历史演示 / 提示词 / 旧文档字符串中遗留的直角引号属于既有内容，不在本次热修范围内，建议另立清扫任务统一处理。

---

## 十六、V1.2.3 通行码全链路根治与双端同步封包（2026-12-13）

### 16.1 目标与范围

按 `docs/collab/NEXT_TASK.md`（提交 6ff4e99，V1.2.3 强化热修单）一次完成四个模块：服务端代理通行码校验加固、前端额度状态机根因修复、设置页通行码真校验反馈、PWA 缓存刷新与网页端 / PC 桌面端 100% 同步重封包。

### 16.2 模块 1：服务端代理通行码校验加固

| 位置 | 改动 |
| --- | --- |
| `functions/api/ai-proxy.ts` / `api/ai-proxy.ts` | `isPasscodeValid` 改为 `passcode.trim().toLowerCase() === expected.toLowerCase()`，忽略大小写与首尾空白，手机端小写输入也能稳定通过 |
| `GET ?action=status` | 新增 `passcodeConfigured` 与 `passcodeExpectedLength` 两个非敏感诊断字段，只告知是否配置与位数，绝不返回任何明文字符 |
| `onRequestPost` / `handler` 复核 | `bypass === true` 时全程跳过 `bump`，成功、上游异常、超时三条分支均返回 `X-AI-Bypass: true` 与 `X-AI-Remaining: String(config.visitorLimit)` |

### 16.3 模块 2：前端额度与通行码状态机根因修复

- **并发竞态**：`refreshPublicQuota(force = false)` 引入递增 `requestSeq`，`force = true` 时无视 `inflight` 强制携带最新 `getDemoPasscode()` 发起新请求并附加 `cache: 'no-store'`；响应仅在 `seq === requestSeq` 时写回，过期旧响应直接丢弃；`inflight` 只由最新一次请求清空。
- **状态重置与跨标签页同步**：`setDemoPasscode` 写入 / 删除本地通行码后立即 `setState({ status: 'unknown', passcodeUnlocked: false })`；新增 `window.addEventListener('storage', ...)` 监听 `LS_PASSCODE`（含 `key === null` 的 clear 场景）自动 `refreshPublicQuota(true)`。
- **响应头解析**：新增导出函数 `parseHeaderInt(header: string | null): number | null`，仅在存在且为非空有限数字时解析；`applyQuotaFromResponse` 缺失响应头时沿用旧值，`bypass === true` 直接锁满额并置 `passcodeUnlocked: true`，响应显式带回 `x-ai-bypass: false` 时同步撤销解锁。
- **三处余量归零拦截点直放**：`resolvePublicChannel` 在 `channels` 校验之后、`remaining <= 0` 判定之前插入解锁直放；`useAiRunSource` 的 `textPublic / visionPublic` 改为 `passcodeUnlocked || remaining > 0`；`aiClient.ts` 的 `exhausted` 加入 `!snapshot.passcodeUnlocked` 前置条件。
- **状态字段**：`PublicQuotaState` 新增 `passcodeConfigured` 与 `passcodeExpectedLength`，由状态探测接口写入。

### 16.4 模块 3：设置页通行码真校验与小眼睛

- `savePasscode` 改为 `async`：`setDemoPasscode(trimmed)` 后 `await refreshPublicQuota(true)`，按真实结果分 `success / error / info` 三色提示，彻底消除假绿勾：
  - 留空 → `info`：已清空通行码，将按普通访客额度计数。
  - `passcodeUnlocked === true` → `success`：通行码校验通过！已解锁无限次使用（不消耗公共额度）。
  - 服务端不可达 → `info`：通行码已保存在本机，当前未能连接公共服务，联网后将自动校验。
  - `!passcodeConfigured` → `error`：服务端尚未配置路演通行码（DEMO_PASSCODE）。
  - 其余未通过 → `error`：附带“你输入了 X 位，服务端配置为 Y 位”并引导点击小眼睛核对字符。
- 输入框新增明文 / 密文小眼睛切换（`Eye / EyeOff`）与回车直接保存；保存期间按钮切换为 `Loader2` 加载态并禁用重复点击。
- `modeText` 在 `mode === 'public' && quota.passcodeUnlocked` 时返回“通行码已解锁 · 无限次使用（不消耗公共额度）”；按钮旁灰字在解锁时切换为“通行码已解锁：文本与识图均无限次使用，不消耗公共额度”。

### 16.5 模块 4：PWA 缓存刷新与双端同步封包

- `public/sw.js`：`SHELL_CACHE` 升为 `studyflow-shell-v3`、`RUNTIME_CACHE` 升为 `studyflow-runtime-v2`，网页端与手机 PWA 打开即自动淘汰旧缓存。
- 重打桌面端：仅通过命令行环境变量注入 `VITE_PROXY_BASE_URL=https://studyflow-ai-9k4.pages.dev`、`VITE_SUPABASE_URL=https://eizudisyqsybylberrih.supabase.co`、`VITE_SUPABASE_ANON_KEY=sb_publishable_kSVcBLiZbxBlwGpjXRC65A_bjBiIQwf`，未写入源码、未提交 `.env.local`。
- 新安装包：`release/StudyFlow-AI-Setup-1.0.0.exe`，128,119,738 字节，SHA256 `43F8B4838D83607DBE55900CDE2E344C4609D6A332EB651A68280057A2362BCA`；免安装目录 `release/win-unpacked/StudyFlow AI.exe` 同步更新，桌面快捷方式 `StudyFlow AI.lnk` 已重建并指向新目录。
- `app.asar` 核验：`通行码已解锁 · 无限次使用`、`通行码校验未通过`、`studyflow-ai-9k4.pages.dev`、`eizudisyqsybylberrih.supabase.co`、`studyflow-shell-v3`、`passcodeExpectedLength` 全部命中（扫描 273 个文本文件）。
- 桌面端冒烟：启动 `release/win-unpacked/StudyFlow AI.exe`，窗口标题渲染为“极简 AI 学习助手 · StudyFlow AI”，截图确认左侧导航、顶栏公共通道徽标与学科进度卡片完整渲染，非白屏。

### 16.6 自检与验证

- `tsc -b`：退出码 0，0 error。
- `oxlint`：`Found 0 warnings and 0 errors`（55 文件，116 规则）。
- `vite build`：成功，无 >500 kB chunk 告警（最大 `index` 409.08 kB / gzip 120.38 kB，`vendor-katex` 259.03 kB，`vendor-react` 247.46 kB，`vendor-supabase` 212.94 kB）。
- 临时校验脚本 16 项断言全部通过（跑完即删，未入库）：
  | 断言 | 结果 |
  | --- | --- |
  | 代理 `isPasscodeValid` 忽略大小写与首尾空白（` roadSHOW2026 `） | passcodeUnlocked=true |
  | `status` 返回 `passcodeConfigured=true` 与 `passcodeExpectedLength=12` | 通过 |
  | 响应体不含通行码与两把服务端密钥明文 | 通过 |
  | 通行码不匹配时 `passcodeUnlocked=false` 且仍给出位数 | 通过 |
  | Vercel 版同步忽略大小写与空白 | 通过 |
  | `parseHeaderInt(null)` / 空串返回 `null`，`'0'` / `'5'` 正常 | 通过 |
  | 缺失响应头时 `applyQuotaFromResponse` 余量 8 → 8 不刷零 | 通过 |
  | 余量 0 且解锁时 `resolvePublicChannel` 放行并返回满额 8 | 通过 |
  | 余量 0 且解锁时 `useAiRunSource` 输出 public 模式 + 通行码已解锁文案 + 文本识图均 public | 通过 |
  | `force=true` 携带最新通行码（空 → RoadShow2026）发起新请求 | 通过 |
  | 过期旧响应不覆盖新解锁态（afterFresh / afterStale 均 true） | 通过 |
  | `storage` 事件已注册且变更触发一次新的强制探测 | 通过 |
- 合规复检：全仓 75 个文本文件 0 直角引号（含 `PROJECT_NOTES.md` 与本文档）、0 硬编码 API Key（`sk-` 长串 0 匹配）、`.env.local` 与 `release/` 均未被 Git 跟踪（`git ls-files release` 为 0 条）。

### 16.7 合规红线核对

- 未新增计划外功能、未新增第三方 npm 依赖、未引入 `pdfjs-dist`、未做全局深色模式。
- 服务端仍只从环境变量读取 `DEEPSEEK_API_KEY` / `QWEN_API_KEY` / `DEMO_PASSCODE`，新增诊断字段仅含布尔与位数，不含任何明文字符。
- 三个前端注入变量均为可公开的地址与 publishable key，仅通过命令行环境变量注入，未硬编码进源码。
- `release/` 与 `.env.local` 继续留在 Git 之外，API Key 仍仅在本机加密存储。

### 16.8 变更文件清单

| 类型 | 文件 |
| --- | --- |
| 服务端 | `functions/api/ai-proxy.ts`、`api/ai-proxy.ts` |
| 前端状态 / 服务 | `src/lib/publicQuota.ts`、`src/services/aiClient.ts` |
| 页面 | `src/pages/Settings.tsx` |
| PWA | `public/sw.js` |
| 文档 | `docs/collab/TRAE_REPORT.md`、`PROJECT_NOTES.md` |




---

## 十七、V1.2.4 B 站网课合法联动（边看边记）+ 全闭环精准推荐（2026-12-15）

> 基线提交：`3044a78`（V1.2.3 双端对齐已验收）
> 任务单：`docs/collab/NEXT_TASK.md`（提交 `8e86895`）
> 范围红线：只实现模块 A/B/C/D，未改动掌握度算法、代理逻辑与云端同步算法；未爬取 B 站音视频流 / 字幕接口，未编造 BV 号，未新增视频下载或解析依赖。

### 17.1 模块 A：纯前端链接解析与精准推荐引擎

- `src/types/study.ts`：新增 `BilibiliVideoRef`（`bvid / page / startSeconds / url / embedUrl / title`），并给 `LectureNote` 增加可选 `bilibiliVideo`。
- `src/lib/bilibili.ts`（新增，零外部依赖）：
  - `parseBilibiliInput` 兼容完整网页链接、移动端链接、App 分享文案（`\u3010...\u3011` 内标题提取并清洗引号）与纯 BV 号，支持 `?p=2&t=125`；
  - `b23.tv` 短链返回明确中文引导，非法输入只给温和提示，不抛异常；
  - `buildBilibiliSearchUrl` 生成 `search.bilibili.com/all?keyword=...&order=totalrank` 站内直达；
  - `parseTimestampText` / `formatTimestamp` 支持 `05:20`、`1:02:15`、`125` 双向转换；
  - `sanitizeBilibiliVideoRef` 供快照恢复时校验，拒绝脏链接进入播放器。
- `src/data/bilibiliCourses.ts`（新增）：三大学科与英语 CET-4 / CET-6 / IELTS 各 4 条口碑快搜卡片；`recommendBilibiliForKnowledge` 先命中已存 `LectureNote.bilibiliVideo`（同章节 / 标题或大纲含知识点），再生成 2 条精准检索（基础精讲 + 6 大错因对症后缀）。
- `src/lib/snapshot.ts`：`lectureNotes` 随快照完整保留 `bilibiliVideo`，旧快照缺失该字段时自动省略，完全向后兼容；API Key 剥离逻辑未改动。

### 17.2 模块 B：课堂总结页边看边记

- `src/pages/Mistakes.tsx` 课堂总结 Tab 顶部新增“本学科高频 B 站网课快搜”；
- 新增“导入 B 站学习视频（边看边记）”卡片：官方 16:9 `iframe` 播放器（`referrerPolicy=no-referrer`、`allowFullScreen`、`loading=lazy`）、BV 号与分 P 切换、`在浏览器打开原视频 ↗` 兜底、移除关联视频；
- 时间点笔记工具栏：插入 `[mm:ss]` 标记，或让播放器从该秒定位重播；
- 提炼课堂总结时自动写入 `bilibiliVideo`，未手填标题时回退分享标题；只有视频没有文本时给出温和提示；历史条目显示 `B站 · BV... Pn` 徽章，点击可恢复播放器并继续一键出 3 题；
- 支持 `/mistakes?tab=lecture&bvid=...&p=...&t=...&chapter=...&subject=...&direction=...` 深链直达，`src/App.tsx` 以 `location.search` 为 key 重新初始化页面。

### 17.3 模块 C：全闭环 B 站推荐组件

- 新增 `src/components/BilibiliRecommend.tsx`：紧凑 / 完整两种形态，明确标注“免费直达 B 站学习 · 不消耗 AI 额度”，已存视频走站内回看，其余为官方站内检索外链；
- 挂载点：`KnowledgeMap.tsx` 详情抽屉底部（含“导入 B 站视频边看边记”跳转）、`DailyPlan.tsx` 推进新课 / 复盘薄弱点任务卡的“看 B 站网课 ↗”、`Mistakes.tsx` 错题卡与 `QuizMe.tsx` 答错解析区的“看对应 B 站讲解”。

### 17.4 模块 D：PWA 缓存与桌面端重封包

- `public/sw.js`：`SHELL_CACHE` → `studyflow-shell-v4`，`RUNTIME_CACHE` → `studyflow-runtime-v3`；跨域（含 `bilibili.com` / `player.bilibili.com`）继续 Network-Only 不进缓存。
- `electron/main.cjs` 复核：`setWindowOpenHandler` 已将任意 http(s) 外链交给系统默认浏览器，覆盖 `www.bilibili.com` 与 `search.bilibili.com`，`contextIsolation + sandbox + 关闭 nodeIntegration` 未放宽。
- 仅通过命令行环境变量注入 `VITE_PROXY_BASE_URL`、`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`，未写入源码、未提交 `.env.local`；使用仓库 Electron 运行时并加 `ELECTRON_NO_ASAR=1` 重新构建与打包。
- 产物：`release/StudyFlow-AI-Setup-1.0.0.exe`，128,124,621 字节，SHA256 `12525DD487E8DABFB1DE8B1972B8E40F34E35B1CB3A51984F6A24C0020722DC3`；免安装 `release/win-unpacked/StudyFlow AI.exe`，250,873,856 字节。
- `app.asar` 核验（扫描 6086 个文件）：`导入 B 站学习视频`、`看对应 B 站讲解`、`本学科高频 B 站网课快搜`、`在浏览器打开原视频`、`插入时间点`、`studyflow-shell-v4`、`studyflow-ai-9k4.pages.dev`、`eizudisyqsybylberrih.supabase.co` 全部命中。
- 桌面端冒烟：启动免安装版，通过 DevTools 协议读取渲染文本，确认左侧导航、顶栏“通行码已解锁 · 无限次使用”、学习概况与学科卡片正常渲染，非白屏。

### 17.5 自检结果

- `tsc -b`：0 error。
- `oxlint`：Found 0 warnings and 0 errors（58 文件，116 规则）。
- `vite build`：成功，无 >500 kB chunk 告警（最大 `index` 428.78 kB / gzip 126.68 kB；`vendor-katex` 259.03 kB、`vendor-react` 247.46 kB、`vendor-supabase` 212.94 kB）。
- 临时校验脚本 36 项断言全部通过（跑完即删，未入库）：
  | 断言组 | 结果 |
  | --- | --- |
  | `parseBilibiliInput`：标准链接 + p/t、移动端链接、分享文案提标题、纯 BV、b23.tv 短链引导、非法输入、空输入 | 7/7 通过 |
  | 时间戳：`05:20=320`、`1:02:15=3735`、`125=125`、`5:70` 判非法、非法文本 / 空串、`format(0/320/3735)` | 9/9 通过 |
  | 搜索链接编码与 `order=totalrank` | 1/1 通过 |
  | 三大学科 + 英语三方向快搜卡片各 4 条且全部为站内检索 | 5/5 通过 |
  | 6 大错因对症后缀与检索链接编码 | 6/6 通过 |
  | 三大学科 + 英语三方向基础检索关键词 | 5/5 通过 |
  | 已存 `bilibiliVideo` 优先排序、同章节匹配后仍保留 2 条检索、跨学科不误用自存视频 | 3/3 通过 |

- 网页端实测（Chrome 自动化，清理旧 Service Worker 缓存后）：`/mistakes?tab=lecture` 正常渲染“本学科高频 B 站网课快搜”与“导入 B 站学习视频（边看边记）”；粘贴 `BV1xx411c7mD` 点击加载后出现官方播放器与“在浏览器打开原视频 ↗”兜底按钮。

### 17.6 合规红线核对

- 未爬取 B 站音视频流 / 字幕接口，未绕过登录态与防盗链，未新增视频下载或解析依赖，未让 AI 生成任何 BV 号。
- 全仓文本文件 0 直角引号（含 `PROJECT_NOTES.md`、本文档与 `README.md`），0 硬编码私有 API Key（`sk-` 长串 0 匹配）。
- 未引入 `pdfjs-dist`、未做全局深色模式、未新增计划外功能；`release/` 与 `.env.local` 均未被 Git 跟踪。
- 本轮未新增任何第三方 npm 依赖。

### 17.7 变更文件清单

| 类型 | 文件 |
| --- | --- |
| 新增 | `src/lib/bilibili.ts`、`src/data/bilibiliCourses.ts`、`src/components/BilibiliRecommend.tsx` |
| 数据结构 / 快照 | `src/types/study.ts`、`src/lib/snapshot.ts` |
| 页面 / 组件 | `src/pages/Mistakes.tsx`、`src/pages/DailyPlan.tsx`、`src/pages/QuizMe.tsx`、`src/components/KnowledgeMap.tsx`、`src/App.tsx` |
| PWA | `public/sw.js` |
| 文档 | `docs/collab/TRAE_REPORT.md`、`PROJECT_NOTES.md`、`README.md` |
