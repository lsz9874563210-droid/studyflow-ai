/**
 * Supabase 客户端初始化与零配置优雅降级。
 * - 优先级：设置页手动保存的自定义服务器（LocalStorage）> 环境变量 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY。
 *   默认（未手动保存过）使用环境变量注入的内置官方云服务；清空保存即恢复内置官方服务。
 * - 未配置或凭据非法时 getSupabaseClient() 返回 null，绝不抛错，全站平滑降级为仅本地模式。
 * - 客户端按配置缓存单例，配置变更后自动重建，避免重复创建 GoTrue 实例告警。
 */
import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadJSON, saveJSON } from '@/lib/storage'

/** 手动填写的运行时配置存储键 */
const LS_SUPABASE_CFG = 'studyflow_supabase_cfg_v1'

interface StoredSupabaseConfig {
  url: string
  anonKey: string
}

export interface SupabaseRuntimeConfig {
  url: string
  anonKey: string
  /** 配置来源：环境变量 / 设置页手动填写 / 未配置 */
  source: 'env' | 'local' | 'none'
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function isValidAnonKey(key: string): boolean {
  return key.trim().length >= 20
}

/** 读取当前生效的 Supabase 运行时配置（手动自定义优先，其次环境变量） */
export function getSupabaseRuntimeConfig(): SupabaseRuntimeConfig {
  const stored = loadJSON<StoredSupabaseConfig | null>(LS_SUPABASE_CFG, null)
  const localUrl = normalizeUrl(stored?.url ?? '')
  const localKey = (stored?.anonKey ?? '').trim()
  if (isValidUrl(localUrl) && isValidAnonKey(localKey)) {
    return { url: localUrl, anonKey: localKey, source: 'local' }
  }

  const envUrl = normalizeUrl(import.meta.env.VITE_SUPABASE_URL ?? '')
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim()
  if (isValidUrl(envUrl) && isValidAnonKey(envKey)) {
    return { url: envUrl, anonKey: envKey, source: 'env' }
  }

  return { url: localUrl || envUrl, anonKey: '', source: 'none' }
}

/** 是否已配置可用的 Supabase 连接 */
export function isSupabaseConfigured(): boolean {
  return getSupabaseRuntimeConfig().source !== 'none'
}

/** 保存设置页手动填写的 Supabase 连接信息（传空字符串表示清除） */
export function saveSupabaseRuntimeConfig(url: string, anonKey: string): void {
  const next: StoredSupabaseConfig = {
    url: normalizeUrl(url),
    anonKey: anonKey.trim(),
  }
  saveJSON(LS_SUPABASE_CFG, next)
  resetSupabaseClient()
}

/** 客户端单例缓存 */
let cachedClient: SupabaseClient | null = null
let cachedSignature = ''

function resetSupabaseClient(): void {
  cachedClient = null
  cachedSignature = ''
}

/**
 * 获取 Supabase 客户端单例。
 * 未配置或凭据非法时返回 null（调用方据此降级为本地模式）。
 */
export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseRuntimeConfig()
  if (cfg.source === 'none') {
    resetSupabaseClient()
    return null
  }

  const signature = `${cfg.url}::${cfg.anonKey}`
  if (cachedClient && cachedSignature === signature) return cachedClient

  try {
    cachedClient = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // 本项目未使用邮箱魔法链接回跳，关闭 URL 自动解析避免路由干扰
        detectSessionInUrl: false,
      },
    })
    cachedSignature = signature
    return cachedClient
  } catch {
    resetSupabaseClient()
    return null
  }
}
