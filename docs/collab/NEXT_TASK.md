# V1.2.3 强化热修单：全链路根治通行码仍扣次问题 + 网页端与 PC 桌面端 100% 对齐封包

> **目标**：从服务端到前端全链路根治“网页端输入路演通行码后上方次数仍变动 / 未解锁”的 6 处隐患，刷新 PWA 缓存版本，并补全官方云同步与线上代理变量重打 PC 桌面安装包，实现 Web 网页端与 PC 桌面端 100% 同步一致。
> **省积分建议（3500 积分预算）**：本次代码改动集中在 5 个核心文件（约 140 行），加一次桌面端打包；建议**新开干净 TRAE 会话 + 常规主力档或轻量强编码档**一次性完成。
> **合规红线**：严禁将私密 API Key 或 `DEMO_PASSCODE` 明文写入源码；严禁提交 `.env.local` 与 `release/`；全仓（含 `PROJECT_NOTES.md` 与 `TRAE_REPORT.md`）严格 0 直角引号；不新增计划外功能。

---

## 模块 1：服务端代理通行码校验加固（`functions/api/ai-proxy.ts` 与 `api/ai-proxy.ts` 同步）

1. **防误触大小写与空白（`isPasscodeValid`）**：
   - 将当前严格区分大小写的 `passcode.trim() === expected` 改为**忽略大小写并去除首尾空白**：
     `passcode.trim().toLowerCase() === expected.toLowerCase()`；
   - 这样即使 Cloudflare Pages 配置的是如首字母大写的 8 位通行码，学生在手机/电脑端小写输入也能稳定通过。
2. **返回非敏感自诊断字段（`GET ?action=status`）**：
   - 在返回 JSON 中新增两个**绝对不含明文**的布尔/长度诊断字段：
     - `passcodeConfigured: Boolean(expected)`（告知前端服务端是否已配置 `DEMO_PASSCODE`）
     - `passcodeExpectedLength: expected.length`（仅告知位数如 8，方便前端在校验失败时精准提示“你输入了 X 位，服务端配置为 Y 位”，严禁返回任何字符内容）
3. **确保 `bypass === true` 时绝不扣次且返回 `X-AI-Bypass: true`**：
   - 复核 `onRequestPost`（Cloudflare）与 `handler`（Vercel）：只要 `bypass === true`，严禁调用 `bump`，且响应头始终返回 `X-AI-Bypass: true` 与 `X-AI-Remaining: String(config.visitorLimit)`。

---

## 模块 2：前端额度与通行码状态机 4 处根因修复（`src/lib/publicQuota.ts` + `src/services/aiClient.ts`）

1. **根治 `inflight` 并发竞态吞掉新通行码（`refreshPublicQuota`）**：
   - 现状漏洞：若页面刚加载时带空通行码的 `refreshPublicQuota()` 仍在 `inflight`，此时用户在设置页点击保存通行码，L142 `if (inflight) return inflight` 会直接返回旧请求，导致新通行码根本没发给服务端！
   - 修复：新增递增请求序号 `requestSeq` 与 `refreshPublicQuota(force = false)`：
     - `force === true` 时忽略现有 `inflight`，强制携带最新 `getDemoPasscode()` 发起新请求（`fetch` 增加 `cache: 'no-store'`）；
     - 响应回来时仅当本次 `seq === requestSeq` 才写入 `state`，丢弃过期的旧响应，彻底杜绝旧空通行码覆盖新解锁态；
     - 在 `PublicQuotaState` 中同步记录 `passcodeConfigured: boolean` 与 `passcodeExpectedLength: number`。
2. **修复 `setDemoPasscode` 旧状态残留与跨标签页同步**：
   - `setDemoPasscode(value)`：写入/删除 `localStorage` 后，立刻 `setState({ status: 'unknown', passcodeUnlocked: false })`；
   - 增加浏览器 `window.addEventListener('storage', ...)` 监听 `LS_PASSCODE` 变更，多标签页打开网页端时自动 `refreshPublicQuota(true)` 同步解锁状态。
3. **修复 `applyQuotaFromResponse` 的 `Number(null) === 0` 暗雷与解锁保护（L212~230）**：
   - 新增 `parseHeaderInt(header: string | null): number | null`，仅在 `header !== null && header.trim() !== '' && Number.isFinite(Number(header))` 时解析，缺失头时沿用旧值，绝不因 `Number(null) === 0` 误把剩余次数刷成 `0`；
   - 当 `bypass === true` 时，直接把 `remaining` 保持为 `limit` 并置 `passcodeUnlocked: true`；当响应明确带回 `x-ai-bypass: false` 时，将 `passcodeUnlocked` 同步为 `false`（不再被旧 `|| state.passcodeUnlocked` 卡死）。
4. **3 处余量归零拦截点全部对解锁态直放**：
   - `src/lib/publicQuota.ts` 中 `resolvePublicChannel`（L259）：`if (state.channels[provider] && state.passcodeUnlocked) return { available: true, remaining: quota.limit, limit: quota.limit }`；
   - `src/lib/publicQuota.ts` 中 `useAiRunSource`（L317~318）：
     - `const textPublic = !textPersonal && quota.channels.deepseek && (quota.passcodeUnlocked || quota.quota.deepseek.remaining > 0)`
     - `const visionPublic = !visionPersonal && quota.channels.qwen && (quota.passcodeUnlocked || quota.quota.qwen.remaining > 0)`
   - `src/services/aiClient.ts`（L238）：`const exhausted = snapshot.channels[provider] && !snapshot.passcodeUnlocked && snapshot.quota[provider].remaining <= 0`。

