-- StudyFlow AI · Supabase 云端同步建表与 RLS 安全策略
-- 使用方式：Supabase 控制台 → SQL Editor → 粘贴执行本文件全部语句。
-- 安全说明：单表 JSONB 快照，每个用户只能读写自己的一行；快照内绝不包含任何 API Key。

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
