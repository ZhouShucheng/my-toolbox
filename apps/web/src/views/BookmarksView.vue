<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  AlertCircle,
  ArrowDownUp,
  ArrowLeft,
  Bookmark,
  BookmarkPlus,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Download,
  Folder,
  FolderInput,
  FolderPlus,
  Globe,
  GripHorizontal,
  MoreVertical,
  Search,
  Settings2,
  Trash2,
  Upload,
  X
} from 'lucide-vue-next'
import AppDialog from '../components/AppDialog.vue'
import BookmarkTrash from '../components/BookmarkTrash.vue'
import { useAuthStore } from '../stores/auth'
import { useBookmarkSyncStore } from '../stores/bookmark-sync'
import { useBookmarksStore } from '../stores/bookmarks'
import { copyText } from '../utils/clipboard'
import {
  analyzeImport,
  collectBookmarkLinks,
  collectFolderIds,
  countFolders,
  findFolder,
  findFolderPath,
  findItem,
  findItemParent,
  hasBookmark,
  hasSiblingFolder,
  isSafeBookmarkUrl,
  mergeImportRoots,
  normalizeUrl,
  orderChildren,
  parseBookmarksHtml,
  removeDuplicateBookmarks,
  searchBookmarks,
  serializeBookmarks,
  type BookmarkFolder,
  type BookmarkItem,
  type BookmarkLink,
  type BookmarkSearchResult,
  type BookmarkSortMode,
  type ImportAnalysis
} from '../utils/bookmarks'

interface NoticeMessage {
  kind: 'success' | 'error'
  text: string
}

interface EditorState {
  open: boolean
  mode: 'create' | 'edit'
  kind: 'folder' | 'bookmark'
  id: string
  title: string
  url: string
  error: string
}

interface BatchMoveState {
  open: boolean
  target: string
  error: string
}

interface RowMenuState {
  open: boolean
  itemId: string
  direction: 'down' | 'up'
  top?: number
  bottom?: number
  right: number
}

interface MoveTreeNode {
  id: string
  title: string
  depth: number
  hasChildren: boolean
  expanded: boolean
  disabled: boolean
}

interface DragState {
  folderId: string
  id: string
  type: BookmarkItem['type']
  order: string[]
}

interface ImportMeta {
  /** 成功读取并参与合并的文件数 */
  fileCount: number
  /** 解析失败、被跳过的文件名 */
  failedFiles: string[]
}

interface PendingImport extends ImportMeta {
  root: BookmarkFolder
  analysis: ImportAnalysis
}

const IMPORT_MAX_FILES = 20
const IMPORT_MAX_FILE_BYTES = 8 * 1024 * 1024
const IMPORT_MAX_TOTAL_BYTES = 24 * 1024 * 1024

const store = useBookmarksStore()
const auth = useAuthStore()
const sync = useBookmarkSyncStore()

const currentFolderId = ref('root')
const notice = ref<NoticeMessage | null>(null)
const importInput = ref<HTMLInputElement | null>(null)
const syncOpen = ref(false)

const editor = ref<EditorState>({
  open: false,
  mode: 'create',
  kind: 'folder',
  id: '',
  title: '',
  url: '',
  error: ''
})

const manageMode = ref(false)
const selectedIds = ref<string[]>([])
const batchMove = ref<BatchMoveState>({ open: false, target: '', error: '' })
const moveExpandedIds = ref<string[]>([])
const batchDeleteOpen = ref(false)
const actionIds = ref<string[]>([])
const rowMenu = ref<RowMenuState>({ open: false, itemId: '', direction: 'down', right: 0 })
const searchOpen = ref(false)
const searchQuery = ref('')
const searchSelectedId = ref('')
const searchStatus = ref<{ kind: NoticeMessage['kind']; text: string } | null>(null)
const locatedId = ref('')
const dragging = ref<DragState | null>(null)
const importDialogOpen = ref(false)
const pendingImport = ref<PendingImport | null>(null)
const trashOpen = ref(false)
const appHeaderHeight = ref(0)
const tailSpace = ref(0)
const folderScrollPositions = new Map<string, number>()

let navigationToken = 0
let rowMenuTrigger: HTMLElement | null = null
let noticeTimer: number | undefined
let searchStatusTimer: number | undefined
let locateTimer: number | undefined
let pressTimer: number | undefined
let pressPointerId = -1
let pressStartX = 0
let pressStartY = 0
let suppressRowClick = false
let suppressClickTimer: number | undefined
let headerObserver: ResizeObserver | undefined

const currentFolder = computed(() => findFolder(store.root, currentFolderId.value) ?? store.root)
const breadcrumb = computed(
  () => findFolderPath(store.root, currentFolderId.value) ?? [{ id: 'root', label: '全部书签' }]
)
const bookmarkTotal = computed(() => collectBookmarkLinks(store.root).length)
const folderTotal = computed(() => countFolders(store.root))
const selectableItems = computed(() => currentFolder.value.children)
const allSelected = computed(
  () =>
    selectableItems.value.length > 0 &&
    selectableItems.value.every((item) => selectedIds.value.includes(item.id))
)
const moveBlockedIds = computed(() => {
  const blocked = new Set<string>()
  const selectedFolders = actionIds.value
    .map((id) => findItem(store.root, id))
    .filter((item): item is BookmarkFolder => item?.type === 'folder')

  const collect = (folder: BookmarkFolder) => {
    blocked.add(folder.id)
    for (const child of folder.children) {
      if (child.type === 'folder') collect(child)
    }
  }

  selectedFolders.forEach(collect)
  return blocked
})
const moveTreeNodes = computed<MoveTreeNode[]>(() => {
  const nodes: MoveTreeNode[] = []

  const walk = (folder: BookmarkFolder, depth: number) => {
    const childFolders = orderChildren(folder, sortMode.value).filter(
      (item): item is BookmarkFolder => item.type === 'folder'
    )
    const expanded = moveExpandedIds.value.includes(folder.id)
    nodes.push({
      id: folder.id,
      title: folder.title || '全部书签',
      depth,
      hasChildren: childFolders.length > 0,
      expanded,
      disabled: moveBlockedIds.value.has(folder.id)
    })

    if (!expanded) return
    for (const child of childFolders) walk(child, depth + 1)
  }

  walk(store.root, 0)
  return nodes
})
const moveTargetPath = computed(() =>
  batchMove.value.target ? findFolderPath(store.root, batchMove.value.target) : null
)
const rowMenuItem = computed(() => {
  if (!rowMenu.value.open) return null
  return findItem(store.root, rowMenu.value.itemId)
})
const actionItem = computed(() => {
  if (actionIds.value.length !== 1) return null
  return findItem(store.root, actionIds.value[0])
})
const searchResults = computed<BookmarkSearchResult[]>(() =>
  searchBookmarks(store.root, searchQuery.value)
)
const searchSelectedResult = computed(
  () => searchResults.value.find((result) => result.item.id === searchSelectedId.value) ?? null
)
const searchJumpLabel = computed(() => {
  const result = searchSelectedResult.value
  if (!result) return ''
  const path = result.item.type === 'folder' ? [...result.path, result.item.title] : result.path
  return path.join(' / ')
})
const displayedChildren = computed(() => {
  const folder = currentFolder.value
  const ordered = orderChildren(folder, sortMode.value)
  const state = dragging.value
  if (!state || state.folderId !== folder.id) return ordered

  const folders = ordered.filter((item): item is BookmarkFolder => item.type === 'folder')
  const bookmarks = ordered.filter((item): item is BookmarkLink => item.type === 'bookmark')
  const group = state.type === 'folder' ? folders : bookmarks
  const byId = new Map(group.map((item) => [item.id, item]))
  const preview: BookmarkItem[] = []

  for (const id of state.order) {
    const item = byId.get(id)
    if (!item) continue
    preview.push(item)
    byId.delete(id)
  }

  for (const item of group) {
    if (byId.has(item.id)) preview.push(item)
  }

  return state.type === 'folder' ? [...preview, ...bookmarks] : [...folders, ...preview]
})