---

## 模块 3：设置页通行码真校验反馈 + 小眼睛 + 全卡片对齐（`src/pages/Settings.tsx`）

1. **真实异步校验与精准诊断提示（`savePasscode` L242~251）**：
   - 改为 `async function savePasscode()`，调用 `setDemoPasscode(passcode)` 后立刻 `const latest = await refreshPublicQuota(true)`；
   - 保存期间按钮展示加载状态防重复点击；校验完毕后按真实结果分色提示（`passcodeNoticeTone: 'success' | 'error' | 'info'`，彻底消除“假绿勾”）：
     - 清空留空 → `info`：“已清空通行码，将按普通访客额度计数。”
     - `latest.passcodeUnlocked === true` → `success`：“通行码校验通过！已解锁无限次使用（不消耗公共额度）。”
     - `latest.status === 'available' && !latest.passcodeConfigured` → `error`：“服务端尚未配置路演通行码（DEMO_PASSCODE），当前仍按普通访客额度计数。”
     - `latest.status === 'available' && !latest.passcodeUnlocked` → `error`：“通行码校验未通过，当前仍按普通访客额度计数（你输入了 X 位，服务端配置为 Y 位，请点击小眼睛核对字符后重试）。”
     - 离线 / 不可达 → `info`：“通行码已保存在本机，当前未能连接公共服务，联网后将自动校验。”
2. **通行码输入框加明文/密文小眼睛切换（`Eye / EyeOff`）**：方便核对输入字符，同时支持按回车直接保存校验。
3. **补齐设置页内遗漏的两处展示**：
   - `modeText`（L238，对应“文本推理 / 视觉识图”两张小卡）：当 `mode === 'public' && quota.passcodeUnlocked` 时返回 **`通行码已解锁 · 无限次使用（不消耗公共额度）`**；
   - L508 按钮旁灰字说明：当 `quota.passcodeUnlocked` 为真时显示 **`通行码已解锁：文本与识图均无限次使用，不消耗公共额度`**，不再只写“今日普通访客额度：8 次 / 3 次”。

---

## 模块 4：刷新 PWA 缓存并 100% 同步重打 PC 桌面安装包

1. **升级 `public/sw.js` 缓存版本号**：
   - `SHELL_CACHE` 升为 `'studyflow-shell-v3'`，`RUNTIME_CACHE` 升为 `'studyflow-runtime-v2'`，确保网页端与手机 PWA 打开自动淘汰旧缓存。
2. **重打完整对齐的 Windows PC 桌面安装包**：
   - 仅通过命令行环境变量（或本地未跟踪的 `.env.local`，**严禁硬编码到源码或提交 Git**）同时注入 3 个公开前端配置：
     - `VITE_PROXY_BASE_URL=https://studyflow-ai-9k4.pages.dev`
     - `VITE_SUPABASE_URL=https://eizudisyqsybylberrih.supabase.co`
     - `VITE_SUPABASE_ANON_KEY=sb_publishable_kSVcBLiZbxBlwGpjXRC65A_bjBiIQwf`
   - 使用仓库内 Electron Node 运行时（加 `ELECTRON_NO_ASAR=1`）重新执行前端构建与 `electron-builder`，更新 `release/StudyFlow-AI-Setup-1.0.0.exe`、`release/win-unpacked/StudyFlow AI.exe` 与桌面快捷方式；
   - 核验新 `app.asar` 包含以下全部特征：
     - `通行码已解锁 · 无限次使用`
     - `通行码校验未通过`
     - `studyflow-ai-9k4.pages.dev`
     - `eizudisyqsybylberrih.supabase.co`
   - 启动 `release/win-unpacked/StudyFlow AI.exe` 冒烟确认渲染层非白屏。

---

## 自检与交接标准

1. `tsc -b` 0 error、`oxlint` 0 error & 0 warning、`vite build` 无 >500 kB 告警；
2. 临时校验脚本（跑完删除）验证并写入 `TRAE_REPORT.md`：
   - 代理 `isPasscodeValid` 对大小写差异与首尾空白均判定通过，不匹配返回 `passcodeUnlocked: false` 与 `passcodeExpectedLength`；
   - `parseHeaderInt(null)` 返回 `null` 不把 `remaining` 刷成 `0`；
   - `passcodeUnlocked: true` 且 `remaining: 0` 时，`resolvePublicChannel` 与 `useAiRunSource` 均保持 `public` 解锁态；
   - 连续并发调用 `refreshPublicQuota()` 与 `refreshPublicQuota(true)` 时，旧请求不会覆盖新请求结果。
3. 全仓（含 `PROJECT_NOTES.md`、`docs/collab/TRAE_REPORT.md`）严格 **0 直角引号**、**0 硬编码私有 Key**、`.env.local` 与 `release/` 未被 Git 跟踪；
4. 更新 `docs/collab/TRAE_REPORT.md` 与 `PROJECT_NOTES.md`（记录新 `.exe` 路径、体积与 SHA256），提交 commit（如 `fix(v1.2.3): case-insensitive passcode, race fix, real verification ux and sync desktop build`）并 `git push origin main`。
