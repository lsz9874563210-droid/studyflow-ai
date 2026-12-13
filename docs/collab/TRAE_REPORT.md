# TRAE 阶段工作报告

> 项目：StudyFlow AI（极简 AI 学习助手）· 2026 TRAE AI 全国大学生创造力大赛
> 阶段：模块 6（Supabase 免费云端账号与跨端同步 + 离线学习档案导入导出）
> 日期：2026-12-13

---

## 一、阶段目标与范围

依据 `AGENTS.md` 与 `docs/collab/NEXT_TASK.md`（规格真源 `docs/collab/STAGE_6_CLOUD_SYNC.md`），本阶段完成：

1. 1 项前置微修：手写画板默认 `penOnly = false`，兼顾手机手指开箱即画与平板触屏笔自动防误触。
2. 引入 `@supabase/supabase-js`，实现零配置优雅降级的云端客户端与邮箱注册 / 登录 / 退出。
3. 单表 JSONB 脱敏快照同步：登录拉取、1.5 秒防抖自动推送、手动立即同步、退出登录保留本地数据。
4. API Key 安全隔离：上传 / 导出前强制脱敏，恢复时 100% 保留本机已加密 Key。
5. `.studyflow.json` 离线学习档案一键导出 / 导入，作为跨设备迁移兜底。
6. 顶栏同步状态胶囊、账号菜单云端区块、设置页两张新卡片。

严格未进入第 7 阶段（`vite-plugin-pwa`、Electron 主进程 / Windows NSIS 打包、KaTeX chunk 拆包）。

---

## 二、完成情况

### 2.1 前置微修（完成）

| 项目 | 位置 | 处理结果 |
| --- | --- | --- |
| 手机手指开箱即画 | `src/components/HandwritingPad.tsx` | `penOnly` 默认值由 `true` 改为 `false`；首次检测到真实 `pointerType === 'pen'` 仍自动开启并显示“已识别触屏笔 · 防误触已开启”徽章 |

### 2.2 依赖、SQL、环境变量与规范（完成）

- 安装 `@supabase/supabase-js` 2.120.0（MIT），同步登记 `PROJECT_NOTES.md`。
- 新增 `docs/supabase_schema.sql`：`public.user_study_snapshots` 单表 JSONB 快照，主键 `user_id` 级联删除，开启 RLS 并创建 select / insert / update 三条 `auth.uid() = user_id` 策略。
- 新增 `.env.example`（仅空占位 `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`）；确认 `.gitignore` 已忽略 `.env`、`.env.*`、`*.local` 并放行 `.env.example`。
- `AGENTS.md` 第 5 节更新为 7 个阶段（第 6 阶段云端同步，第 7 阶段 PWA + Electron 打包与参赛说明）。

### 2.3 Supabase 客户端与零配置降级（完成）

- 新增 `src/lib/supabase.ts`：
  - 优先级：环境变量 > 设置页手动填写（`studyflow_supabase_cfg_v1`）；
  - `getSupabaseRuntimeConfig()`、`saveSupabaseRuntimeConfig()`、`isSupabaseConfigured()`、`getSupabaseClient()`；
  - URL 非法或 Key 缺失时返回 `null` 不抛错；客户端按 `url::key` 签名缓存单例，配置变更自动重建。

### 2.4 脱敏快照、缩略图压缩与安全合并（完成）

- `src/lib/imageUtils.ts` 新增 `compressDataUrlThumbnail(dataUrl, maxEdge = 800, quality = 0.72)`：超过 180KB 或宽高超过 800px 时等比压缩为轻量 JPEG，失败返回空串。
- 新增 `src/lib/snapshot.ts`：
  - `StudyArchiveSnapshot`：`schemaVersion: 1`、`app: 'studyflow-ai'`、`updatedAt`、`profile`、`aiPreferences`、`studyData`、`thumbnails`；
  - `buildSanitizedSnapshot`：`aiPreferences` 白名单构造 + JSON replacer 递归剥离 `apiKey` / `encryptedApiKey` / `imageDataUrl`；错题按时间倒序读取 IndexedDB 原图并压缩，缩略图总预算 1.8MB；
  - `validateSnapshot`：校验版本、应用标识、7 档年级与 `studyData` 字段，自动补齐空对象 / 空数组，非法文件抛出中文错误；
  - `restoreThumbnailsToMediaDb`：仅在本地缺失 `imageKey` 时写入缩略图，不覆盖高清原图；
  - `mergeAiPreferencesKeepKeys`：恢复 Base URL / 模型 / enabled / 演示模式，强制保留本机两个加密 Key。