const editorTitle = computed(() => {
  if (editor.value.kind === 'folder') {
    return editor.value.mode === 'create' ? '新建文件夹' : '重命名文件夹'
  }
  return editor.value.mode === 'create' ? '添加书签' : '编辑书签'
})

const duplicatePreview = computed(() => pendingImport.value?.analysis.duplicates.slice(0, 5) ?? [])
const duplicateRemaining = computed(() =>
  pendingImport.value
    ? pendingImport.value.analysis.duplicates.length - duplicatePreview.value.length
    : 0
)
const newBookmarkCount = computed(() => pendingImport.value?.analysis.newBookmarkCount ?? 0)
const batchDeleteHint = computed(() => {
  const hasFolder = actionIds.value.some((id) => findItem(store.root, id)?.type === 'folder')
  return hasFolder
    ? '文件夹会连同里面的内容一起移到回收站，之后可以在回收站恢复。'
    : '删除后会移到回收站，之后可以恢复。'
})

function clearNoticeTimer() {
  if (noticeTimer !== undefined) {
    window.clearTimeout(noticeTimer)
    noticeTimer = undefined
  }
}

function showNotice(kind: NoticeMessage['kind'], text: string) {
  if (searchOpen.value) {
    showSearchStatus(kind, text)
    return
  }

  clearNoticeTimer()
  notice.value = { kind, text }

  if (kind === 'success') {
    noticeTimer = window.setTimeout(() => {
      notice.value = null
      noticeTimer = undefined
    }, 5000)
  }
}

function dismissNotice() {
  clearNoticeTimer()
  notice.value = null
}

function reportSaved(text: string) {
  if (store.saveError) showNotice('error', store.saveError)
  else showNotice('success', text)
}

function displayUrl(url: string): string {
  try {
    return new URL(url).host || url
  } catch {
    return url
  }
}

function currentHeaderHeight(): number {
  const header = document.querySelector<HTMLElement>('.app-header')
  return header?.offsetHeight ?? appHeaderHeight.value
}

function stickyDocumentTop(): number | null {
  const sticky = document.querySelector<HTMLElement>('.bookmark-sticky')
  if (!sticky) return null
  const previousPosition = sticky.style.position
  sticky.style.position = 'static'
  const top = sticky.getBoundingClientRect().top + window.scrollY
  sticky.style.position = previousPosition
  return top
}

function isStickyPinned(): boolean {
  const sticky = document.querySelector<HTMLElement>('.bookmark-sticky')
  if (!sticky) return false
  return sticky.getBoundingClientRect().top <= currentHeaderHeight() + 0.5
}

async function navigateToFolder(id: string, options: { forceTop?: boolean } = {}) {
  if (id === currentFolderId.value && !options.forceTop) return

  const token = ++navigationToken
  const previousId = currentFolderId.value
  const previousPath = findFolderPath(store.root, previousId) ?? []
  const returningToAncestor = previousPath.some((entry) => entry.id === id)
  const savedScroll = folderScrollPositions.get(id)
  const wasPinned = isStickyPinned()
  folderScrollPositions.set(previousId, window.scrollY)

  tailSpace.value = 0
  currentFolderId.value = id
  await nextTick()
  if (token !== navigationToken) return

  const stickyTop = stickyDocumentTop()
  const targetScroll = stickyTop === null ? 0 : Math.max(0, stickyTop - currentHeaderHeight())
  let desiredScroll = 0

  if (!options.forceTop) {
    if (returningToAncestor && savedScroll !== undefined) desiredScroll = savedScroll
    else if (wasPinned) desiredScroll = targetScroll
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    if (maxScroll >= desiredScroll) break
    tailSpace.value += desiredScroll - maxScroll + 1
    await nextTick()
    if (token !== navigationToken) return
  }

  window.scrollTo(0, desiredScroll)
}

function enterFolder(id: string) {
  void navigateToFolder(id)
}

function toggleManageMode() {
  if (manageMode.value) exitManageMode()
  else manageMode.value = true
}

function exitManageMode() {
  manageMode.value = false
  clearSelection()
  cancelDrag()
  closeBatchDelete()
}

function clearSelection() {
  selectedIds.value = []
}

function isSelected(id: string): boolean {
  return selectedIds.value.includes(id)
}

function toggleSelected(id: string) {
  selectedIds.value = isSelected(id)
    ? selectedIds.value.filter((value) => value !== id)
    : [...selectedIds.value, id]
}

function toggleSelectAll() {
  selectedIds.value = allSelected.value ? [] : selectableItems.value.map((item) => item.id)
}

function openMoveFor(ids: string[]) {
  if (ids.length === 0) return
  actionIds.value = [...ids]
  moveExpandedIds.value = collectFolderIds(store.root)
  batchMove.value = { open: true, target: '', error: '' }
}

function isMoveExpanded(id: string): boolean {
  return moveExpandedIds.value.includes(id)
}

function toggleMoveExpanded(id: string) {
  moveExpandedIds.value = isMoveExpanded(id)
    ? moveExpandedIds.value.filter((value) => value !== id)
    : [...moveExpandedIds.value, id]
}

function selectMoveTarget(node: MoveTreeNode) {
  if (node.disabled) return
  batchMove.value = { ...batchMove.value, target: node.id, error: '' }
}

function openBatchMove() {
  openMoveFor(selectedIds.value)
}

function openItemMove(item: BookmarkItem) {
  openMoveFor([item.id])
}

function closeBatchMove() {
  batchMove.value = { open: false, target: '', error: '' }
  moveExpandedIds.value = []
  actionIds.value = []
}

function confirmBatchMove() {
  const ids = actionIds.value
  if (ids.length === 0) {
    closeBatchMove()
    return
  }

  if (!batchMove.value.target) {
    batchMove.value.error = '请选择目标文件夹'
    return
  }

  const moved = store.move(ids, batchMove.value.target)
  if (moved === 0) {
    batchMove.value.error = '移动失败，目标文件夹不可用'
    return
  }

  const target = findFolder(store.root, batchMove.value.target)
  closeBatchMove()
  clearSelection()
  reportSaved(`已移动 ${moved} 项到「${target?.title ?? '全部书签'}」`)
}

function openDeleteFor(ids: string[]) {
  if (ids.length === 0) return
  actionIds.value = [...ids]
  batchDeleteOpen.value = true
}

function openBatchDelete() {
  openDeleteFor(selectedIds.value)
}

function openItemDelete(item: BookmarkItem) {
  openDeleteFor([item.id])
}

function closeBatchDelete() {
  batchDeleteOpen.value = false
  actionIds.value = []
}

function confirmBatchDelete() {
  const ids = actionIds.value
  if (ids.length === 0) {
    closeBatchDelete()
    return
  }

  const removed = store.remove(ids)
  closeBatchDelete()
  if (removed === 0) {
    showNotice('error', '删除失败，选中的内容可能已被删除')
    return
  }

  clearSelection()
  reportSaved(`已删除 ${removed} 项`)
}

