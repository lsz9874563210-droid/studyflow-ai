# 第 6 阶段规划与规格书 — Supabase 免费云端账号与跨端实时同步（原第 6 阶段顺延至第 7 阶段）

- 新增日期：2026-12-13
- 决策来源：用户确认选用**方案 B（Supabase 免费云端账号跨端同步）+ 离线学习档案导入/导出兜底**
- 阶段编号：**第 6 阶段（模块 6）**，位于第 5 阶段（出题考考我与平板触屏笔手写批改）之后；原 PWA + Electron Windows 打包与参赛说明交付顺延为 **第 7 阶段（模块 7）**
- 合规边界说明：本文件仅作为架构规格与协作计划存入 `docs/collab/`；全部代码实现、依赖安装（`@supabase/supabase-js`）、调试与测试必须由 **TRAE CN** 完成。

---

## 一、本阶段要解决的核心痛点

网页端 / PWA 与电脑桌面端各自依赖浏览器本地存储（LocalStorage / IndexedDB），单设备可持久保存，但**跨设备（电脑排课 ↔ iPad / 手机触屏笔刷题批改）无法自动同步**。

引入 Supabase 免费云端账号后，在路演现场可实现完整产品级闭环演示：
> **电脑大屏端选定高数“不定积分”并生成课表 → 平板端登录同一云端账号 1 秒自动同步课表 → 平板触屏笔手写答题并批改入错题本 → 电脑大屏实时同步错题与薄弱点掌握度变化。**

---

## 二、核心功能规格（供协作顾问生成第 6 阶段 `NEXT_TASK.md` 时直接引用）

### 1. 账号体系：保留游客模式 + 新增云端账号（Supabase Auth）
- **评委零门槛不变**：首次打开依然直接进入免登录**游客体验模式**，不强制注册。
- **云端账号入口**：在顶部账号下拉菜单与设置页新增“云端账号（跨端同步）”面板，支持：
  - 邮箱 + 密码注册与登录（Supabase Auth）；
  - 显示当前登录邮箱、云同步状态徽章（“已同步 · 刚刚” / “同步中...” / “仅本地模式”）；
  - 一键“立即同步”与“退出登录”（退出后平滑切回本地模式，不误删本地数据）。
- **零配置优雅降级（强制要求）**：
  - 通过环境变量 `VITE_SUPABASE_URL` 与 `VITE_SUPABASE_ANON_KEY`（以及可选在设置页填写）初始化 Supabase 客户端；
  - 若未配置 Supabase，界面温和提示“未配置云端同步服务，当前使用本地存储模式”，绝不报错或阻塞其他功能。

### 2. 极简云端表结构与 RLS 安全策略（单表 JSONB 快照）
在项目中附带一份 `docs/supabase_schema.sql`，供用户在 Supabase SQL Editor 一键执行：

```sql
create table if not exists public.user_study_snapshots (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_study_snapshots enable row level security;

create policy "Users can view own snapshot"
  on public.user_study_snapshots for select
  using (auth.uid() = user_id);

create policy "Users can insert own snapshot"
  on public.user_study_snapshots for insert
  with check (auth.uid() = user_id);

create policy "Users can update own snapshot"
  on public.user_study_snapshots for update
  using (auth.uid() = user_id);
```

### 3. API Key 安全隔离红线（绝不可违反）
- **严禁将 DeepSeek 或通义千问 Qwen-VL 的明文 API Key 上传至云端数据库！**
- 构建上传快照 `payload` 前必须执行脱敏函数，**剥离 `deepseek.apiKey` 与 `qwenVision.apiKey`**（仅同步学习档案：年级、已学章节进度、知识点掌握度画像、摸底结果、每日课表与打卡状态、错题文本/解析与缩略图、课堂总结笔记，以及模型 Base URL / Model ID 偏好）。
- 从云端拉取快照合并回本地时，**必须保留当前本机已加密保存的 API Key**，不可被云端空值覆盖！

### 4. 自动 + 手动双同步策略与体积控制
- **登录拉取**：登录成功后自动查询 `user_study_snapshots`；对比 `updated_at` 与本地更新时间，云端较新则恢复到本地状态，本地较新或云端为空则将当前本地学习进度推送初始化到云端。
- **变更防抖推送**：登录后，每当用户完成摸底、更新进度、生成课表、勾选打卡、收录错题或保存课堂总结时，防抖（约 1.5 秒）自动 `upsert` 同步到云端。
- **错题图片体积控制**：若错题/手写图超过一定体积（如 > 200KB），在进入云端快照前用 Canvas 压缩为轻量 JPEG 缩略图（如宽 <= 800px，quality 0.72），或优先同步文本与轻缩略图，确保 JSONB 快照读写毫秒级完成且不爆免费额度。

### 5. 离线学习档案导入/导出兜底（方案 A 一并内置）
- 在“设置与模型配置”页新增“数据备份与迁移”区块：
  - **导出学习档案（`.studyflow.json`）**：一键下载脱敏后的完整学习进度 JSON（自动剥离 API Key）；
  - **导入学习档案**：上传 `.studyflow.json` 校验格式后恢复学习进度，保留本机原有 API Key。

---

## 三、用户只需做的 3 分钟准备工作（正式跑第 6 阶段联调前）

1. 打开 https://supabase.com 用 GitHub 账号免费登录，点击 **New Project** 创建一个免费项目（Region 选离国内较近的 Singapore 或 Tokyo）。
2. 进入左侧 **SQL Editor**，粘贴运行 `docs/supabase_schema.sql` 里的建表与 RLS 语句。
3. 在 **Project Settings → API** 复制 `Project URL` 和 `anon public` key，写入本地 `.env.local`（已被 `.gitignore` 忽略，绝不提交到 GitHub）：
   - `VITE_SUPABASE_URL=...`
   - `VITE_SUPABASE_ANON_KEY=...`
4. 在 **Authentication → Providers → Email** 中，测试期可关闭 “Confirm email” 开关，方便注册后秒登体验。

---

## 四、交接与合规要求（TRAE CN 执行本阶段时同步完成）

- 将新增依赖 `@supabase/supabase-js` 及其 MIT 协议写入 `PROJECT_NOTES.md`；
- 顺手同步更新仓库根目录 `AGENTS.md` 第 5 节，将功能模块清单更新为 7 个阶段（第 6 阶段：Supabase 云端账号与跨端同步；第 7 阶段：PWA + Electron 打包与参赛说明）；
- 确保 `.gitignore` 严格忽略 `.env.local`，源码中不出现任何真实 Supabase URL/Key 或模型 API Key。
