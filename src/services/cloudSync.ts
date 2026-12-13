/**
 * Supabase 云端认证与学习快照读写（所有云端调用统一收口于此）。
 * - 未配置 Supabase 时全部方法平和失败 / 返回空，不抛未捕获错误；
 * - 错误信息统一翻译为清晰中文，便于排查；
 * - 上传前由调用方传入已脱敏快照，本层不接触任何 API Key。
 */
import { getSupabaseClient } from '@/lib/supabase'
import { validateSnapshot } from '@/lib/snapshot'
import type { StudyArchiveSnapshot } from '@/lib/snapshot'

const TABLE = 'user_study_snapshots'

export interface CloudUser {
  id: string
  email: string
}

function mapUser(user: { id: string; email?: string | null } | null | undefined): CloudUser | null {
  if (!user) return null
  return { id: user.id, email: user.email ?? '' }
}

/** 将常见 Supabase 英文错误翻译为清晰中文排查提示 */
export function translateCloudError(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '未知错误'

  if (/invalid login credentials/i.test(message)) return '账号或密码错误，请检查后重试。'
  if (/email not confirmed/i.test(message)) {
    return '邮箱尚未确认，请先到邮箱点击确认链接（或让管理员在 Supabase 关闭 Confirm email）。'
  }
  if (/user already registered/i.test(message)) return '该邮箱已注册，请直接登录。'
  if (/password should be at least/i.test(message)) return '密码至少 6 位，请重新设置。'
  if (/unable to validate email|invalid format|invalid email/i.test(message)) {
    return '邮箱格式不正确，请填写有效邮箱地址。'
  }
  if (/email rate limit/i.test(message)) return '确认邮件发送过于频繁，请稍后再试。'
  if (/relation .*user_study_snapshots.* does not exist|does not exist.*user_study_snapshots/i.test(message)) {
    return '云端数据表尚未创建，请在 Supabase SQL Editor 执行 docs/supabase_schema.sql。'
  }
  if (/row-level security|permission denied/i.test(message)) {
    return '云端权限校验未通过，请确认已执行 RLS 策略且当前登录状态有效。'
  }
  if (/failed to fetch|networkerror|fetch failed|network request failed/i.test(message)) {
    return '网络无法连接 Supabase，请检查网络与 Project URL 是否正确。'
  }
  if (/jwt expired|invalid jwt|refresh token/i.test(message)) {
    return '云端登录状态已过期，请重新登录。'
  }
  return `云端同步失败：${message}`
}

function requireClient() {
  const client = getSupabaseClient()
  if (!client) {
    throw new Error('未配置云端同步服务，当前为仅本地模式。')
  }
  return client
}

/** 读取当前云端登录会话（刷新页面后恢复登录态） */
export async function getCloudSession(): Promise<CloudUser | null> {
  const client = getSupabaseClient()
  if (!client) return null
  try {
    const { data, error } = await client.auth.getSession()
    if (error) return null
    return mapUser(data.session?.user)
  } catch {
    return null
  }
}

/** 订阅云端认证状态变化（登录 / 退出 / 会话恢复），返回取消订阅函数 */
export function subscribeCloudAuth(callback: (user: CloudUser | null) => void): () => void {
  const client = getSupabaseClient()
  if (!client) return () => {}
  const { data } = client.auth.onAuthStateChange((_event, session) => {
    callback(mapUser(session?.user))
  })
  return () => data.subscription.unsubscribe()
}

/** 邮箱注册；若服务端开启邮件确认，needsEmailConfirm 为 true 且暂无会话 */
export async function signUpCloud(
  email: string,
  password: string,
): Promise<{ user: CloudUser | null; needsEmailConfirm: boolean }> {
  const client = requireClient()
  const { data, error } = await client.auth.signUp({ email: email.trim(), password })
  if (error) throw new Error(translateCloudError(error))
  return {
    user: mapUser(data.user),
    needsEmailConfirm: !data.session,
  }
}

/** 邮箱密码登录 */
export async function signInCloud(email: string, password: string): Promise<CloudUser> {
  const client = requireClient()
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  })
  if (error) throw new Error(translateCloudError(error))
  const user = mapUser(data.user)
  if (!user) throw new Error('登录失败：未获取到云端账号信息。')
  return user
}

/** 退出云端登录（仅清理云端会话，不删除任何本地数据） */
export async function signOutCloud(): Promise<void> {
  const client = getSupabaseClient()
  if (!client) return
  try {
    await client.auth.signOut()
  } catch {
    /* 退出失败不影响本地继续使用 */
  }
}

/** 拉取云端快照；无数据返回 null */
export async function pullCloudSnapshot(
  userId: string,
): Promise<{ payload: StudyArchiveSnapshot; updatedAt: string } | null> {
  const client = requireClient()
  const { data, error } = await client
    .from(TABLE)
    .select('payload, updated_at')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(translateCloudError(error))
  if (!data?.payload) return null
  const payload = validateSnapshot(data.payload)
  return { payload, updatedAt: payload.updatedAt }
}

/** 上传（首次写入或覆盖）脱敏快照，返回本次快照的 updatedAt */
export async function pushCloudSnapshot(
  userId: string,
  snapshot: StudyArchiveSnapshot,
): Promise<string> {
  const client = requireClient()
  const { error } = await client.from(TABLE).upsert(
    {
      user_id: userId,
      payload: snapshot,
      updated_at: snapshot.updatedAt,
    },
    { onConflict: 'user_id' },
  )
  if (error) throw new Error(translateCloudError(error))
  return snapshot.updatedAt
}

/** 同步时间的中文相对描述（顶栏与设置页共用） */
export function formatSyncLabel(iso: string | null): string {
  if (!iso) return '尚未同步'
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return '尚未同步'
  const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000))
  if (seconds < 60) return '刚刚'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} 天前`
  return new Date(time).toLocaleDateString('zh-CN')
}
