# 第 6 阶段任务单（NEXT_TASK）— 1 项画板微修 + Supabase 免费云端账号跨端实时同步 + 离线档案导入/导出兜底

- 签发日期：2026-12-13
- 对应模块：模块 6（Supabase 云端账号与跨端同步；原 PWA + Electron Windows 打包与参赛交付顺延为第 7 阶段）
- 规格真源：严格依据 `docs/collab/STAGE_6_CLOUD_SYNC.md` 细化
- 赛事截止日：2026-12-25（剩余 12 天）

> **TRAE CN 省积分操作指引（3500 积分预算必看）**
> - **是否新开 TRAE 会话**：**强烈建议新开一个干净的 TRAE 会话**再发送执行提示词，彻底切断第 5 阶段超长上下文，最省积分。
> - **建议模型档位**：本阶段引入 `@supabase/supabase-js`、构建脱敏快照与双向合并防死循环状态机、实现错题图轻量缩略图同步与离线 `.studyflow.json` 备份迁移，涉及较多边界与安全红线，建议使用 **主力强编程档模型** 一次做齐；完成后如仅微调 UI 文案再切 **轻量/快速档**。
> - **核心安全与范围红线**：
>   - **API Key 绝对不准上云**：上传 Supabase `user_study_snapshots` 或导出 `.studyflow.json` 前必须执行强制脱敏，**剥离 `deepseek.encryptedApiKey` 与 `qwenVision.encryptedApiKey`**；从云端或文件恢复回本地时，**必须 100% 保留本机已有加密 API Key，绝不被空值覆盖**！
>   - **零凭据入库**：`.gitignore` 必须忽略 `.env.local` 与 `.env`，源码中严禁出现真实 Supabase URL / Anon Key 或大模型 Key。
>   - **零配置优雅降级**：未配置 Supabase 时全站零报错、不阻塞，游客模式依然免登录开箱可用。
>   - **范围边界**：严禁越界提前做第 7 阶段（`vite-plugin-pwa`、Electron 主进程/Windows NSIS 打包、KaTeX chunk 拆包）。

---

## 一、前置微修（1 项，约 30 秒）

- **手写画板三端开箱友好（`src/components/HandwritingPad.tsx`）**：
  - 将第 189 行 `penOnly` 默认值由 `true` 改为 `false`（保持现有 `handlePointerDown` 逻辑：首次检测到真实触屏笔 `pointerType === 'pen'` 自动开启 `penOnly = true` 并展示“已识别触屏笔 · 防误触已开启”徽章），兼顾无笔手机手指开箱即画与平板触屏笔落笔自动防误触。

---

## 二、第 6 阶段核心功能需求（模块 6：Supabase 云端同步 + 离线备份导入导出）

### 2.1 依赖、SQL 脚本、环境变量模板与规范同步
1. **安装依赖**：在 `dependencies` 中安装 `@supabase/supabase-js`，并同步登记到 `PROJECT_NOTES.md` 的第三方开源依赖清单（协议：MIT）及外部服务说明。
2. **新增 `docs/supabase_schema.sql`**：写入标准单表 JSONB 快照建表与 RLS 安全策略（与 `docs/collab/STAGE_6_CLOUD_SYNC.md` 完全一致）：
   - 表名：`public.user_study_snapshots`（`user_id uuid primary key references auth.users(id) on delete cascade`、`payload jsonb not null default '{}'::jsonb`、`updated_at timestamptz not null default now()`）；
   - 开启 RLS 并创建 `select` / `insert` / `update` 三条 `auth.uid() = user_id` 策略。
3. **新增 `.env.example`（只含空占位）**：
   - `VITE_SUPABASE_URL=`
   - `VITE_SUPABASE_ANON_KEY=`
   - 核查 `.gitignore` 已忽略 `.env`、`.env.local`、`.env.*.local`，严禁提交真实凭据。
4. **同步更新仓库根目录 `AGENTS.md` 第 5 节**：将功能模块清单更新为 **7 个阶段**（第 6 阶段：Supabase 免费云端账号与跨端同步 + 离线导入导出；第 7 阶段：PWA + Electron Windows 安装包 + 参赛说明文档）。

