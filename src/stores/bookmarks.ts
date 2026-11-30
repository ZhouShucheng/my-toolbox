import { defineStore } from 'pinia'
import { ref } from 'vue'
import {
  createBookmark,
  createFolder,
  createRootFolder,
  findFolder,
  findItem,
  moveItem,
  parseStoredBookmarks,
  removeItem,
  type BookmarkFolder,
  type BookmarkItem
} from '../utils/bookmarks'

export const BOOKMARKS_STORAGE_KEY = 'json-toolbox:bookmarks'

function loadRoot(): BookmarkFolder {
  try {
    const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY)
    if (raw) return parseStoredBookmarks(raw) ?? createRootFolder()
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
      localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify({ version: 1, root: root.value }))
      saveError.value = ''
      return true
    } catch {
      saveError.value = '浏览器存储空间不足，改动只保留在当前页面。'
      return false
    }
  }

  function addFolder(parentId: string, title: string): BookmarkFolder | null {
    const parent = findFolder(root.value, parentId)
    if (!parent) return null

    const folder = createFolder(title)
    parent.children.push(folder)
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

    item.title = title.trim() || item.title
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

  function appendChildren(children: BookmarkItem[]): boolean {
    root.value.children.push(...children)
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
    appendChildren
  }
})
