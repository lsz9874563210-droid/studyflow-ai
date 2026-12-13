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


