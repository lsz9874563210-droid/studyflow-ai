import type { AccountStore } from '@/types/study'

/** LocalStorage 命名空间 */
const LS_ACCOUNT_STORE = 'studyflow_accounts_v1'
const LS_APP_PREFS = 'studyflow_prefs_v1'

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function saveJSON<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* 配额或隐私模式下静默失败 */
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* noop */
  }
}

/* ---------- 账号档案 ---------- */

export function loadAccountStore(): AccountStore | null {
  return loadJSON<AccountStore | null>(LS_ACCOUNT_STORE, null)
}

export function saveAccountStore(store: AccountStore): void {
  saveJSON(LS_ACCOUNT_STORE, store)
}

export function clearAccountStore(): void {
  removeKey(LS_ACCOUNT_STORE)
}

/* ---------- 轻量偏好 ---------- */

export interface AppPrefs {
  /** 当前路由路径（用于刷新后保持） */
  lastPath?: string
}

export function loadPrefs(): AppPrefs {
  return loadJSON<AppPrefs>(LS_APP_PREFS, {})
}

export function savePrefs(prefs: AppPrefs): void {
  saveJSON(LS_APP_PREFS, prefs)
}