### 2.5 云端认证与自动 / 手动双同步（完成）

- 新增 `src/services/cloudSync.ts`：`getCloudSession`、`subscribeCloudAuth`、`signUpCloud`、`signInCloud`、`signOutCloud`、`pullCloudSnapshot`、`pushCloudSnapshot`；常见英文错误统一翻译为中文排查提示；`formatSyncLabel` 提供“刚刚 / N 分钟前 / N 小时前”等相对时间。
- `src/types/study.ts`：`AccountProfile` 增加可选 `cloudUserId` / `cloudEmail` / `studyUpdatedAt`；`AccountStudyData` 增加可选 `updatedAt`。
- `src/store/AppContext.tsx`：
  - `updateCurrentStudy` 实质变更时刷新 `studyData.updatedAt`，无变更保持原引用；
  - 登录 / 刷新恢复 Session：优先复用已绑定云账号的本地账号；未绑定个人账号自动关联；游客则新建独立本地学习账号，绝不污染游客数据；
  - 双向同步比较 `updatedAt`，兼容旧数据无时间戳但已有内容时以本地为准；云端较新则应用快照并保留本机 Key；否则推送脱敏快照；
  - 已登录时学习数据 / 昵称 / 年级实质变化后 1500ms 防抖自动推送；`isApplyingCloudRef` 抑制应用快照后的反向推送，`syncingRef` 避免并发，杜绝死循环；
  - 退出登录仅清理云端会话与状态，保留全部本地数据与 API Key；
  - `exportStudyArchive()` / `importStudyArchive(file)`：导出脱敏快照；导入校验后恢复学习数据与缩略图、合并模型偏好但保留本机 Key，并返回恢复数量汇总。

### 2.6 UI 接入（完成）

- `TopBar`：新增同步状态胶囊（仅本地模式 / 同步中 / 已同步 · 相对时间 / 同步失败点此重试），点击直达 `/settings?section=cloud`。
- `AccountSwitcher`：底部新增“云端账号（跨端同步）”区块，未登录跳转设置页，已登录展示邮箱、状态徽章、立即同步与退出登录。
- `Settings`：
  - 卡片 A“云端账号与跨端同步（Supabase）”：API Key 安全提示条、未配置温和说明与可折叠连接表单、登录 / 注册表单（加载态与中文错误）、已登录邮箱 / 状态 / 上次同步 / 立即同步 / 退出登录；
  - 卡片 B“离线学习档案备份与迁移（.studyflow.json）”：一键导出带日期文件名、一键导入、恢复汇总、游客导入提醒与错误提示。

---

## 三、自检与浏览器实测

### 3.1 构建与静态检查

- `npm run build`：TypeScript 编译与 Vite 生产构建通过，零错误；仅保留 KaTeX 相关 chunk 大于 500 kB 的非阻塞提示。
- `npm run lint`：0 error；2 条 warning 均为既有 `Settings.tsx` 状态同步提示与 `AppContext.tsx` Fast Refresh 提示，本阶段新增代码零 warning。

### 3.2 零配置优雅降级实测（浏览器）

- 未配置 `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` 启动：顶栏显示灰色“仅本地模式”胶囊；设置页出现“未配置云端同步服务，当前使用本地存储模式”与可折叠配置表单；页面无红色报错，浏览器控制台无 error 级别输出。
- 离线档案卡片显示“导出学习档案”“导入学习档案”按钮，原有 1~5 模块页面可正常访问。

### 3.3 脱敏与 API Key 安全隔离实测