const sortLabels: Record<BookmarkSortMode, string> = {
  newest: '按最新排序',
  oldest: '按最旧排序',
  title: '按名称排序'
}

const SORT_MODE_STORAGE_KEY = 'json-toolbox:bookmark-sort-mode'

function readSortMode(): BookmarkSortMode {
  try {
    const stored = localStorage.getItem(SORT_MODE_STORAGE_KEY)
    if (stored && stored in sortLabels) return stored as BookmarkSortMode
  } catch {
    /* 忽略读取失败 */
  }
  return 'newest'
}

const sortMode = ref<BookmarkSortMode>(readSortMode())
const sortMenuOpen = ref(false)
const sortControlRef = ref<HTMLElement | null>(null)
const sortLabel = computed(() => sortLabels[sortMode.value])

function toggleSortMenu() {
  sortMenuOpen.value = !sortMenuOpen.value
}

function closeSortMenu() {
  sortMenuOpen.value = false
}

function applySort(mode: BookmarkSortMode) {
  sortMode.value = mode
  try {
    localStorage.setItem(SORT_MODE_STORAGE_KEY, mode)
  } catch {
    /* 忽略写入失败 */
  }
  closeSortMenu()
}

function handleSortOutside(event: PointerEvent) {
  if (!sortMenuOpen.value) return
  const target = event.target as Node | null
  if (target && sortControlRef.value?.contains(target)) return
  closeSortMenu()
}

function handleSortKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (!sortMenuOpen.value && !rowMenu.value.open) return
  event.stopPropagation()
  closeSortMenu()
  closeRowMenu(true)
}

function openRowMenu(event: MouseEvent, item: BookmarkItem) {
  event.stopPropagation()

  const trigger = event.currentTarget as HTMLElement
  const rect = trigger.getBoundingClientRect()
  const openDown = rect.top + rect.height / 2 <= window.innerHeight / 2

  rowMenuTrigger = trigger
  rowMenu.value = {
    open: true,
    itemId: item.id,
    direction: openDown ? 'down' : 'up',
    top: openDown ? rect.bottom + 6 : undefined,
    bottom: openDown ? undefined : window.innerHeight - rect.top + 6,
    right: Math.max(12, window.innerWidth - rect.right)
  }

  void nextTick(() => {
    const menu = document.querySelector<HTMLElement>('.row-menu')
    if (menu) {
      const rect = menu.getBoundingClientRect()
      const margin = 8
      const top = Math.min(
        Math.max(margin, rect.top),
        Math.max(margin, window.innerHeight - margin - rect.height)
      )
      rowMenu.value = { ...rowMenu.value, top, bottom: undefined }
    }

    document
      .querySelector<HTMLElement>('.row-menu [role="menuitem"]')
      ?.focus({ preventScroll: true })
  })
}

function closeRowMenu(restoreFocus = false) {
  if (!rowMenu.value.open) return
  rowMenu.value = { open: false, itemId: '', direction: 'down', right: 0 }
  if (restoreFocus) rowMenuTrigger?.focus({ preventScroll: true })
  rowMenuTrigger = null
}

function handleRowMenuOutside(event: PointerEvent) {
  if (!rowMenu.value.open) return
  const target = event.target
  if (target instanceof Element && target.closest('.row-menu, .bookmark-more')) return
  closeRowMenu()
}

function handleRowMenuViewportChange() {
  closeRowMenu()
}

async function handleRowMenuSelect() {
  const item = rowMenuItem.value
  if (!item) return
  const folderId = findItemParent(store.root, item.id)?.folder.id ?? currentFolderId.value
  closeRowMenu()
  closeSearch()
  await nextTick()
  await navigateToFolder(folderId)
  manageMode.value = true
  selectedIds.value = [item.id]
}

function handleRowMenuEdit() {
  const item = rowMenuItem.value
  if (!item) return
  closeRowMenu()
  openEdit(item)
}

function handleRowMenuMove() {
  const item = rowMenuItem.value
  if (!item) return
  closeRowMenu()
  openItemMove(item)
}

function handleRowMenuDelete() {
  const item = rowMenuItem.value
  if (!item) return
  closeRowMenu()
  openItemDelete(item)
}

async function handleRowMenuCopy() {
  const item = rowMenuItem.value
  if (!item || item.type !== 'bookmark') return
  closeRowMenu()
  const copied = await copyText(item.url)

  if (searchOpen.value) {
    showSearchStatus(
      copied ? 'success' : 'error',
      copied ? '链接已复制' : '复制失败，请手动复制链接'
    )
    return
  }

  showNotice(copied ? 'success' : 'error', copied ? '链接已复制' : '复制失败，请手动复制链接')
}

function clearSearchStatusTimer() {
  if (searchStatusTimer !== undefined) {
    window.clearTimeout(searchStatusTimer)
    searchStatusTimer = undefined
  }
}

function showSearchStatus(kind: NoticeMessage['kind'], text: string) {
  clearSearchStatusTimer()
  searchStatus.value = { kind, text }
  searchStatusTimer = window.setTimeout(() => {
    searchStatus.value = null
    searchStatusTimer = undefined
  }, 4000)
}

function openSearch() {
  closeRowMenu()
  closeSortMenu()
  searchQuery.value = ''
  searchSelectedId.value = ''
  searchStatus.value = null
  searchOpen.value = true
}

function closeSearch() {
  searchOpen.value = false
  searchStatus.value = null
  clearSearchStatusTimer()
}

function openTrash() {
  closeRowMenu()
  closeSortMenu()
  store.pruneTrash()
  trashOpen.value = true
}

function handleVisibilityChange() {
  if (document.visibilityState === 'visible') store.pruneTrash()
}

function selectSearchResult(result: BookmarkSearchResult) {
  searchSelectedId.value = result.item.id
}

async function jumpToSearchResult() {
  const result = searchSelectedResult.value
  if (!result) return

  const item = result.item
  const folderId = item.type === 'folder' ? item.id : result.parentId
  closeSearch()
  closeRowMenu()
  await navigateToFolder(folderId, { forceTop: true })
  await nextTick()

  if (item.type === 'folder') return

  locatedId.value = item.id
  if (locateTimer !== undefined) window.clearTimeout(locateTimer)
  locateTimer = window.setTimeout(() => {
    locatedId.value = ''
    locateTimer = undefined
  }, 2400)

  document
    .querySelector<HTMLElement>(`.bookmark-row[data-item-id="${CSS.escape(item.id)}"]`)
    ?.scrollIntoView({ block: 'center' })
}

function clearPressTimer() {
  if (pressTimer !== undefined) {
    window.clearTimeout(pressTimer)
    pressTimer = undefined
  }
}

function clearSuppressTimer() {
  if (suppressClickTimer !== undefined) {
    window.clearTimeout(suppressClickTimer)
    suppressClickTimer = undefined
  }
}

function handleBookmarkClick(event: MouseEvent, item: BookmarkItem) {
  if (suppressRowClick) {
    event.preventDefault()
    event.stopPropagation()
    return
  }

  if (!manageMode.value) return
  event.preventDefault()
  event.stopPropagation()
  toggleSelected(item.id)
}

function handleFolderClick(id: string) {
  if (suppressRowClick) return
  if (manageMode.value) {
    toggleSelected(id)
    return
  }
  enterFolder(id)
}

function handleRowClick(event: MouseEvent, item: BookmarkItem) {
  if (!manageMode.value || suppressRowClick) return
  const target = event.target
  if (target instanceof Element && target.closest('a, button, input, label, .bookmark-grip')) return
  toggleSelected(item.id)
}

