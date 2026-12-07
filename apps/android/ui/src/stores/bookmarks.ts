import { defineStore } from 'pinia'
import { ref } from 'vue'
import {
  createBookmark,
  createFolder,
  createRootFolder,
  findFolder,
  findItem,
  findItemParent,
  hasSiblingFolder,
  mergeDuplicateSiblingFolders,
  mergeFolderChildren,
  moveItemsToFolder,
  normalizeFolderOrder,
  parseStoredBookmarks,
  removeItems as removeBookmarkItems,
  reorderFolderItems,
  type BookmarkFolder,
  type BookmarkItem,
  type BookmarkSortMode
} from '@my-toolbox/toolbox-core/bookmarks'
import {
  DEFAULT_TRASH_RETENTION_DAYS,
  TRASH_STORAGE_VERSION,
  clampTrashRetentionDays,
  collectTrashEntries,
  parseStoredTrash,
  pruneExpiredTrash,
  restoreTrashEntry,
  type TrashEntry
} from '@my-toolbox/toolbox-core/trash'

export const BOOKMARKS_STORAGE_KEY = 'json-toolbox:bookmarks'
export const BOOKMARKS_TRASH_STORAGE_KEY = 'json-toolbox:bookmark-trash'

function writeRoot(root: BookmarkFolder): void {
  localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify({ version: 1, root }))
}

function loadRoot(): BookmarkFolder {
  try {
    const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY)
    if (raw) {
      const root = parseStoredBookmarks(raw) ?? createRootFolder()
      const merged = mergeDuplicateSiblingFolders(root)
      const normalized = normalizeFolderOrder(root)
      if (merged || normalized) {
        try {
          writeRoot(root)
        } catch {
          /* 容量不足时只保留内存中的合并结果 */
        }
      }
      return root
    }
  } catch {
    /* 忽略读取失败 */
  }

  return createRootFolder()
}

function loadTrash(): { retentionDays: number; entries: TrashEntry[] } {
  try {
    const raw = localStorage.getItem(BOOKMARKS_TRASH_STORAGE_KEY)
    if (raw) {
      const payload = parseStoredTrash(raw)
      if (payload) return { retentionDays: payload.retentionDays, entries: payload.entries }
    }
  } catch {
    /* 忽略读取失败 */
  }

  return { retentionDays: DEFAULT_TRASH_RETENTION_DAYS, entries: [] }
}