### 2.2 Supabase 客户端初始化与零配置优雅降级（`src/lib/supabase.ts`）
- 定义本机可选运行时 Supabase 配置存储（存于 LocalStorage，如 `studyflow_supabase_cfg_v1`），优先级：
  1. 环境变量 `import.meta.env.VITE_SUPABASE_URL` 与 `import.meta.env.VITE_SUPABASE_ANON_KEY`；
  2. 用户在“设置与模型配置”页手动填写的 Project URL 与 Anon Key（便于未改 `.env.local` 或未来在桌面安装包中临时配置联调）。
- 实现 `getSupabaseRuntimeConfig()`、`saveSupabaseRuntimeConfig(...)`、`isSupabaseConfigured()`、`getSupabaseClient()`：
  - 若 URL 或 Anon Key 缺失/非法，`getSupabaseClient()` 返回 `null`，绝不抛错；
  - 缓存单例客户端（配置变更时重建实例），避免重复创建多个 GoTrue 实例告警；
  - 所有认证与表读写严格收口在 `src/services/cloudSync.ts`，严禁页面组件散落调用或直接写 `fetch`。

### 2.3 脱敏快照、轻缩略图压缩与安全合并引擎（`src/lib/snapshot.ts` + `src/lib/imageUtils.ts`）
- 在 `src/lib/imageUtils.ts` 新增 `compressDataUrlThumbnail(dataUrl: string, maxEdge = 800, quality = 0.72): Promise<string>`：
  - 对超过 180KB（或宽高超过 800px）的错题/手写原图 DataURL 等比压缩为轻量 JPEG 缩略图，避免单条 JSONB 快照臃肿或触达免费额度上限。
- 新增 `src/lib/snapshot.ts`：
  - 定义 `StudyArchiveSnapshot`（同时用于 Supabase `payload` 与离线 `.studyflow.json` 导入/导出）：
    - `schemaVersion: 1`
    - `app: 'studyflow-ai'`
    - `updatedAt: string`（ISO 时间戳）
    - `profile: { nickname: string; grade: GradeLevel }`
    - `aiPreferences: { deepseek: { provider, baseUrl, model, enabled }; qwenVision: { provider, baseUrl, model, enabled }; qwenVisionDemoMode: boolean }`（**绝对不含 `encryptedApiKey` 或任何明文 API Key！**）
    - `studyData: AccountStudyData`（含 `progressByKey`、`knowledgeByKey`、`diagnostics`、`plansByKey`、`mistakes`、`lectureNotes`）
    - `thumbnails: Record<string, string>`（映射 `imageKey -> 压缩后的轻缩略图 DataURL`，最多控制总缩略图体积如 ≤ 1.8MB，超出时按最近错题优先保留，老错题保留纯文本与解析不中断同步）
  - 实现 `buildSanitizedSnapshot(account, studyData): Promise<StudyArchiveSnapshot>`：
    - 强制白名单字段构造 `aiPreferences`，物理杜绝任何 API Key 混入；
    - 遍历 `studyData.mistakes` 中带 `imageKey` 的记录，异步从 IndexedDB 读取原图并按需压缩写入 `thumbnails`；
    - 同步对 `mistakes` 剥离任何潜在旧版 `imageDataUrl` 字段避免重复膨胀。
  - 实现 `validateSnapshot(raw: unknown): StudyArchiveSnapshot`：
    - 校验导入文件或云端 `payload` 的结构合法性（`schemaVersion`、`profile.grade` 必须属于本/研 7 档枚举、`studyData` 各字段存在并自动补齐缺省空对象/空数组），非法文件给出清晰中文报错。
  - 实现 `restoreThumbnailsToMediaDb(accountId, thumbnails): Promise<void>`：
    - 将云端或离线文件里的 `thumbnails` 异步写入本机 IndexedDB（已存在本地高清原图时不盲目覆盖，仅在本地缺失对应 `imageKey` 时写入，兼顾本地清晰度与跨端可见性！）。
  - 实现 `mergeAiPreferencesKeepKeys(localConfig: AIConfig, prefs: StudyArchiveSnapshot['aiPreferences']): AIConfig`：
    - 恢复 Base URL / Model / enabled / `qwenVisionDemoMode`，**强制原封不动保留 `localConfig.deepseek.encryptedApiKey` 与 `localConfig.qwenVision.encryptedApiKey`**！

