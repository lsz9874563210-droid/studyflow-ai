import type { AccountStore, AccountStudyData } from '@/types/study'
import { createEmptyAccountStudyData } from '@/types/study'

/** LocalStorage 命名空间 */
const LS_ACCOUNT_STORE = 'studyflow_accounts_v1'
const LS_APP_PREFS = 'studyflow_prefs_v1'
/** 按账号隔离的学习状态（进度 / 掌握度画像 / 摸底记录） */
const LS_STUDY_DATA = 'studyflow_study_data_v1'

/** 全部账号的学习状态：{ accountId: AccountStudyData } */
export type StudyDataStore = Record<string, AccountStudyData>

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

/* ---------- 按账号隔离的学习状态 ---------- */

export function loadStudyStore(): StudyDataStore {
  const store = loadJSON<StudyDataStore>(LS_STUDY_DATA, {})
  return Object.fromEntries(
    Object.entries(store).map(([accountId, data]) => [
      accountId,
      {
        ...createEmptyAccountStudyData(),
        ...data,
        plansByKey: data.plansByKey ?? {},
        mistakes: data.mistakes ?? [],
        lectureNotes: data.lectureNotes ?? [],
      },
    ]),
  )
}

export function saveStudyStore(store: StudyDataStore): void {
  saveJSON(LS_STUDY_DATA, store)
}

/** 读取单个账号的学习状态，缺失时返回空对象（不写入） */
export function loadAccountStudyData(accountId: string): AccountStudyData {
  const store = loadStudyStore()
  return store[accountId] ?? createEmptyAccountStudyData()
}

/** 写入单个账号的学习状态 */
export function saveAccountStudyData(accountId: string, data: AccountStudyData): void {
  const store = loadStudyStore()
  store[accountId] = data
  saveStudyStore(store)
}
