# V1.2.3 任务单：通行码真校验体验修复 + 网页端与 PC 桌面端 100% 对齐封包

> **目标**：修复通行码保存“假绿勾”与 3 处额度细节，刷新 PWA 缓存版本，并重新构建包含最新 V1.2.2 + V1.2.3 全部能力（含内置官方云同步与线上代理）的 PC 桌面安装包，让网页端与 PC 端体验完全一致。
> **省积分建议（3500 积分预算）**：本次代码改动小（仅涉及 3 个文件 ~80 行），再加一次桌面端打包；建议**新开干净 TRAE 会话 + 常规主力档或轻量强编码档**一次做完。
> **合规红线**：严禁将任何私密 API Key 写入源码或提交 `.env.local` / `release/`；全仓（含 `PROJECT_NOTES.md` 与 `TRAE_REPORT.md`）严格 0 直角引号；不新增计划外功能。

---

## 模块 1：修复 3 处通行码与额度细节

### 1.1 `src/lib/publicQuota.ts` 精确加固
1. **修复响应头缺失时 `Number(null) === 0` 暗雷（`applyQuotaFromResponse` L217~222）**：
   - 新增辅助函数 `parseHeaderInt(header: string | null): number | null`，仅在 `header !== null && header.trim() !== '' && Number.isFinite(Number(header))` 时解析整数；缺失响应头时沿用 `previous.limit` / `previous.remaining`，绝不误改成 `0`。
2. **消除保存通行码时的旧状态残留与并发竞态**：
   - `setDemoPasscode(value)`：写入/删除 `localStorage` 后，同步 `setState({ status: 'unknown', passcodeUnlocked: false })`，清空旧解锁态；
   - `refreshPublicQuota(force = false)`：
     - `fetch` 增加 `cache: 'no-store'` 防止中间缓存旧探测结果；
     - 增加版本号或 `force` 机制：当 `force === true` 时忽略旧的 `inflight`（或等待并重新请求），确保用户输入新通行码点保存后拿到的一定是**新通行码**的服务端真实结果。
3. **解锁态直放（`resolvePublicChannel` L243~270）**：
   - 当 `state.channels[provider] === true && state.passcodeUnlocked === true` 时，直接返回 `{ available: true, remaining: quota.limit, limit: quota.limit }`，即使普通访客此前已把 8 次额度用光，输入正确通行码后也能立刻无限畅用，不再被本地 `quota.remaining <= 0` 拦截。

### 1.2 `src/pages/Settings.tsx` 通行码真校验反馈 + 小眼睛 + 两张小卡对齐
1. **真实校验反馈（`savePasscode` L242~251）**：
   - 改为 `async function savePasscode()`，执行 `setDemoPasscode(passcode)` 后立刻 `const latest = await refreshPublicQuota(true)`；
   - 根据真实返回区分 4 种清晰反馈（含 `passcodeNoticeTone: 'success' | 'error' | 'info'`，不再一律弹绿勾）：
     - 输入为空 → `info`：“已清空通行码，将按普通访客额度计数。”
     - 输入非空且 `latest.passcodeUnlocked === true` → `success`：“通行码校验通过！已解锁无限次使用（不消耗公共额度）。”
     - 输入非空且 `latest.status === 'available' && !latest.passcodeUnlocked` → `error`：“通行码校验未通过（与服务端设置不一致），当前仍按普通访客额度计数，请核对大小写与空格后重试。”
     - 输入非空且 `latest.status !== 'available'` → `info`：“通行码已保存在本机，当前未能连接公共服务，联网后将自动校验。”
   - 保存校验进行中，按钮显示加载态并防重复点击。
2. **密码输入框防盲打**：
   - 在通行码输入框右侧新增明文/密文切换小眼睛按钮（`Eye` / `EyeOff`），方便用户核对输入字符是否多打空格或写错大小写。