function preventNativeDrag(event: DragEvent) {
  if (manageMode.value) event.preventDefault()
}

function handleRowContextMenu(event: MouseEvent) {
  if (manageMode.value) event.preventDefault()
}

function handleRowPointerDown(event: PointerEvent, item: BookmarkItem) {
  if (!manageMode.value) return
  if (event.pointerType === 'mouse' && event.button !== 0) return

  const target = event.target as HTMLElement
  const interactive = target.closest('button, input, label, a')
  if (interactive && !interactive.classList.contains('bookmark-main')) return

  clearPressTimer()
  pressPointerId = event.pointerId
  pressStartX = event.clientX
  pressStartY = event.clientY

  const folderId = currentFolderId.value
  pressTimer = window.setTimeout(() => {
    pressTimer = undefined
    beginDrag(folderId, item)
  }, 450)
}

function beginDrag(folderId: string, item: BookmarkItem) {
  if (!manageMode.value) return

  const folder = findFolder(store.root, folderId)
  if (!folder) return

  const order = orderChildren(folder, sortMode.value)
    .filter((child) => child.type === item.type)
    .map((child) => child.id)

  if (!order.includes(item.id)) return
  dragging.value = { folderId, id: item.id, type: item.type, order }
}

function moveDragTo(clientY: number) {
  const state = dragging.value
  if (!state) return

  const rows = Array.from(
    document.querySelectorAll<HTMLElement>(`.bookmark-row[data-drag-type="${state.type}"]`)
  )
  if (rows.length === 0) return

  let index = rows.length
  for (let position = 0; position < rows.length; position += 1) {
    const rect = rows[position].getBoundingClientRect()
    if (clientY < rect.top + rect.height / 2) {
      index = position
      break
    }
  }

  const order = state.order.filter((id) => id !== state.id)
  const clamped = Math.max(0, Math.min(index, order.length))
  order.splice(clamped, 0, state.id)

  if (order.join('\u0000') !== state.order.join('\u0000')) {
    dragging.value = { ...state, order }
  }
}

function handleWindowPointerMove(event: PointerEvent) {
  if (event.pointerId !== pressPointerId) return

  if (pressTimer !== undefined) {
    if (Math.hypot(event.clientX - pressStartX, event.clientY - pressStartY) > 10) {
      clearPressTimer()
    }
    return
  }

  if (!dragging.value) return
  event.preventDefault()
  moveDragTo(event.clientY)
}

function handleWindowTouchMove(event: TouchEvent) {
  if (dragging.value) event.preventDefault()
}

function handleWindowPointerUp(event: PointerEvent) {
  if (event.pointerId !== pressPointerId) return

  clearPressTimer()
  pressPointerId = -1

  const state = dragging.value
  if (!state) return

  dragging.value = null
  const changed = store.reorderItems(state.folderId, sortMode.value, state.type, state.order)

  suppressRowClick = true
  clearSuppressTimer()
  suppressClickTimer = window.setTimeout(() => {
    suppressRowClick = false
    suppressClickTimer = undefined
  }, 400)

  if (changed) reportSaved(state.type === 'folder' ? '文件夹顺序已更新' : '书签顺序已更新')
}

function cancelDrag() {
  clearPressTimer()
  pressPointerId = -1
  dragging.value = null
}

watch(currentFolderId, () => {
  clearSelection()
  cancelDrag()
  closeRowMenu()
  closeBatchMove()
  closeBatchDelete()
})

watch(searchQuery, () => {
  searchSelectedId.value = ''
  searchStatus.value = null
  clearSearchStatusTimer()
})

function openCreate(kind: 'folder' | 'bookmark') {
  editor.value = {
    open: true,
    mode: 'create',
    kind,
    id: '',
    title: '',
    url: '',
    error: ''
  }
}

function openEdit(item: BookmarkItem) {
  editor.value = {
    open: true,
    mode: 'edit',
    kind: item.type,
    id: item.id,
    title: item.title,
    url: item.type === 'bookmark' ? item.url : '',
    error: ''
  }
}

function closeEditor() {
  editor.value = { ...editor.value, open: false, error: '' }
}

function submitEditor() {
  const title = editor.value.title.trim()
  if (!title) {
    editor.value.error = '请填写名称'
    return
  }

  const targetFolder =
    editor.value.mode === 'edit'
      ? (findItemParent(store.root, editor.value.id)?.folder ?? currentFolder.value)
      : currentFolder.value

  if (editor.value.kind === 'folder') {
    const excludeId = editor.value.mode === 'edit' ? editor.value.id : undefined
    if (hasSiblingFolder(targetFolder, title, excludeId)) {
      editor.value.error = '这个位置已经有同名文件夹'
      return
    }

    if (editor.value.mode === 'create') {
      const folder = store.addFolder(currentFolderId.value, title)
      if (!folder) {
        editor.value.error = '添加失败，请返回首页重试'
        return
      }
      closeEditor()
      reportSaved(`已新建文件夹「${folder.title}」`)
    } else {
      if (!store.renameItem(editor.value.id, title)) {
        editor.value.error = '重命名失败，文件夹可能已被删除'
        return
      }
      closeEditor()
      reportSaved('文件夹已重命名')
    }
    return
  }

  const url = normalizeUrl(editor.value.url)
  if (!url) {
    editor.value.error = '请输入有效的书签地址'
    return
  }

  if (
    hasBookmark(
      targetFolder,
      url,
      title,
      editor.value.mode === 'edit' ? editor.value.id : undefined
    )
  ) {
    editor.value.error = '这个文件夹里已经有相同名称和地址的书签'
    return
  }

  if (editor.value.mode === 'create') {
    const bookmark = store.addBookmark(currentFolderId.value, title, url)
    if (!bookmark) {
      editor.value.error = '添加失败，请返回首页重试'
      return
    }
    closeEditor()
    reportSaved(`已添加「${bookmark.title}」`)
  } else {
    if (!store.updateBookmark(editor.value.id, title, url)) {
      editor.value.error = '保存失败，书签可能已被删除'
      return
    }
    closeEditor()
    reportSaved('书签已更新')
  }
}

function pickImport() {
  importInput.value?.click()
}

function failedSuffix(failedFiles: string[]): string {
  return failedFiles.length > 0 ? `，${failedFiles.length} 个文件未能读取` : ''
}

async function onImportChange(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) return

  if (files.length > IMPORT_MAX_FILES) {
    showNotice('error', `一次最多导入 ${IMPORT_MAX_FILES} 个文件，请分批导入`)
    return
  }

  const oversized = files.find((file) => file.size > IMPORT_MAX_FILE_BYTES)
  if (oversized) {
    showNotice('error', `「${oversized.name}」超过 8 MB，请选择更小的书签文件`)
    return
  }

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0)
  if (totalBytes > IMPORT_MAX_TOTAL_BYTES) {
    showNotice('error', '所选文件合计超过 24 MB，请分批导入')
    return
  }

  const roots: BookmarkFolder[] = []
  const failedFiles: string[] = []
  let firstError = ''

  for (const file of files) {
    try {
      const parsed = parseBookmarksHtml(await file.text())
      if (parsed.ok) roots.push(parsed.root)
      else {
        failedFiles.push(file.name)
        firstError = firstError || parsed.error
      }
    } catch {
      failedFiles.push(file.name)
    }
  }

  if (roots.length === 0) {
    const message =
      files.length === 1 && firstError
        ? firstError
        : '所选文件都无法读取，请确认是浏览器导出的书签 HTML'
    showNotice('error', message)
    return
  }

  const combined = mergeImportRoots(roots)
  if (combined.children.length === 0) {
    showNotice('error', '所选文件里没有书签')
    return
  }

  const meta: ImportMeta = { fileCount: roots.length, failedFiles }
  const analysis = analyzeImport(combined, store.root)
  if (analysis.duplicates.length > 0) {
    pendingImport.value = { root: combined, analysis, ...meta }
    importDialogOpen.value = true
    return
  }

  finishImport(combined, analysis, false, meta)
}