export const useBookmarksStore = defineStore('bookmarks', () => {
  const root = ref<BookmarkFolder>(loadRoot())
  const saveError = ref('')
  /** 每次成功写入 localStorage 后通知外部（书签同步用）。 */
  const persistListeners = new Set<() => void>()

  const initialTrash = loadTrash()
  const prunedTrash = pruneExpiredTrash(initialTrash.entries, Date.now())
  const trashEntries = ref<TrashEntry[]>([...prunedTrash].sort((a, b) => b.deletedAt - a.deletedAt))
  const trashRetentionDays = ref(initialTrash.retentionDays)

  function persist(): boolean {
    try {
      writeRoot(root.value)
      saveError.value = ''
      for (const listener of persistListeners) {
        try {
          listener()
        } catch {
          /* 监听器异常不影响书签写入 */
        }
      }
      return true
    } catch {
      saveError.value = '浏览器存储空间不足，改动只保留在当前页面。'
      return false
    }
  }

  function onPersist(listener: () => void): () => void {
    persistListeners.add(listener)
    return () => persistListeners.delete(listener)
  }

  /**
   * 用同步得到的文档替换整棵书签树。
   * 传入 `{ version, root }` 或只有 root 的对象；不合法时返回 false。
   */
  function replaceRoot(document: unknown): boolean {
    const raw =
      document && typeof document === 'object' && 'root' in (document as Record<string, unknown>)
        ? JSON.stringify(document)
        : JSON.stringify({ version: 1, root: document })
    const next = (() => {
      try {
        return parseStoredBookmarks(raw)
      } catch {
        return null
      }
    })()
    if (!next) return false
    mergeDuplicateSiblingFolders(next)
    normalizeFolderOrder(next)
    root.value = next
    if (!persist()) {
      root.value = loadRoot()
      return false
    }
    return true
  }

  function persistTrash(): boolean {
    try {
      localStorage.setItem(
        BOOKMARKS_TRASH_STORAGE_KEY,
        JSON.stringify({
          version: TRASH_STORAGE_VERSION,
          retentionDays: trashRetentionDays.value,
          entries: trashEntries.value
        })
      )
      return true
    } catch {
      saveError.value = '浏览器存储空间不足，回收站改动只保留在当前页面。'
      return false
    }
  }

  if (prunedTrash.length !== initialTrash.entries.length) persistTrash()

  function addFolder(parentId: string, title: string): BookmarkFolder | null {
    const parent = findFolder(root.value, parentId)
    if (!parent || hasSiblingFolder(parent, title)) return null

    const folder = createFolder(title, { addDate: Date.now() })
    let index = parent.children.length
    while (index > 0 && parent.children[index - 1].type === 'bookmark') index -= 1
    parent.children.splice(index, 0, folder)
    persist()
    return folder
  }

  function addBookmark(parentId: string, title: string, url: string): BookmarkItem | null {
    const parent = findFolder(root.value, parentId)
    if (!parent) return null

    const bookmark = createBookmark(title, url, { addDate: Date.now() })
    parent.children.push(bookmark)
    persist()
    return bookmark
  }

  function renameItem(id: string, title: string): boolean {
    const item = findItem(root.value, id)
    if (!item) return false

    const next = title.trim()
    if (!next) return false

    if (item.type === 'folder') {
      const parent = findItemParent(root.value, id)
      if (!parent || hasSiblingFolder(parent.folder, next, id)) return false
    }

    item.title = next
    persist()
    return true
  }

  function updateBookmark(id: string, title: string, url: string): boolean {
    const item = findItem(root.value, id)
    if (!item || item.type !== 'bookmark') return false

    item.title = title.trim() || url
    item.url = url
    persist()
    return true
  }

  function remove(ids: string[]): number {
    if (ids.length === 0) return 0

    const snapshots = collectTrashEntries(root.value, ids, trashRetentionDays.value, Date.now())
    if (snapshots.length === 0) return 0

    // 先写回收站；写入失败就不删除，避免书签没了、回收站也没存上
    const previousTrash = trashEntries.value
    trashEntries.value = [...snapshots, ...previousTrash]
    if (!persistTrash()) {
      trashEntries.value = previousTrash
      return 0
    }

    const result = removeBookmarkItems(root.value, ids)
    if (result.removed === 0) {
      trashEntries.value = previousTrash
      persistTrash()
      return 0
    }

    if (!persist()) {
      // 书签树写入失败时从磁盘恢复原树，并撤销回收站记录
      root.value = loadRoot()
      trashEntries.value = previousTrash
      persistTrash()
      saveError.value = '浏览器存储空间不足，删除未完成。'
      return 0
    }

    return result.removed
  }

  function restoreTrash(ids: string[]): {
    restored: number
    merged: number
    skipped: number
    relocated: number
  } {
    const wanted = new Set(ids)
    const chosen = trashEntries.value.filter((entry) => wanted.has(entry.id))
    const summary = { restored: 0, merged: 0, skipped: 0, relocated: 0 }
    if (chosen.length === 0) return summary

    for (const entry of chosen) {
      const result = restoreTrashEntry(root.value, entry)
      if (result.restored) summary.restored += 1
      if (result.merged) summary.merged += 1
      if (result.skipped) summary.skipped += 1
      if (result.relocated) summary.relocated += 1
    }

    if (!persist()) {
      // 书签树没有写入磁盘时回到原树，保留回收站条目供下次再试
      root.value = loadRoot()
      return { restored: 0, merged: 0, skipped: 0, relocated: 0 }
    }

    const previousTrash = trashEntries.value
    trashEntries.value = previousTrash.filter((entry) => !wanted.has(entry.id))
    if (!persistTrash()) trashEntries.value = previousTrash
    return summary
  }

  function purgeTrash(ids: string[]): number {
    const wanted = new Set(ids)
    const kept = trashEntries.value.filter((entry) => !wanted.has(entry.id))
    const removed = trashEntries.value.length - kept.length
    if (removed === 0) return 0

    const previousTrash = trashEntries.value
    trashEntries.value = kept
    if (!persistTrash()) {
      trashEntries.value = previousTrash
      return 0
    }
    return removed
  }

  function clearTrash(): number {
    const removed = trashEntries.value.length
    if (removed === 0) return 0

    const previousTrash = trashEntries.value
    trashEntries.value = []
    if (!persistTrash()) {
      trashEntries.value = previousTrash
      return 0
    }
    return removed
  }

  function pruneTrash(now = Date.now()): number {
    const kept = pruneExpiredTrash(trashEntries.value, now)
    const removed = trashEntries.value.length - kept.length
    if (removed === 0) return 0

    trashEntries.value = kept
    persistTrash()
    return removed
  }

  function setTrashRetention(days: number): boolean {
    const next = clampTrashRetentionDays(days)
    if (next === trashRetentionDays.value) return true

    const previous = trashRetentionDays.value
    trashRetentionDays.value = next
    if (!persistTrash()) {
      trashRetentionDays.value = previous
      return false
    }
    return true
  }

  function move(ids: string[], targetFolderId: string): number {
    const result = moveItemsToFolder(root.value, ids, targetFolderId)
    if (result.moved > 0) persist()
    return result.moved
  }

  function reorderItems(
    folderId: string,
    mode: BookmarkSortMode,
    type: BookmarkItem['type'],
    orderedIds: string[]
  ): boolean {
    const folder = findFolder(root.value, folderId)
    if (!folder) return false

    const changed = reorderFolderItems(folder, mode, type, orderedIds)
    if (changed) persist()
    return changed
  }

  function importChildren(children: BookmarkItem[]): boolean {
    mergeFolderChildren(root.value, children)
    normalizeFolderOrder(root.value)
    return persist()
  }

  return {
    root,
    saveError,
    trashEntries,
    trashRetentionDays,
    onPersist,
    replaceRoot,
    addFolder,
    addBookmark,
    renameItem,
    updateBookmark,
    remove,
    restoreTrash,
    purgeTrash,
    clearTrash,
    pruneTrash,
    setTrashRetention,
    move,
    reorderItems,
    importChildren
  }
})