3. **设置页内“文本推理 / 视觉识图”小卡同步无限次（L238 与 L475~483）**：
   - `modeText(mode, remaining)` 在 `mode === 'public' && quota.passcodeUnlocked` 时返回 **`通行码已解锁 · 无限次使用（不消耗公共额度）`**，不再显示“今日余 X 次”。

---

## 模块 2：刷新网页端 PWA 缓存并 100% 对齐重打 PC 桌面安装包

### 2.1 升级 PWA 缓存版本（`public/sw.js`）
- 将 `SHELL_CACHE` 由 `'studyflow-shell-v2'` 升级为 `'studyflow-shell-v3'`，`RUNTIME_CACHE` 由 `'studyflow-runtime-v1'` 升级为 `'studyflow-runtime-v2'`，确保网页端与手机 PWA 自动清理旧缓存，立即加载最新 V1.2.2 + V1.2.3 界面。

### 2.2 PC 桌面端（Electron）全量构建与重打 Windows 安装包
- 为使 PC 桌面版与线上网页版拥有 **100% 一致的全部功能**（包含 V1.2.2 全学科排课自愈 + 路演通行码无限次提示 + V1.2.3 通行码真校验 + 官方云同步邮箱密码秒登），请在本次桌面端构建时，通过命令行环境变量（或本地未跟踪的 `.env.local`，**严禁提交到 Git 或硬编码到源码**）同时注入以下 3 个公开连接配置：
  - `VITE_PROXY_BASE_URL=https://studyflow-ai-9k4.pages.dev`
  - `VITE_SUPABASE_URL=https://eizudisyqsybylberrih.supabase.co`
  - `VITE_SUPABASE_ANON_KEY=sb_publishable_kSVcBLiZbxBlwGpjXRC65A_bjBiIQwf`
  > 说明：上述三项均为前端公开连接地址 / Publishable Key（非私有密钥，线上网页端同样公开打包在前端中），注入后 PC 桌面端开箱即可直接用邮箱+密码云端同步，且直接连通线上公共真 AI 与路演通行码校验接口。
- 复用仓库内 Electron Node 运行时（注意设置 `ELECTRON_NO_ASAR=1` 避免打包干扰）重新执行前端构建与 `electron-builder` 打包：
  - 产出最新 Windows NSIS 安装包 `release/StudyFlow-AI-Setup-1.0.0.exe` 与免安装目录 `release/win-unpacked/StudyFlow AI.exe`；
  - 若桌面存在 `StudyFlow AI.lnk` 快捷方式则同步指向最新 `release/win-unpacked/StudyFlow AI.exe`；
  - 核查打包后的 `app.asar` 同时包含以下特征字符串（证明双端 100% 对齐，无旧缓存残留）：
    - `通行码已解锁 · 无限次使用`
    - `通行码校验未通过`
    - `studyflow-ai-9k4.pages.dev`
    - `eizudisyqsybylberrih.supabase.co`
  - 启动 `release/win-unpacked/StudyFlow AI.exe` 做一次快速冒烟确认渲染层非白屏（无崩溃与 404）。

---

## 自检与交接标准

1. `tsc -b` 0 error、`oxlint` 0 error & 0 warning、`vite build` 无 >500 kB 告警；
2. 核验 `publicQuota.ts`：缺失响应头（`null`）不把 `remaining` 改写为 0；`passcodeUnlocked: true` 且 `remaining: 0` 时 `resolvePublicChannel` 仍返回 `available: true`；
3. 全仓（含 `PROJECT_NOTES.md`、`docs/collab/TRAE_REPORT.md`）严格 **0 直角引号**、**0 硬编码私有 API Key**、`.env.local` 与 `release/` 未被 Git 跟踪（`git status` 干净）；
4. 如实更新 `docs/collab/TRAE_REPORT.md`（记录新安装包路径、体积、SHA256 与 `app.asar` 核验结果）和 `PROJECT_NOTES.md`，提交清晰 commit（如 `fix(v1.2.3): real passcode verification feedback, sw cache bump and sync desktop build`）并 `git push origin main`。
