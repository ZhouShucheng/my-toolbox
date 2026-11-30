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
  moveBookmarksToFolder,
  moveItem,
  normalizeFolderOrder,
  parseStoredBookmarks,
  removeBookmarks as removeBookmarkItems,
  removeItem,
  reorderBookmarks as reorderBookmarkItems,
  sortFolderChildren,
  type BookmarkFolder,
  type BookmarkItem,
  type BookmarkSortMode
} from '../utils/bookmarks'

export const BOOKMARKS_STORAGE_KEY = 'json-toolbox:bookmarks'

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

export const useBookmarksStore = defineStore('bookmarks', () => {
  const root = ref<BookmarkFolder>(loadRoot())
  const saveError = ref('')

  function persist(): boolean {
    try {
      writeRoot(root.value)
      saveError.value = ''
      return true
    } catch {
      saveError.value = '浏览器存储空间不足，改动只保留在当前页面。'
      return false
    }
  }

  function addFolder(parentId: string, title: string): BookmarkFolder | null {
    const parent = findFolder(root.value, parentId)
    if (!parent || hasSiblingFolder(parent, title)) return null

    const folder = createFolder(title)
    let index = parent.children.length
    while (index > 0 && parent.children[index - 1].type === 'bookmark') index -= 1
    parent.children.splice(index, 0, folder)
    persist()
    return folder
  }

  function addBookmark(parentId: string, title: string, url: string): BookmarkItem | null {
    const parent = findFolder(root.value, parentId)
    if (!parent) return null

    const bookmark = createBookmark(title, url)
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

  function remove(id: string): boolean {
    const removed = removeItem(root.value, id)
    if (removed) persist()
    return removed
  }

  function move(id: string, targetFolderId: string): boolean {
    const moved = moveItem(root.value, id, targetFolderId)
    if (moved) persist()
    return moved
  }

  function moveBookmarks(ids: string[], targetFolderId: string): number {
    const moved = moveBookmarksToFolder(root.value, ids, targetFolderId)
    if (moved > 0) persist()
    return moved
  }

  function removeBookmarks(ids: string[]): number {
    const removed = removeBookmarkItems(root.value, ids)
    if (removed > 0) persist()
    return removed
  }

  function sortFolder(folderId: string, mode: BookmarkSortMode): boolean {
    const folder = findFolder(root.value, folderId)
    if (!folder) return false

    const changed = sortFolderChildren(folder, mode)
    if (changed) persist()
    return changed
  }

  function reorderBookmarks(folderId: string, orderedIds: string[]): boolean {
    const folder = findFolder(root.value, folderId)
    if (!folder) return false

    const changed = reorderBookmarkItems(folder, orderedIds)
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
    addFolder,
    addBookmark,
    renameItem,
    updateBookmark,
    remove,
    move,
    moveBookmarks,
    removeBookmarks,
    sortFolder,
    reorderBookmarks,
    importChildren
  }
})
