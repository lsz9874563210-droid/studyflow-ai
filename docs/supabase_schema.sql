-- StudyFlow AI · Supabase 云端同步建表与 RLS 安全策略
-- 使用方式：Supabase 控制台 → SQL Editor → 粘贴执行本文件全部语句（可重复执行，幂等）。
-- 权限说明：新版 Supabase 若缺少表级 GRANT，会报 42501 permission denied；
-- 下方显式授予 authenticated 读写权限并回收 anon，RLS 行级隔离保持不变。
-- 安全说明：单表 JSONB 快照，每个用户只能读写自己的一行；快照内绝不包含任何 API Key。

create table if not exists public.user_study_snapshots (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 必须开启行级安全：即使表级权限被误授，也只能命中自己的行
alter table public.user_study_snapshots enable row level security;

-- ---------------------------------------------------------------------------
-- 1. 表级权限（V1.2.1 补齐，避免 42501）
--    - 撤销 anon 与 public 的一切权限，未登录游客无法直接读写云表；
--    - 仅向 authenticated 授予 schema usage 与 select / insert / update / delete。
-- ---------------------------------------------------------------------------
revoke all on table public.user_study_snapshots from anon;
revoke all on table public.user_study_snapshots from public;
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.user_study_snapshots to authenticated;

-- ---------------------------------------------------------------------------
-- 2. RLS 策略（可能多次执行，先幂等 drop 再创建）
-- ---------------------------------------------------------------------------
drop policy if exists "Users can view own snapshot" on public.user_study_snapshots;
create policy "Users can view own snapshot"
  on public.user_study_snapshots for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own snapshot" on public.user_study_snapshots;
create policy "Users can insert own snapshot"
  on public.user_study_snapshots for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own snapshot" on public.user_study_snapshots;
create policy "Users can update own snapshot"
  on public.user_study_snapshots for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