function finishImport(
  incoming: BookmarkFolder,
  analysis: ImportAnalysis,
  keepDuplicates: boolean,
  meta: ImportMeta
) {
  const next = keepDuplicates ? incoming : removeDuplicateBookmarks(incoming, analysis.duplicateIds)
  const imported = keepDuplicates ? analysis.totalBookmarkCount : analysis.newBookmarkCount
  const skipped = keepDuplicates ? 0 : analysis.duplicates.length
  const suffix = failedSuffix(meta.failedFiles)

  store.importChildren(next.children)
  void navigateToFolder('root', { forceTop: true })
  exitManageMode()
  pendingImport.value = null
  importDialogOpen.value = false

  if (store.saveError) {
    showNotice('error', store.saveError)
    return
  }

  if (imported > 0) {
    const prefix = meta.fileCount > 1 ? `已从 ${meta.fileCount} 个文件导入` : '已导入'
    showNotice(
      'success',
      `${prefix} ${imported} 个书签${skipped > 0 ? `，跳过 ${skipped} 个重复项` : ''}${suffix}`
    )
  } else if (next.children.length > 0) {
    const prefix =
      meta.fileCount > 1 ? `已从 ${meta.fileCount} 个文件导入书签文件夹` : '已导入书签文件夹'
    showNotice('success', `${prefix}${suffix}`)
  } else {
    const text = skipped > 0 ? `没有新增书签，已跳过 ${skipped} 个重复项` : '书签已导入'
    showNotice('success', `${text}${suffix}`)
  }
}

function applyPendingImport(keepDuplicates: boolean) {
  const pending = pendingImport.value
  if (!pending) return
  finishImport(pending.root, pending.analysis, keepDuplicates, pending)
}

function handleImportPrimary() {
  const pending = pendingImport.value
  if (!pending) return

  if (pending.analysis.newBookmarkCount === 0) {
    const skipped = pending.analysis.duplicates.length
    pendingImport.value = null
    importDialogOpen.value = false
    showNotice(
      'success',
      `没有新增书签，已跳过 ${skipped} 个重复项${failedSuffix(pending.failedFiles)}`
    )
    return
  }

  applyPendingImport(false)
}

function cancelImport() {
  pendingImport.value = null
  importDialogOpen.value = false
}

function handleExport() {
  if (bookmarkTotal.value === 0) {
    showNotice('error', '还没有书签可以导出')
    return
  }

  const html = serializeBookmarks(store.root, sortMode.value)
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `bookmarks-${new Date().toISOString().slice(0, 10)}.html`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)

  showNotice('success', `已导出 ${bookmarkTotal.value} 个书签，文件夹结构和排序保持不变`)
}

