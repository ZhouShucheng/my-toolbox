/**
 * 已安装主题包的存储。
 *
 * 优先 IndexedDB（能存字体、预览图的 Blob）；不可用时退回 localStorage，
 * 但只支持不带资源的包——字体进不了 5MB 的字符串存储。
 */

import type { FontRecord } from './fonts'
import type { PackSource, ThemePack, ThemePackEntry } from './types'

const DB_NAME = 'toolbox-themes'
const DB_VERSION = 2
const STORE = 'packs'
const FONT_STORE = 'fonts'
const FALLBACK_KEY = 'toolbox:themes-fallback'

export type StorageKind = 'idb' | 'local' | 'none'

interface PackRecord {
  id: string
  source: PackSource
  pack: ThemePack
  files: Record<string, Blob>
  bytes: number
  updatedAt: number
}

export interface LoadResult {
  entries: ThemePackEntry[]
  storage: StorageKind
  error: string
}

let dbPromise: Promise<IDBDatabase | null> | null = null

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB 操作失败'))
  })
}

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null)
        return
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(FONT_STORE)) {
          db.createObjectStore(FONT_STORE, { keyPath: 'key' })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

function normalizeSource(value: unknown): PackSource {
  // 旧库里是 installed / user，读的时候统一成新名字
  if (value === 'builtin') return 'builtin'
  if (value === 'zip' || value === 'installed') return 'zip'
  return 'editor'
}

function toEntry(record: PackRecord): ThemePackEntry {
  return {
    pack: record.pack,
    source: normalizeSource(record.source),
    files: record.files ?? {},
    bytes: record.bytes ?? 0,
    updatedAt: record.updatedAt ?? 0
  }
}

function readFallback(): PackRecord[] {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item) => item && typeof item === 'object' && item.pack)
      .map((item) => ({
        id: String(item.id),
        source: normalizeSource(item.source),
        pack: item.pack as ThemePack,
        files: {},
        bytes: typeof item.bytes === 'number' ? item.bytes : 0,
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : 0
      }))
  } catch {
    return []
  }
}

function writeFallback(records: PackRecord[]): boolean {
  try {
    localStorage.setItem(
      FALLBACK_KEY,
      JSON.stringify(
        records.map((record) => ({
          id: record.id,
          source: record.source,
          pack: record.pack,
          bytes: record.bytes,
          updatedAt: record.updatedAt
        }))
      )
    )
    return true
  } catch {
    return false
  }
}

export async function loadPackEntries(): Promise<LoadResult> {
  const db = await openDb()
  if (!db) {
    const records = readFallback()
    return {
      entries: records.map(toEntry),
      storage: records.length ? 'local' : typeof localStorage === 'undefined' ? 'none' : 'local',
      error: ''
    }
  }
  try {
    const tx = db.transaction(STORE, 'readonly')
    const records = await request(tx.objectStore(STORE).getAll() as IDBRequest<PackRecord[]>)
    return { entries: records.map(toEntry), storage: 'idb', error: '' }
  } catch {
    const records = readFallback()
    return { entries: records.map(toEntry), storage: 'local', error: '主题包存储读取失败' }
  }
}

export async function savePackEntry(
  entry: ThemePackEntry
): Promise<{ ok: boolean; error: string }> {
  const record: PackRecord = {
    id: entry.pack.id,
    source: entry.source,
    pack: entry.pack,
    files: entry.files ?? {},
    bytes: entry.bytes,
    updatedAt: entry.updatedAt
  }
  const db = await openDb()
  if (!db) {
    if (Object.keys(record.files).length) {
      return { ok: false, error: '当前环境不支持存储字体文件，只能安装纯颜色主题' }
    }
    const records = readFallback().filter((item) => item.id !== record.id)
    records.push(record)
    return writeFallback(records)
      ? { ok: true, error: '' }
      : { ok: false, error: '本机存储已满，无法保存主题包' }
  }
  try {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(record)
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('写入失败'))
      tx.onabort = () => reject(tx.error ?? new Error('写入中止'))
    })
    return { ok: true, error: '' }
  } catch {
    return { ok: false, error: '主题包写入失败，请检查本机存储空间' }
  }
}

export async function loadFonts(): Promise<FontRecord[]> {
  const db = await openDb()
  if (!db) return []
  try {
    const tx = db.transaction(FONT_STORE, 'readonly')
    const records = await request(tx.objectStore(FONT_STORE).getAll() as IDBRequest<FontRecord[]>)
    return records
  } catch {
    return []
  }
}

export async function saveFont(record: FontRecord): Promise<{ ok: boolean; error: string }> {
  const db = await openDb()
  if (!db) return { ok: false, error: '当前环境不支持存储字体文件' }
  try {
    const tx = db.transaction(FONT_STORE, 'readwrite')
    tx.objectStore(FONT_STORE).put(record)
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('写入失败'))
      tx.onabort = () => reject(tx.error ?? new Error('写入中止'))
    })
    return { ok: true, error: '' }
  } catch {
    return { ok: false, error: '字体写入失败，请检查本机存储空间' }
  }
}

export async function removeFont(key: string): Promise<void> {
  const db = await openDb()
  if (!db) return
  try {
    const tx = db.transaction(FONT_STORE, 'readwrite')
    tx.objectStore(FONT_STORE).delete(key)
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    })
  } catch {
    /* 删不掉时下次加载会自然过滤 */
  }
}

export async function removePackEntry(id: string): Promise<void> {
  const db = await openDb()
  if (!db) {
    writeFallback(readFallback().filter((item) => item.id !== id))
    return
  }
  try {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(id)
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    })
  } catch {
    /* 删不掉时下次加载会自然过滤掉 */
  }
}
