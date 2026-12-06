import type { JobKind, Platform } from './media'

export interface HistoryFile {
  name: string
  size: number
}

export interface HistoryEntry {
  id: string
  input: string
  platform: Platform
  kind: JobKind
  title: string
  author: string
  durationMs?: number
  cover?: string
  files: HistoryFile[]
  savedAt: number
}

export const HISTORY_STORAGE_KEY = 'toolbox:media-history'
export const HISTORY_SETTINGS_KEY = 'toolbox:media-history-settings'
export const HISTORY_LIMIT = 50
export const DEFAULT_HISTORY_DAYS = 30
export const HISTORY_DAY_OPTIONS = [
  { days: 7, label: '最近 7 天' },
  { days: 30, label: '最近 30 天' },
  { days: 90, label: '最近 90 天' },
  { days: 0, label: '永久保留' }
] as const

const DAY_MS = 24 * 60 * 60 * 1000

function isPlatform(value: unknown): value is Platform {
  return value === 'douyin' || value === 'kuaishou' || value === 'bilibili'
}

function isKind(value: unknown): value is JobKind {
  return value === 'video' || value === 'images' || value === 'live'
}

function isHistoryEntry(value: unknown): value is HistoryEntry {
  if (!value || typeof value !== 'object') return false
  const entry = value as Record<string, unknown>
  return (
    typeof entry.id === 'string' &&
    typeof entry.input === 'string' &&
    isPlatform(entry.platform) &&
    isKind(entry.kind) &&
    typeof entry.title === 'string' &&
    typeof entry.savedAt === 'number' &&
    Array.isArray(entry.files)
  )
}

export function isHistoryDays(value: number): boolean {
  return HISTORY_DAY_OPTIONS.some((option) => option.days === value)
}

export function pruneHistory(
  entries: HistoryEntry[],
  days: number,
  now = Date.now()
): HistoryEntry[] {
  const cutoff = days > 0 ? now - days * DAY_MS : 0
  return entries
    .filter((entry) => entry.savedAt >= cutoff && entry.savedAt <= now + 60_000)
    .sort((left, right) => right.savedAt - left.savedAt)
    .slice(0, HISTORY_LIMIT)
}

export function upsertHistory(
  entries: HistoryEntry[],
  entry: HistoryEntry,
  days: number,
  now = Date.now()
): HistoryEntry[] {
  return pruneHistory([entry, ...entries.filter((item) => item.id !== entry.id)], days, now)
}

export function historyEntryId(input: string): string {
  const url = input.match(/https?:\/\/[^\s"'<>]+/i)?.[0]
  const value = (url ?? input).trim().replace(/[),.;!?，。；！？、）】》]+$/, '')
  return value
}

export function readHistory(days: number): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return pruneHistory(parsed.filter(isHistoryEntry), days)
  } catch {
    return []
  }
}

export function writeHistory(entries: HistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(entries))
  } catch {
    /* 隐私模式或容量满时忽略 */
  }
}

export function readHistoryDays(): number {
  try {
    const raw = localStorage.getItem(HISTORY_SETTINGS_KEY)
    if (!raw) return DEFAULT_HISTORY_DAYS
    const parsed = JSON.parse(raw) as { days?: unknown }
    if (typeof parsed.days === 'number' && isHistoryDays(parsed.days)) return parsed.days
  } catch {
    /* 忽略 */
  }
  return DEFAULT_HISTORY_DAYS
}

export function writeHistoryDays(days: number): void {
  try {
    localStorage.setItem(HISTORY_SETTINGS_KEY, JSON.stringify({ days }))
  } catch {
    /* 忽略 */
  }
}

export function formatHistoryTime(timestamp: number): string {
  const date = new Date(timestamp)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day} ${hour}:${minute}`
}

export function historyDaysLabel(days: number): string {
  const option = HISTORY_DAY_OPTIONS.find((item) => item.days === days)
  return option?.label ?? `最近 ${DEFAULT_HISTORY_DAYS} 天`
}