function syncTimeLabel(timestamp: number): string {
  const date = new Date(timestamp)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const syncStatusText = computed(() => {
  switch (sync.status) {
    case 'syncing':
      return '正在同步…'
    case 'synced':
      return sync.lastSyncAt ? `已同步 · ${syncTimeLabel(sync.lastSyncAt)}` : '已同步'
    case 'error':
      return '同步失败'
    case 'conflict':
      return '云端有更新，请选择保留哪一份'
    case 'idle':
      return sync.enabled ? '登录后自动同步' : '同步已关闭'
    default:
      return '同步已关闭'
  }
})

function openSyncDialog() {
  syncOpen.value = true
  void sync.init()
}

function closeSyncDialog() {
  syncOpen.value = false
  sync.dismissConflict()
}

async function enableSync() {
  const ok = await sync.enable()
  if (ok) showNotice('success', '已开启书签同步')
}

function disableSync() {
  sync.disable()
  showNotice('success', '已关闭书签同步，云端副本仍保留')
}

function discardSyncConflict() {
  sync.discardConflict()
  showNotice('success', '已关闭书签同步，本机书签保持不变')
}

function resolveSyncConflict(choice: 'remote' | 'local') {
  void sync.resolveConflict(choice).then(() => {
    if (sync.status === 'synced') showNotice('success', '书签已按你的选择对齐')
  })
}

function measureAppHeader() {
  const header = document.querySelector<HTMLElement>('.app-header')
  appHeaderHeight.value = header?.offsetHeight ?? 0
}

onMounted(() => {
  window.addEventListener('pointermove', handleWindowPointerMove, { passive: false })
  window.addEventListener('pointerup', handleWindowPointerUp)
  window.addEventListener('pointercancel', cancelDrag)
  window.addEventListener('touchmove', handleWindowTouchMove, { passive: false, capture: true })
  document.addEventListener('pointerdown', handleSortOutside)
  document.addEventListener('pointerdown', handleRowMenuOutside)
  document.addEventListener('keydown', handleSortKeydown, true)
  window.addEventListener('scroll', handleRowMenuViewportChange, true)
  window.addEventListener('resize', handleRowMenuViewportChange)
  document.addEventListener('visibilitychange', handleVisibilityChange)

  void sync.init()
  measureAppHeader()
  const header = document.querySelector<HTMLElement>('.app-header')
  if (header && typeof ResizeObserver !== 'undefined') {
    headerObserver = new ResizeObserver(measureAppHeader)
    headerObserver.observe(header)
  }
})

onBeforeUnmount(() => {
  clearNoticeTimer()
  clearPressTimer()
  clearSuppressTimer()
  clearSearchStatusTimer()
  if (locateTimer !== undefined) window.clearTimeout(locateTimer)
  headerObserver?.disconnect()
  headerObserver = undefined
  window.removeEventListener('pointermove', handleWindowPointerMove)
  window.removeEventListener('pointerup', handleWindowPointerUp)
  window.removeEventListener('pointercancel', cancelDrag)
  window.removeEventListener('touchmove', handleWindowTouchMove, { capture: true })
  document.removeEventListener('pointerdown', handleSortOutside)
  document.removeEventListener('pointerdown', handleRowMenuOutside)
  document.removeEventListener('keydown', handleSortKeydown, true)
  window.removeEventListener('scroll', handleRowMenuViewportChange, true)
  window.removeEventListener('resize', handleRowMenuViewportChange)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  dragging.value = null
})
</script>

<template>
  <section class="tool bookmarks-view">
    <div class="tool-head">
      <div class="tool-title">
        <RouterLink class="back-link" to="/">
          <ArrowLeft :size="14" aria-hidden="true" />
          全部工具
        </RouterLink>
        <h1>书签管理</h1>
        <p>
          导入 Chrome / Edge / Firefox / Safari 导出的书签
          HTML，可一次选择多个文件，按文件夹整理后合并，再导出通用格式。
        </p>
      </div>

      <div class="tool-actions">
        <button class="btn btn-primary" type="button" @click="pickImport">
          <Upload :size="17" />
          导入书签
        </button>
        <button class="btn" type="button" @click="handleExport">
          <Download :size="17" />
          导出 HTML
        </button>
      </div>
    </div>

    <div
      v-if="notice"
      class="bookmark-notice"
      :class="`is-${notice.kind}`"
      :role="notice.kind === 'error' ? 'alert' : 'status'"
    >
      <component :is="notice.kind === 'error' ? AlertCircle : CheckCircle2" :size="17" />
      <span>{{ notice.text }}</span>
      <button type="button" aria-label="关闭提示" @click="dismissNotice">
        <X :size="15" />
      </button>
    </div>

    <div
      class="bookmark-body"
      :style="{
        '--app-header-height': `${appHeaderHeight}px`,
        '--bookmark-tail-space': `${tailSpace}px`
      }"
    >
      <div class="bookmark-tools">
        <button class="btn btn-ghost btn-sm" type="button" @click="openCreate('folder')">
          <FolderPlus :size="15" />
          新建文件夹
        </button>
        <button class="btn btn-ghost btn-sm" type="button" @click="openCreate('bookmark')">
          <BookmarkPlus :size="15" />
          添加书签
        </button>
        <button class="btn btn-ghost btn-sm" type="button" @click="openSearch">
          <Search :size="15" />
          搜索
        </button>
        <div class="sort-control" ref="sortControlRef">
          <button
            class="btn btn-ghost btn-sm sort-trigger"
            type="button"
            aria-haspopup="menu"
            :aria-expanded="sortMenuOpen"
            @click="toggleSortMenu"
          >
            <ArrowDownUp :size="15" aria-hidden="true" />
            <span class="sort-label">{{ sortLabel }}</span>
          </button>
          <div v-if="sortMenuOpen" class="sort-menu" role="menu" aria-label="排序当前文件夹">
            <button
              type="button"
              role="menuitem"
              :class="{ 'is-active': sortMode === 'newest' }"
              :aria-current="sortMode === 'newest' ? 'true' : undefined"
              @click="applySort('newest')"
            >
              按最新排序
            </button>
            <button
              type="button"
              role="menuitem"
              :class="{ 'is-active': sortMode === 'oldest' }"
              :aria-current="sortMode === 'oldest' ? 'true' : undefined"
              @click="applySort('oldest')"
            >
              按最旧排序
            </button>
            <button
              type="button"
              role="menuitem"
              :class="{ 'is-active': sortMode === 'title' }"
              :aria-current="sortMode === 'title' ? 'true' : undefined"
              @click="applySort('title')"
            >
              按名称排序
            </button>
          </div>
        </div>
        <button
          v-if="auth.ready && auth.authEnabled"
          class="btn btn-ghost btn-sm sync-btn"
          type="button"
          @click="openSyncDialog"
        >
          <Cloud :size="15" />
          同步
          <span
            v-if="sync.enabled && auth.signedIn"
            class="sync-dot"
            :class="`is-${sync.status}`"
            aria-hidden="true"
          ></span>
        </button>
        <button class="btn btn-ghost btn-sm" type="button" @click="openTrash">
          <Trash2 :size="15" />
          回收站
        </button>
        <button
          class="btn btn-ghost btn-sm"
          type="button"
          :aria-pressed="manageMode"
          @click="toggleManageMode"
        >
          <Settings2 :size="15" />
          {{ manageMode ? '退出管理' : '管理' }}
        </button>
      </div>

      <div class="bookmark-sticky">
        <div v-if="manageMode" class="manage-dock">
          <div class="selection-bar">
            <span class="selection-count" aria-live="polite">已选 {{ selectedIds.length }} 项</span>
            <div class="selection-actions">
              <button
                class="btn btn-ghost btn-sm"
                type="button"
                :disabled="selectableItems.length === 0"
                @click="toggleSelectAll"
              >
                {{ allSelected ? '取消全选' : '全选当前文件夹' }}
              </button>
              <button
                class="btn btn-primary btn-sm"
                type="button"
                :disabled="selectedIds.length === 0"
                @click="openBatchMove"
              >
                <FolderInput :size="15" />
                移动到…
              </button>
              <button
                class="btn btn-danger btn-sm"
                type="button"
                :disabled="selectedIds.length === 0"
                @click="openBatchDelete"
              >
                <Trash2 :size="15" />
                删除选中
              </button>
              <button class="btn btn-ghost btn-sm" type="button" @click="exitManageMode">
                完成
              </button>
            </div>
            <p v-if="currentFolder.children.length > 1" class="selection-hint">
              长按文件夹或书签可上下拖动调整顺序
            </p>
          </div>
        </div>

        <nav class="breadcrumb" aria-label="书签位置">
          <template v-for="(entry, index) in breadcrumb" :key="entry.id">
            <ChevronRight v-if="index > 0" :size="13" class="crumb-sep" aria-hidden="true" />
            <button
              v-if="index < breadcrumb.length - 1"
              class="crumb"
              type="button"
              @click="enterFolder(entry.id)"
            >
              {{ entry.label }}
            </button>
            <span v-else class="crumb-current">{{ entry.label }}</span>
          </template>
        </nav>
      </div>

      <div class="bookmark-panel">
        <div v-if="currentFolder.children.length === 0" class="bookmark-empty">
          <Bookmark :size="30" />
          <p>{{ currentFolder.id === 'root' ? '还没有书签' : '这个文件夹还是空的' }}</p>
          <span>导入浏览器导出的书签 HTML，或手动添加。</span>
          <div class="bookmark-empty-actions">
            <button class="btn btn-ghost btn-sm" type="button" @click="openCreate('bookmark')">
              <BookmarkPlus :size="15" />
              添加书签
            </button>
            <button class="btn btn-ghost btn-sm" type="button" @click="openCreate('folder')">
              <FolderPlus :size="15" />
              新建文件夹
            </button>
          </div>
        </div>

        <ul v-else class="bookmark-list">
          <li
            v-for="item in displayedChildren"
            :key="item.id"
            class="bookmark-row"
            :class="{
              'is-selected': manageMode && isSelected(item.id),
              'is-manageable': manageMode,
              'is-located': locatedId === item.id,
              'is-dragging': dragging?.id === item.id
            }"
            :data-drag-type="manageMode ? item.type : undefined"
            :data-item-id="item.id"
            @pointerdown="handleRowPointerDown($event, item)"
            @click="handleRowClick($event, item)"
            @contextmenu="handleRowContextMenu"
          >
            <label v-if="manageMode" class="bookmark-check">
              <input
                type="checkbox"
                :checked="isSelected(item.id)"
                :aria-label="`选择 ${item.title}`"
                @change="toggleSelected(item.id)"
              />
            </label>

            <button
              v-if="item.type === 'folder'"
              class="bookmark-main"
              type="button"
              @click="handleFolderClick(item.id)"
            >
              <span class="bookmark-avatar is-folder" aria-hidden="true">
                <Folder :size="17" />
              </span>
              <span class="bookmark-text">
                <span class="bookmark-name">{{ item.title }}</span>
                <span class="bookmark-meta">{{ item.children.length }} 项</span>
              </span>
              <ChevronRight
                v-if="!manageMode"
                :size="16"
                class="bookmark-chevron"
                aria-hidden="true"
              />
            </button>

            <a
              v-else-if="isSafeBookmarkUrl(item.url)"
              class="bookmark-main"
              :href="item.url"
              target="_blank"
              rel="noopener noreferrer"
              :title="item.url"
              :draggable="manageMode ? 'false' : undefined"
              @click="handleBookmarkClick($event, item)"
              @dragstart="preventNativeDrag"
            >
              <span class="bookmark-avatar" aria-hidden="true">
                <Globe :size="16" />
              </span>
              <span class="bookmark-text">
                <span class="bookmark-name">{{ item.title }}</span>
                <span class="bookmark-meta">{{ displayUrl(item.url) }}</span>
              </span>
            </a>

            <span v-else class="bookmark-main is-static" :title="item.url">
              <span class="bookmark-avatar" aria-hidden="true">
                <Globe :size="16" />
              </span>
              <span class="bookmark-text">
                <span class="bookmark-name">{{ item.title }}</span>
                <span class="bookmark-meta">{{ item.url }}</span>
              </span>
            </span>

            <button
              v-if="!manageMode"
              class="bookmark-more"
              type="button"
              :aria-label="`更多操作：${item.title}`"
              aria-haspopup="menu"
              :aria-expanded="rowMenu.open && rowMenu.itemId === item.id"
              @click.stop="openRowMenu($event, item)"
            >
              <MoreVertical :size="18" />
            </button>

            <div v-if="manageMode" class="bookmark-actions">
              <span class="bookmark-grip" title="长按可拖动排序" aria-hidden="true">
                <GripHorizontal :size="16" />
              </span>
            </div>
          </li>
        </ul>
      </div>

      <p class="bookmark-footnote">
        导入时同名文件夹会自动合并；导出会保留文件夹结构和当前排序，可直接导入 Chrome / Edge /
        Firefox / Safari。共 {{ bookmarkTotal }} 个书签 · {{ folderTotal }} 个文件夹。
      </p>
    </div>

    <div
      v-if="rowMenu.open && rowMenuItem"
      class="row-menu"
      :class="`is-${rowMenu.direction}`"
      role="menu"
      :aria-label="`${rowMenuItem.title} 的操作`"
      :style="{
        right: `${rowMenu.right}px`,
        top: rowMenu.top === undefined ? undefined : `${rowMenu.top}px`,
        bottom: rowMenu.bottom === undefined ? undefined : `${rowMenu.bottom}px`
      }"
    >
      <button type="button" role="menuitem" @click="handleRowMenuSelect">选择</button>
      <button type="button" role="menuitem" @click="handleRowMenuEdit">修改</button>
      <button type="button" role="menuitem" @click="handleRowMenuMove">移动到…</button>
      <button type="button" role="menuitem" class="is-danger" @click="handleRowMenuDelete">
        删除
      </button>
      <button
        v-if="rowMenuItem.type === 'bookmark'"
        type="button"
        role="menuitem"
        @click="handleRowMenuCopy"
      >
        复制链接
      </button>
    </div>

    <input
      ref="importInput"
      class="visually-hidden"
      type="file"
      accept=".html,.htm,text/html"
      multiple
      @change="onImportChange"
    />

    <AppDialog :open="searchOpen" title="搜索" @close="closeSearch">
      <div class="search-picker">
        <label class="search-field">
          <Search :size="16" aria-hidden="true" />
          <input
            v-model="searchQuery"
            type="search"
            placeholder="搜索文件夹、书签名称或链接"
            aria-label="搜索书签"
            autocomplete="off"
          />
        </label>

        <p v-if="searchQuery.trim() === ''" class="search-empty">
          输入关键词，搜索所有文件夹、书签名和链接。
        </p>
        <template v-else>
          <p class="search-summary" aria-live="polite">找到 {{ searchResults.length }} 项</p>
          <ul v-if="searchResults.length > 0" class="search-list" @scroll="closeRowMenu()">
            <li
              v-for="result in searchResults"
              :key="result.item.id"
              class="search-result-row"
              :class="{ 'is-selected': searchSelectedId === result.item.id }"
            >
              <button
                type="button"
                class="search-result-main"
                @click="selectSearchResult(result)"
                @dblclick="jumpToSearchResult"
              >
                <span
                  class="search-result-icon"
                  :class="{ 'is-folder': result.item.type === 'folder' }"
                  aria-hidden="true"
                >
                  <Folder v-if="result.item.type === 'folder'" :size="16" />
                  <Globe v-else :size="16" />
                </span>
                <span class="search-result-text">
                  <span class="search-result-title">{{ result.item.title }}</span>
                  <span v-if="result.item.type === 'bookmark'" class="search-result-url">
                    {{ displayUrl(result.item.url) }}
                  </span>
                  <span class="search-result-path">{{ result.path.join(' / ') }}</span>
                </span>
              </button>
              <button
                class="bookmark-more"
                type="button"
                :aria-label="`更多操作：${result.item.title}`"
                aria-haspopup="menu"
                :aria-expanded="rowMenu.open && rowMenu.itemId === result.item.id"
                @click.stop="openRowMenu($event, result.item)"
              >
                <MoreVertical :size="18" />
              </button>
            </li>
          </ul>
          <p v-else class="search-empty">没有找到匹配的内容。</p>
        </template>

        <p
          v-if="searchStatus"
          class="search-status"
          :class="`is-${searchStatus.kind}`"
          role="status"
        >
          {{ searchStatus.text }}
        </p>
      </div>

      <template #footer>
        <span v-if="searchSelectedResult" class="search-jump-path">
          {{ searchSelectedResult.item.type === 'folder' ? '进入' : '跳转到' }}：{{
            searchJumpLabel
          }}
        </span>
        <button class="btn" type="button" @click="closeSearch">关闭</button>
        <button
          class="btn btn-primary"
          type="button"
          :disabled="!searchSelectedResult"
          @click="jumpToSearchResult"
        >
          跳转
        </button>
      </template>
    </AppDialog>

    <AppDialog :open="editor.open" :title="editorTitle" @close="closeEditor">
      <form id="bookmark-editor-form" class="dialog-form" @submit.prevent="submitEditor">
        <label class="form-field">
          <span>{{ editor.kind === 'folder' ? '文件夹名称' : '书签名称' }}</span>
          <input v-model="editor.title" type="text" maxlength="200" autocomplete="off" />
        </label>

        <label v-if="editor.kind === 'bookmark'" class="form-field">
          <span>地址</span>
          <input
            v-model="editor.url"
            type="text"
            inputmode="url"
            placeholder="https://example.com"
            autocomplete="off"
          />
        </label>

        <p v-if="editor.error" class="form-error">{{ editor.error }}</p>
      </form>

      <template #footer>
        <button class="btn" type="button" @click="closeEditor">取消</button>
        <button class="btn btn-primary" type="submit" form="bookmark-editor-form">
          {{ editor.mode === 'create' ? '添加' : '保存' }}
        </button>
      </template>
    </AppDialog>

    <AppDialog
      :open="batchMove.open"
      :title="actionIds.length > 1 ? '批量移动' : '移动项目'"
      tall
      @close="closeBatchMove"
    >
      <p class="dialog-desc">
        <template v-if="actionItem">把「{{ actionItem.title }}」移动到：</template>
        <template v-else>
          把选中的
          <strong>{{ actionIds.length }}</strong>
          项移动到：
        </template>
      </p>

      <div class="move-picker">
        <div class="move-tree" role="tree" aria-label="目标文件夹">
          <div
            v-for="node in moveTreeNodes"
            :key="node.id"
            class="move-tree-row"
            :class="{ 'is-selected': batchMove.target === node.id, 'is-disabled': node.disabled }"
            :style="{ paddingLeft: `${6 + node.depth * 18}px` }"
            role="treeitem"
            :aria-level="node.depth + 1"
            :aria-selected="batchMove.target === node.id"
            :aria-expanded="node.hasChildren ? node.expanded : undefined"
            :aria-disabled="node.disabled || undefined"
            :tabindex="node.disabled ? -1 : 0"
            @click="selectMoveTarget(node)"
            @keydown.enter.prevent="selectMoveTarget(node)"
            @keydown.space.prevent="selectMoveTarget(node)"
          >
            <button
              v-if="node.hasChildren"
              type="button"
              class="move-tree-toggle"
              :aria-label="`${node.expanded ? '收起' : '展开'} ${node.title}`"
              @click.stop="toggleMoveExpanded(node.id)"
            >
              <ChevronRight :size="16" :class="{ 'is-open': node.expanded }" />
            </button>
            <span v-else class="move-tree-spacer" aria-hidden="true"></span>
            <Folder :size="16" class="move-tree-icon" aria-hidden="true" />
            <span class="move-tree-title">{{ node.title }}</span>
            <span v-if="node.disabled" class="move-tree-badge">不可选</span>
            <CheckCircle2
              v-else-if="batchMove.target === node.id"
              :size="16"
              class="move-tree-check"
              aria-hidden="true"
            />
          </div>
        </div>

        <p class="move-target" aria-live="polite">
          <template v-if="moveTargetPath">
            目标：<strong>{{ moveTargetPath.map((entry) => entry.label).join(' / ') }}</strong>
          </template>
          <template v-else>请选择目标文件夹</template>
        </p>

        <p v-if="batchMove.error" class="form-error">{{ batchMove.error }}</p>
      </div>

      <template #footer>
        <button class="btn" type="button" @click="closeBatchMove">取消</button>
        <button
          class="btn btn-primary"
          type="button"
          :disabled="actionIds.length === 0 || !batchMove.target"
          @click="confirmBatchMove"
        >
          移动
        </button>
      </template>
    </AppDialog>

    <AppDialog
      :open="batchDeleteOpen"
      :title="actionIds.length > 1 ? '批量删除' : '删除项目'"
      @close="closeBatchDelete"
    >
      <p class="dialog-desc">
        <template v-if="actionItem">确定删除「{{ actionItem.title }}」吗？</template>
        <template v-else>
          确定删除选中的
          <strong>{{ actionIds.length }}</strong>
          项吗？
        </template>
      </p>
      <p class="dialog-hint">{{ batchDeleteHint }}</p>

      <template #footer>
        <button class="btn" type="button" @click="closeBatchDelete">取消</button>
        <button class="btn btn-danger" type="button" @click="confirmBatchDelete">删除</button>
      </template>
    </AppDialog>

    <AppDialog :open="importDialogOpen" title="发现重复书签" @close="cancelImport">
      <p class="dialog-desc">
        发现
        <strong>{{ pendingImport?.analysis.duplicates.length ?? 0 }}</strong>
        个重复书签（地址和标题都相同）：
      </p>

      <ul class="duplicate-list">
        <li v-for="duplicate in duplicatePreview" :key="duplicate.id">
          <strong>{{ duplicate.title }}</strong>
          <span>{{ duplicate.url }}</span>
        </li>
      </ul>

      <p v-if="duplicateRemaining > 0" class="dialog-hint">
        还有 {{ duplicateRemaining }} 个重复项未列出。
      </p>
      <p v-if="newBookmarkCount > 0" class="dialog-hint">
        跳过重复项后，还会导入 {{ newBookmarkCount }} 个新书签。
      </p>
      <p v-else class="dialog-hint">没有新的书签需要导入。</p>
      <p v-if="(pendingImport?.fileCount ?? 0) > 1" class="dialog-hint">
        共读取 {{ pendingImport?.fileCount }} 个文件，同名文件夹会互相合并。
      </p>
      <p v-if="(pendingImport?.failedFiles.length ?? 0) > 0" class="dialog-hint is-error">
        {{ pendingImport?.failedFiles.length }} 个文件未能读取：{{
          pendingImport?.failedFiles.join('、')
        }}
      </p>

      <template #footer>
        <button
          v-if="newBookmarkCount > 0"
          class="btn btn-ghost"
          type="button"
          @click="applyPendingImport(true)"
        >
          全部导入
        </button>
        <button class="btn" type="button" @click="cancelImport">取消</button>
        <button class="btn btn-primary" type="button" @click="handleImportPrimary">
          {{ newBookmarkCount > 0 ? '跳过重复项导入' : '知道了' }}
        </button>
      </template>
    </AppDialog>

    <AppDialog :open="syncOpen" title="书签同步" @close="closeSyncDialog">
      <template v-if="!auth.signedIn">
        <p class="dialog-desc">登录账号后可以把书签同步到云端，多台设备共用同一份。</p>
        <p class="dialog-hint">点右上角的账号按钮登录或注册，再回来开启同步。</p>
        <p v-if="auth.authEnabled === false" class="dialog-hint is-error">
          当前服务未开启账号功能。
        </p>
      </template>

      <template v-else>
        <p class="dialog-desc">
          当前账号：<strong>{{ auth.user?.email }}</strong>
        </p>

        <div v-if="sync.conflict" class="sync-conflict">
          <p class="dialog-hint is-error">
            云端已有一份书签（版本
            {{ sync.conflict.remote.rev }}），和本机内容不同。请选择保留哪一份，另一份会被覆盖。
          </p>
          <div class="sync-choice">
            <button class="btn btn-primary" type="button" @click="resolveSyncConflict('remote')">
              用云端覆盖本机
            </button>
            <button class="btn" type="button" @click="resolveSyncConflict('local')">
              用本机覆盖云端
            </button>
            <button class="btn btn-ghost" type="button" @click="discardSyncConflict">
              暂不同步
            </button>
          </div>
        </div>

        <template v-else>
          <p class="sync-state" :class="`is-${sync.status}`" role="status">{{ syncStatusText }}</p>
          <p v-if="!sync.enabled" class="dialog-hint">
            开启后，本机书签改动会在约 1.5
            秒后自动上传；换设备登录同一账号后会自动获取。仅同步书签，不含 JSON 数据；平台 Cookie
            只在 App 里同步。
          </p>
          <p v-else class="dialog-hint">
            书签改动自动上传；另一台设备修改过时，会先让你选择保留哪一份。
          </p>
          <p v-if="sync.error" class="form-error">{{ sync.error }}</p>
        </template>
      </template>

      <template #footer>
        <template v-if="auth.signedIn && !sync.conflict">
          <button
            v-if="!sync.enabled"
            class="btn btn-primary"
            type="button"
            :disabled="sync.syncing"
            @click="enableSync"
          >
            开启同步
          </button>
          <button v-else class="btn" type="button" :disabled="sync.syncing" @click="sync.syncNow()">
            {{ sync.syncing ? '同步中…' : '立即同步' }}
          </button>
          <button v-if="sync.enabled" class="btn btn-danger" type="button" @click="disableSync">
            关闭同步
          </button>
        </template>
        <button class="btn btn-ghost" type="button" @click="closeSyncDialog">关闭</button>
      </template>
    </AppDialog>

    <BookmarkTrash :open="trashOpen" @close="trashOpen = false" />
  </section>
</template>

<style scoped>
.sync-btn {
  position: relative;
}

.sync-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--muted);
  margin-left: 2px;
}

.sync-dot.is-synced {
  background: var(--success);
}

.sync-dot.is-syncing {
  background: var(--primary);
}

.sync-dot.is-error,
.sync-dot.is-conflict {
  background: var(--danger);
}

.sync-state {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.sync-state.is-synced {
  color: var(--success);
}

.sync-state.is-error,
.sync-state.is-conflict {
  color: var(--danger);
}

.sync-conflict {
  display: grid;
  gap: 12px;
}

.sync-choice {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