### 2.4 云端认证与自动/手动双同步服务（`src/services/cloudSync.ts` + `src/store/AppContext.tsx`）
- **新增 `src/services/cloudSync.ts`**：
  - 认证方法：`getCloudSession()`、`subscribeCloudAuth(cb)`、`signUpCloud(email, password)`、`signInCloud(email, password)`、`signOutCloud()`；
  - 将常见 Supabase 英文错误翻译为清晰中文（如邮箱格式不正确、密码至少 6 位、账号已注册、邮箱尚未确认、账号或密码错误、网络无法连接 Supabase 等）；
  - 快照方法：
    - `pullCloudSnapshot(userId): Promise<{ payload: StudyArchiveSnapshot; updatedAt: string } | null>`（查询 `user_study_snapshots` 的 `maybeSingle()`）；
    - `pushCloudSnapshot(userId, snapshot): Promise<string>`（`upsert({ user_id: userId, payload: snapshot, updated_at: snapshot.updatedAt }, { onConflict: 'user_id' })`）。
- **在 `src/types/study.ts` 与 `src/store/AppContext.tsx` 接入云同步状态机与离线备份**：
  - `AccountProfile` 可选增加 `cloudUserId?: string`、`cloudEmail?: string`、`studyUpdatedAt?: string`（用于精确对比本地与云端 `updatedAt`，防止仅修改本机 API Key 就误判学习数据更新）；
  - `AccountStudyData` 增加可选 `updatedAt?: string`（每次通过 `updateCurrentStudy` 发生学习数据变更时自动刷新为当前 ISO 时间）；
  - 在 `AppContext` 挂载：
    - 状态：`cloudConfigured: boolean`、`cloudUser: { id: string; email: string } | null`、`cloudStatus: 'local' | 'syncing' | 'synced' | 'error'`、`lastSyncedAt: string | null`、`cloudError: string | null`；
    - 方法：
      - `cloudSignIn(email, password)` / `cloudSignUp(email, password)` / `cloudSignOut()`；
      - `syncNow()`（立即执行双向时间戳对比同步）；
      - `refreshSupabaseConfig()`（在设置页保存自定义 Supabase URL/Key 后重新检测连接状态）；
      - `exportStudyArchive(): Promise<StudyArchiveSnapshot>`（导出脱敏快照）；
      - `importStudyArchive(file: File): Promise<{ summary: string }>`（读取、校验、恢复学习数据与缩略图并保留本机 API Key）。
  - **登录同步与防死循环核心规则**：
    1. 登录成功（或刷新页面恢复已有 Session）时：
       - 若当前激活账号是游客账号，自动查找或创建一个绑定该 `cloudUserId` 的本地学习账号并切换过去（**绝不污染游客演示账号**）；若当前已在某个个人账号且未绑定其他云账号，可关联该账号；
       - 立即拉取云端快照：
         - 云端有数据且 `cloud.updatedAt > localStudyUpdatedAt`（或本地学习数据为空）：置 `isApplyingCloudRef.current = true`，应用云端快照（保留本机加密 API Key）、写入缩略图到 IndexedDB，置状态为 `synced`；
         - 否则（云端为空或本地更新）：执行脱敏推送初始化云端，置状态为 `synced`；
    2. **1.5 秒防抖自动推送**：
       - 已登录状态下，每当激活账号的 `studyData.updatedAt` 或 `nickname` / `grade` 发生实质变更，且 `!isApplyingCloudRef.current`，启动 1500ms 防抖定时器自动调用 `pushCloudSnapshot`；
       - 刚刚从云端应用快照时（`isApplyingCloudRef.current` 为 true）严禁反向触发推送，杜绝死循环；
    3. **退出登录**：调用 `signOutCloud()`，清理云登录态，状态回到 `local`（“仅本地模式”），**保留本机全部学习记录与 API Key 不删除**。

### 2.5 UI 接入（`TopBar.tsx`、`AccountSwitcher.tsx`、`Settings.tsx`）
保持 Notion / Apple 浅色高对比极简风格，零冗余装饰：
1. **顶栏同步状态徽章（`TopBar.tsx`）**：
   - 在右侧账号切换器旁增加极简同步状态胶囊（可点击直达 `/settings`）：
     - 未配置或未登录：灰底小云图标“仅本地模式”；
     - 同步中：旋转加载图标“同步中…”；
     - 已同步：绿标“已同步 · 刚刚”（悬停显示具体时间）；
     - 同步异常：红标“同步失败（点此重试）”。
2. **账号下拉菜单（`AccountSwitcher.tsx`）**：
   - 底部新增紧凑“云端账号（跨端同步）”区块：
     - 未登录时：显示“登录 / 注册云端同步”快捷入口（跳转 `/settings` 并定位到云同步卡片）；
     - 已登录时：展示当前登录邮箱、同步状态徽章、一键“立即同步”与“退出登录”按钮。
