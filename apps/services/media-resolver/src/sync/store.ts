import { database } from '../db.ts'

export type SyncKind = 'bookmarks' | 'credentials'

export interface StoredDocument {
  rev: number
  payload: string
  updatedAt: number
}

export type WriteResult = { ok: true; rev: number; updatedAt: number } | { ok: false; rev: number }

export async function readDocument(userId: string, kind: SyncKind): Promise<StoredDocument | null> {
  const db = await database()
  const result = await db.execute({
    sql: 'SELECT rev, payload, updated_at AS updatedAt FROM user_data WHERE user_id = ? AND kind = ?',
    args: [userId, kind]
  })
  const row = result.rows[0]
  if (!row) return null
  return {
    rev: Number(row.rev),
    payload: String(row.payload),
    updatedAt: Number(row.updatedAt)
  }
}

/** 乐观并发：baseRev 与服务端一致才写入，否则返回当前版本。 */
export async function writeDocument(
  userId: string,
  kind: SyncKind,
  payload: string,
  baseRev: number
): Promise<WriteResult> {
  const db = await database()
  const now = Date.now()

  if (baseRev <= 0) {
    const inserted = await db.execute({
      sql: `INSERT OR IGNORE INTO user_data (user_id, kind, payload, rev, updated_at)
            VALUES (?, ?, ?, 1, ?)`,
      args: [userId, kind, payload, now]
    })
    if (inserted.rowsAffected === 1) return { ok: true, rev: 1, updatedAt: now }
    const current = await readDocument(userId, kind)
    return { ok: false, rev: current?.rev ?? 0 }
  }

  const updated = await db.execute({
    sql: `UPDATE user_data SET payload = ?, rev = rev + 1, updated_at = ?
          WHERE user_id = ? AND kind = ? AND rev = ?`,
    args: [payload, now, userId, kind, baseRev]
  })
  if (updated.rowsAffected === 1) return { ok: true, rev: baseRev + 1, updatedAt: now }
  const current = await readDocument(userId, kind)
  return { ok: false, rev: current?.rev ?? 0 }
}

export async function deleteDocument(userId: string, kind: SyncKind): Promise<void> {
  const db = await database()
  await db.execute({
    sql: 'DELETE FROM user_data WHERE user_id = ? AND kind = ?',
    args: [userId, kind]
  })
}

export const SYNC_LIMITS = {
  bookmarks: 1024 * 1024,
  credentials: 64 * 1024
} as const
