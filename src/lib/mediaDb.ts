/**
 * IndexedDB 图片存储（错题原图等大体积 DataURL）。
 * - 大图不入 LocalStorage，避免撑爆 5MB 配额；
 * - 极少数隐私模式不支持 IndexedDB 时，平滑降级为内存 Map，不白屏。
 */
import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'

const DB_NAME = 'studyflow_media_v1'
const STORE_NAME = 'images'

interface MediaImageRecord {
  id: string
  accountId: string
  dataUrl: string
  createdAt: string
}

interface MediaDB extends DBSchema {
  images: {
    key: string
    value: MediaImageRecord
    indexes: { 'by-account': string }
  }
}

let dbPromise: Promise<IDBPDatabase<MediaDB> | null> | null = null

/** 不支持 IndexedDB 时的内存兜底（刷新后失效，但不影响当前会话演示） */
const memoryImages = new Map<string, MediaImageRecord>()

function supportsIndexedDB(): boolean {
  try {
    return typeof indexedDB !== 'undefined'
  } catch {
    return false
  }
}

async function getDb(): Promise<IDBPDatabase<MediaDB> | null> {
  if (!supportsIndexedDB()) return null
  if (!dbPromise) {
    dbPromise = openDB<MediaDB>(DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' })
          store.createIndex('by-account', 'accountId')
        }
      },
    }).catch(() => null)
  }
  return dbPromise
}

/** 保存图片（同一 id 覆盖写） */
export async function saveMediaImage(id: string, accountId: string, dataUrl: string): Promise<void> {
  const record: MediaImageRecord = {
    id,
    accountId,
    dataUrl,
    createdAt: new Date().toISOString(),
  }
  const db = await getDb()
  if (!db) {
    memoryImages.set(id, record)
    return
  }
  try {
    await db.put(STORE_NAME, record)
  } catch {
    memoryImages.set(id, record)
  }
}

/** 按 id 读取图片 DataURL，不存在返回 null */
export async function getMediaImage(id: string): Promise<string | null> {
  const db = await getDb()
  if (db) {
    try {
      const record = await db.get(STORE_NAME, id)
      if (record?.dataUrl) return record.dataUrl
    } catch {
      /* 读取失败时回落到内存兜底 */
    }
  }
  return memoryImages.get(id)?.dataUrl ?? null
}

/** 删除单张图片 */
export async function deleteMediaImage(id: string): Promise<void> {
  const db = await getDb()
  if (db) {
    try {
      await db.delete(STORE_NAME, id)
    } catch {
      /* noop */
    }
  }
  memoryImages.delete(id)
}

/** 删除某账号的全部图片（删除本地账号时调用） */
export async function deleteAccountMedia(accountId: string): Promise<void> {
  const db = await getDb()
  if (db) {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const index = tx.store.index('by-account')
      let cursor = await index.openCursor(accountId)
      while (cursor) {
        await cursor.delete()
        cursor = await cursor.continue()
      }
      await tx.done
    } catch {
      /* noop */
    }
  }
  for (const [id, record] of memoryImages) {
    if (record.accountId === accountId) memoryImages.delete(id)
  }
}