3. **设置页新增两大核心卡片（`Settings.tsx`）**：
   - **卡片 A：云端账号与跨端同步（Supabase）**：
     - 醒目安全提示条：“仅同步学习进度、掌握度画像、课表、错题与课堂总结；DeepSeek 与 Qwen-VL 的 API Key 仅加密保存在本机，绝不上传云端。”
     - 若未配置 Supabase：温和展示“未配置云端同步服务，当前使用本地存储模式（不影响全部功能使用）”，下方提供可折叠的“配置 Supabase 连接（可选）”表单（填写 Project URL + Anon Key 并保存，或提示配置 `.env.local` 与执行 `docs/supabase_schema.sql`）；
     - 若已配置且未登录：简洁的“登录 / 注册”切换表单（邮箱 + 密码至少 6 位，提交按钮含加载态与中文错误提示；注册若服务端开启了邮件确认则温和提示查收确认邮件）；
     - 若已登录：展示邮箱、状态徽章、上次同步时间、一键“立即同步”、一键“退出登录”。
   - **卡片 B：离线学习档案备份与迁移（`.studyflow.json`）**：
     - **一键导出学习档案**：点击生成并下载 `studyflow-backup-YYYYMMDD.studyflow.json`（自动脱敏剥离全部 API Key，附提示“已自动剥离模型 API Key，可安全跨设备迁移”）；
     - **一键导入学习档案**：点击选择 `.studyflow.json` 校验后恢复当前账号学习数据（若是游客账号导入，温和提示将恢复到当前账号或新建账号，恢复时 100% 保留本机已有 API Key），导入成功给出清晰汇总提示（恢复了几个学科进度、几条课表、几道错题与课堂笔记）。

---

## 三、本阶段自检与交接标准

1. **构建与静态检查**：运行 `npm run build`（`tsc -b && vite build`）和 `npm run lint`，零 error，新增代码零 warning。
2. **核心链路自测（必做）**：
   - **前置微修复查**：`/quiz` 主观题手写画板默认 `penOnly = false`（鼠标/手指直接可画），点击防误触开关可切换，触屏笔事件可自动点亮防误触徽章；
   - **零配置优雅降级实测**：未填 `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` 启动应用 → 顶栏显示“仅本地模式”，设置页温和提示未配置且无控制台报错，免登录游客模式与 1~5 模块全流程畅通无阻；
   - **离线导出/导入与 API Key 安全隔离实测（必测！）**：
     1. 先在个人账号里填入一条测试用假 DeepSeek Key（如 `sk-local-test-do-not-leak`）并保存，再做完高数摸底 + 生成课表 + 收录 1 道带图错题 + 保存 1 条课堂总结；
     2. 在设置页点击“导出学习档案（`.studyflow.json`）”，**打开导出的 JSON 文件搜索 `sk-` 与 `encryptedApiKey`，确认结果必须为 0 处**！
     3. 新建另一个空白本地账号，填入另一条假 Key（如 `sk-keep-me-local`），点击“导入学习档案”导入刚才的 JSON → 确认高数进度、掌握度、课表、错题（含压缩缩略图从 IndexedDB 恢复）与课堂总结全部完整恢复，且**本机原先填的 `sk-keep-me-local` 完好无损未被清空**！
   - **（若本机已配 `.env.local` Supabase 凭据）实测云端注册/登录/同步**：验证邮箱登录、防抖推送、刷新保持登录态、点击“立即同步”与退出登录不删本地数据；若本机未配真实 Supabase 项目，在报告中如实标注。
   - **安全与红线复查**：核查 `git status` 与 `.gitignore` 确保 `.env.local` 未被跟踪，全仓 0 硬编码真实 Key、0 散落业务 `fetch`、0 `pdfjs-dist`、0 直角引号。
3. **报告与提交**：
   - 更新根目录 `AGENTS.md` 第 5 节为 7 阶段；
   - 更新 `PROJECT_NOTES.md`（追加第 6 阶段开发过程、新增 `@supabase/supabase-js` [MIT] 依赖说明、RLS 安全与 API Key 脱敏设计、更新 7 阶段勾选进度）；
   - 更新 `docs/collab/TRAE_REPORT.md`（记录本阶段改动文件、构建与自测结果、脱敏与降级实测结论）；
   - 复查无任何凭据泄露后 `git add`、`git commit`、`git push origin main`。