- 在 DeepSeek 卡片保存假 Key `sk-local-test-do-not-leak` 后点击导出，页面提示“学习档案已导出，已自动剥离模型 API Key，可安全跨设备迁移”。
- 使用临时自检页直接调用 `buildSanitizedSnapshot`（构造包含 `encryptedApiKey`、旧版 `imageDataUrl` 与 `apiKey` 字段的账号与错题数据）：
  - 快照 JSON 中 `sk-` 命中 `false`、`encryptedApiKey` 命中 `false`、`imageDataUrl` 命中 `false`；
  - `mergeAiPreferencesKeepKeys` 后 DeepSeek 与 Qwen-VL 的本机密文 Key 均为 `true`（原样保留）；
  - `validateSnapshot` 返回 `schemaVersion: 1` 与合法年级；自检页已在验证后删除。
- 导入实测：先在 DeepSeek 填入 `sk-keep-me-local` 并保存，再导入测试档案，页面提示“已恢复 1 个学科进度、0 份课表、1 道错题、0 条课堂总结；本机已保存的模型 API Key 完好保留”；展开眼睛图标后 Key 仍为 `sk-keep-me-local`，未被档案空值覆盖。

### 3.4 前置微修复测（浏览器）

- 进入 `/quiz` 生成题目，主观题手写画板“防手掌误触（仅笔/鼠标）”默认灰色未选中；用鼠标在画布拖拽可直接书写并出现清晰笔迹，说明 `penOnly = false` 生效，同时未破坏触屏笔自动识别逻辑。

### 3.5 安全与红线复查

- `fetch(` 全仓检索仅命中 `src/services/aiClient.ts` 的统一 `safeFetch`。
- 未发现硬编码真实 Supabase URL / anon key 或模型 API Key；`git check-ignore` 确认 `.env.local` 被 `.gitignore:17` 命中。
- 未引入 `pdfjs-dist`、外部知识库或第三方绘图库；直角引号检索为 0。
- 本机未配置真实 Supabase 项目，云端注册 / 登录 / 真实推送未做实际联调；零配置降级与全部本地链路已完整实测。

---

## 四、主要改动文件

- `.env.example`（新增）
- `docs/supabase_schema.sql`（新增）
- `AGENTS.md`
- `src/types/study.ts`
- `src/lib/supabase.ts`（新增）
- `src/lib/snapshot.ts`（新增）
- `src/lib/imageUtils.ts`
- `src/services/cloudSync.ts`（新增）
- `src/store/AppContext.tsx`
- `src/components/HandwritingPad.tsx`
- `src/components/layout/TopBar.tsx`
- `src/components/layout/AccountSwitcher.tsx`
- `src/pages/Settings.tsx`
- `PROJECT_NOTES.md`
- `docs/collab/TRAE_REPORT.md`

---

## 五、给 Reviewer 的复核建议

1. 按 `docs/collab/STAGE_6_CLOUD_SYNC.md` 第三节准备 Supabase 免费项目，执行 `docs/supabase_schema.sql`，将 URL / anon key 写入 `.env.local` 或设置页连接表单，实测注册、登录、刷新保持登录态。
2. 电脑端完成摸底 / 排课 / 收录错题后，在平板或另一浏览器登录同一云端账号，确认拉取后课表、掌握度、错题与课堂总结一致，缩略图可正常显示。
3. 登录后修改学科进度并等待约 1.5 秒，确认顶栏出现“同步中…”后变为“已同步”；点击“立即同步”与“退出登录”，确认不删除本地数据、不误清 API Key。
4. 修改本机 API Key 后观察是否触发无意义云端推送（预期不触发，因为签名只比较学习数据 updatedAt、昵称与年级）。
5. 导出 `.studyflow.json` 后搜索 `sk-`、`encryptedApiKey`，确认 0 命中；换空白账号导入，确认学习数据恢复且本机 Key 保留。
6. 在手机浏览器用纯手指在 `/quiz` 画板直接书写，确认默认出墨；在平板用触屏笔落笔，确认自动点亮防误触徽章、手掌贴屏不产生笔迹。
7. 第 7 阶段再统一处理 PWA manifest / service worker、Electron 主进程与 Windows 安装包、KaTeX chunk 拆包与既有 lint warning。

---

## 六、本次未做（严格遵守阶段边界）

- 未集成 PWA manifest / service worker、Electron 主进程或 Windows 安装包。
- 未做 KaTeX 拆包优化。
- 未配置真实 Supabase 项目进行扣费 / 网络联调，未上传任何真实学习数据到云端。
