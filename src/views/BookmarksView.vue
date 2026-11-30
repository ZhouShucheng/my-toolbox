<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BookmarkPlus,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Download,
  Folder,
  FolderInput,
  FolderPlus,
  Globe,
  Pencil,
  Trash2,
  Upload,
  X
} from 'lucide-vue-next'
import AppDialog from '../components/AppDialog.vue'
import { useBookmarksStore } from '../stores/bookmarks'
import {
  analyzeImport,
  collectBookmarkLinks,
  countFolders,
  findFolder,
  findFolderPath,
  folderHasDescendant,
  hasBookmark,
  hasSiblingFolder,
  isSafeBookmarkUrl,
  listFolderOptions,
  normalizeUrl,
  parseBookmarksHtml,
  removeDuplicateBookmarks,
  serializeBookmarks,
  type BookmarkFolder,
  type BookmarkItem,
  type BookmarkLink,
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

interface MoveState {
  open: boolean
  item: BookmarkItem | null
  target: string
  error: string
}

interface BatchMoveState {
  open: boolean
  target: string
  error: string
}

interface DeleteState {
  open: boolean
  item: BookmarkItem | null
}

interface PendingImport {
  root: BookmarkFolder
  analysis: ImportAnalysis
}

const store = useBookmarksStore()

const currentFolderId = ref('root')
const notice = ref<NoticeMessage | null>(null)
const importInput = ref<HTMLInputElement | null>(null)

const editor = ref<EditorState>({
  open: false,
  mode: 'create',
  kind: 'folder',
  id: '',
  title: '',
  url: '',
  error: ''
})

const moveDialog = ref<MoveState>({ open: false, item: null, target: 'root', error: '' })
const selectMode = ref(false)
const selectedIds = ref<string[]>([])
const batchMove = ref<BatchMoveState>({ open: false, target: 'root', error: '' })
const deleteDialog = ref<DeleteState>({ open: false, item: null })
const importDialogOpen = ref(false)
const pendingImport = ref<PendingImport | null>(null)

let noticeTimer: number | undefined

const currentFolder = computed(() => findFolder(store.root, currentFolderId.value) ?? store.root)
const breadcrumb = computed(
  () => findFolderPath(store.root, currentFolderId.value) ?? [{ id: 'root', label: '全部书签' }]
)
const bookmarkTotal = computed(() => collectBookmarkLinks(store.root).length)
const folderTotal = computed(() => countFolders(store.root))
const selectableBookmarks = computed(() =>
  currentFolder.value.children.filter((item): item is BookmarkLink => item.type === 'bookmark')
)
const allSelected = computed(
  () =>
    selectableBookmarks.value.length > 0 &&
    selectableBookmarks.value.every((bookmark) => selectedIds.value.includes(bookmark.id))
)
const batchMoveOptions = computed(() => listFolderOptions(store.root))

const editorTitle = computed(() => {
  if (editor.value.kind === 'folder') {
    return editor.value.mode === 'create' ? '新建文件夹' : '重命名文件夹'
  }
  return editor.value.mode === 'create' ? '添加书签' : '编辑书签'
})

const moveOptions = computed(() => {
  const item = moveDialog.value.item
  return listFolderOptions(store.root).filter((option) => {
    if (!item || item.type !== 'folder') return true
    return option.id !== item.id && !folderHasDescendant(item, option.id)
  })
})

const duplicatePreview = computed(() => pendingImport.value?.analysis.duplicates.slice(0, 5) ?? [])
const duplicateRemaining = computed(() =>
  pendingImport.value
    ? pendingImport.value.analysis.duplicates.length - duplicatePreview.value.length
    : 0
)
const newBookmarkCount = computed(() => pendingImport.value?.analysis.newBookmarkCount ?? 0)

const deleteHint = computed(() => {
  const item = deleteDialog.value.item
  if (item?.type === 'folder' && item.children.length > 0) {
    return '文件夹及里面的所有内容会一起删除，删除后无法恢复。'
  }
  return '删除后无法恢复。'
})

function clearNoticeTimer() {
  if (noticeTimer !== undefined) {
    window.clearTimeout(noticeTimer)
    noticeTimer = undefined
  }
}

function showNotice(kind: NoticeMessage['kind'], text: string) {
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

function enterFolder(id: string) {
  currentFolderId.value = id
}

function toggleSelectMode() {
  if (selectMode.value) exitSelectMode()
  else selectMode.value = true
}

function exitSelectMode() {
  selectMode.value = false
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
  selectedIds.value = allSelected.value
    ? []
    : selectableBookmarks.value.map((bookmark) => bookmark.id)
}

function openBatchMove() {
  if (selectedIds.value.length === 0) return
  batchMove.value = { open: true, target: currentFolderId.value, error: '' }
}

function closeBatchMove() {
  batchMove.value = { open: false, target: 'root', error: '' }
}

function confirmBatchMove() {
  const moved = store.moveBookmarks(selectedIds.value, batchMove.value.target)
  if (moved === 0) {
    batchMove.value.error = '移动失败，书签可能已被删除'
    return
  }

  const target = findFolder(store.root, batchMove.value.target)
  closeBatchMove()
  exitSelectMode()
  reportSaved(`已移动 ${moved} 个书签到「${target?.title ?? '全部书签'}」`)
}

watch(currentFolderId, () => {
  exitSelectMode()
  closeBatchMove()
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

  if (editor.value.kind === 'folder') {
    const excludeId = editor.value.mode === 'edit' ? editor.value.id : undefined
    if (hasSiblingFolder(currentFolder.value, title, excludeId)) {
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
      currentFolder.value,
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

function openMove(item: BookmarkItem) {
  moveDialog.value = { open: true, item, target: currentFolderId.value, error: '' }
}

function closeMove() {
  moveDialog.value = { open: false, item: null, target: 'root', error: '' }
}

function confirmMove() {
  const item = moveDialog.value.item
  if (!item) return

  if (!store.move(item.id, moveDialog.value.target)) {
    moveDialog.value.error = '不能移动到这个文件夹'
    return
  }

  closeMove()
  selectedIds.value = selectedIds.value.filter((id) => id !== item.id)
  reportSaved(`已移动「${item.title}」`)
}

function openDelete(item: BookmarkItem) {
  deleteDialog.value = { open: true, item }
}

function closeDelete() {
  deleteDialog.value = { open: false, item: null }
}

function confirmDelete() {
  const item = deleteDialog.value.item
  if (!item) return

  if (!store.remove(item.id)) {
    showNotice('error', '删除失败，书签可能已被删除')
    closeDelete()
    return
  }

  closeDelete()
  selectedIds.value = selectedIds.value.filter((id) => id !== item.id)
  reportSaved(`已删除「${item.title}」`)
}

function pickImport() {
  importInput.value?.click()
}

async function onImportChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  if (file.size > 8 * 1024 * 1024) {
    showNotice('error', '文件过大，请选择小于 8 MB 的书签文件')
    return
  }

  try {
    const parsed = parseBookmarksHtml(await file.text())
    if (!parsed.ok) {
      showNotice('error', parsed.error)
      return
    }

    const analysis = analyzeImport(parsed.root, store.root)
    if (analysis.duplicates.length > 0) {
      pendingImport.value = { root: parsed.root, analysis }
      importDialogOpen.value = true
      return
    }

    finishImport(parsed.root, analysis, false)
  } catch {
    showNotice('error', '读取文件失败，请重试')
  }
}

function finishImport(incoming: BookmarkFolder, analysis: ImportAnalysis, keepDuplicates: boolean) {
  const next = keepDuplicates ? incoming : removeDuplicateBookmarks(incoming, analysis.duplicateIds)
  const imported = keepDuplicates ? analysis.totalBookmarkCount : analysis.newBookmarkCount
  const skipped = keepDuplicates ? 0 : analysis.duplicates.length

  store.importChildren(next.children)
  currentFolderId.value = 'root'
  exitSelectMode()
  pendingImport.value = null
  importDialogOpen.value = false

  if (store.saveError) {
    showNotice('error', store.saveError)
    return
  }

  if (imported > 0) {
    showNotice(
      'success',
      `已导入 ${imported} 个书签${skipped > 0 ? `，跳过 ${skipped} 个重复项` : ''}`
    )
  } else if (next.children.length > 0) {
    showNotice('success', '已导入书签文件夹')
  } else {
    showNotice('success', skipped > 0 ? `没有新增书签，已跳过 ${skipped} 个重复项` : '书签已导入')
  }
}

function applyPendingImport(keepDuplicates: boolean) {
  const pending = pendingImport.value
  if (!pending) return
  finishImport(pending.root, pending.analysis, keepDuplicates)
}

function handleImportPrimary() {
  const pending = pendingImport.value
  if (!pending) return

  if (pending.analysis.newBookmarkCount === 0) {
    const skipped = pending.analysis.duplicates.length
    pendingImport.value = null
    importDialogOpen.value = false
    showNotice('success', `没有新增书签，已跳过 ${skipped} 个重复项`)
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

  const html = serializeBookmarks(store.root)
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

onBeforeUnmount(clearNoticeTimer)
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
        <p>导入 Chrome / Edge / Firefox / Safari 导出的书签 HTML，按文件夹整理，再导出通用格式。</p>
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

    <div class="bookmark-bar">
      <nav class="breadcrumb" aria-label="书签位置">
        <template v-for="(entry, index) in breadcrumb" :key="entry.id">
          <ChevronRight v-if="index > 0" :size="13" class="crumb-sep" aria-hidden="true" />
          <button
            v-if="index < breadcrumb.length - 1"
            class="crumb"
            type="button"
            @click="currentFolderId = entry.id"
          >
            {{ entry.label }}
          </button>
          <span v-else class="crumb-current">{{ entry.label }}</span>
        </template>
      </nav>

      <div class="bookmark-tools">
        <button class="btn btn-ghost btn-sm" type="button" @click="openCreate('folder')">
          <FolderPlus :size="15" />
          新建文件夹
        </button>
        <button class="btn btn-ghost btn-sm" type="button" @click="openCreate('bookmark')">
          <BookmarkPlus :size="15" />
          添加书签
        </button>
        <button
          v-if="selectableBookmarks.length > 0 || selectMode"
          class="btn btn-ghost btn-sm"
          type="button"
          :aria-pressed="selectMode"
          @click="toggleSelectMode"
        >
          <CheckSquare :size="15" />
          {{ selectMode ? '退出多选' : '多选' }}
        </button>
      </div>
    </div>

    <div v-if="selectMode" class="selection-bar">
      <span class="selection-count" aria-live="polite">已选 {{ selectedIds.length }} 个书签</span>
      <div class="selection-actions">
        <button class="btn btn-ghost btn-sm" type="button" @click="toggleSelectAll">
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
        <button class="btn btn-ghost btn-sm" type="button" @click="exitSelectMode">取消</button>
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
          v-for="item in currentFolder.children"
          :key="item.id"
          class="bookmark-row"
          :class="{ 'is-selected': selectMode && item.type === 'bookmark' && isSelected(item.id) }"
        >
          <label v-if="selectMode && item.type === 'bookmark'" class="bookmark-check">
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
            @click="enterFolder(item.id)"
          >
            <span class="bookmark-avatar is-folder" aria-hidden="true">
              <Folder :size="17" />
            </span>
            <span class="bookmark-text">
              <span class="bookmark-name">{{ item.title }}</span>
              <span class="bookmark-meta">{{ item.children.length }} 项</span>
            </span>
            <ChevronRight :size="16" class="bookmark-chevron" aria-hidden="true" />
          </button>

          <a
            v-else-if="isSafeBookmarkUrl(item.url)"
            class="bookmark-main"
            :href="item.url"
            target="_blank"
            rel="noopener noreferrer"
            :title="item.url"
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

          <div class="bookmark-actions">
            <button
              type="button"
              :aria-label="`编辑 ${item.title}`"
              title="编辑"
              @click="openEdit(item)"
            >
              <Pencil :size="16" />
            </button>
            <button
              type="button"
              :aria-label="`移动 ${item.title}`"
              title="移动"
              @click="openMove(item)"
            >
              <FolderInput :size="16" />
            </button>
            <button
              type="button"
              class="is-danger"
              :aria-label="`删除 ${item.title}`"
              title="删除"
              @click="openDelete(item)"
            >
              <Trash2 :size="16" />
            </button>
          </div>
        </li>
      </ul>
    </div>

    <p class="bookmark-footnote">
      导入时同名文件夹会自动合并；导出会保留文件夹结构和当前排序，可直接导入 Chrome / Edge / Firefox
      / Safari。共 {{ bookmarkTotal }} 个书签 · {{ folderTotal }} 个文件夹。
    </p>

    <input
      ref="importInput"
      class="visually-hidden"
      type="file"
      accept=".html,.htm,text/html"
      @change="onImportChange"
    />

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

    <AppDialog :open="moveDialog.open" title="移动到文件夹" @close="closeMove">
      <p class="dialog-desc">把「{{ moveDialog.item?.title }}」移动到：</p>

      <label class="form-field">
        <span>目标文件夹</span>
        <select v-model="moveDialog.target">
          <option v-for="option in moveOptions" :key="option.id" :value="option.id">
            {{ option.label }}
          </option>
        </select>
      </label>

      <p v-if="moveDialog.error" class="form-error">{{ moveDialog.error }}</p>

      <template #footer>
        <button class="btn" type="button" @click="closeMove">取消</button>
        <button class="btn btn-primary" type="button" @click="confirmMove">移动</button>
      </template>
    </AppDialog>

    <AppDialog :open="batchMove.open" title="批量移动书签" @close="closeBatchMove">
      <p class="dialog-desc">
        把选中的
        <strong>{{ selectedIds.length }}</strong>
        个书签移动到：
      </p>

      <label class="form-field">
        <span>目标文件夹</span>
        <select v-model="batchMove.target">
          <option v-for="option in batchMoveOptions" :key="option.id" :value="option.id">
            {{ option.label }}
          </option>
        </select>
      </label>

      <p v-if="batchMove.error" class="form-error">{{ batchMove.error }}</p>

      <template #footer>
        <button class="btn" type="button" @click="closeBatchMove">取消</button>
        <button
          class="btn btn-primary"
          type="button"
          :disabled="selectedIds.length === 0"
          @click="confirmBatchMove"
        >
          移动
        </button>
      </template>
    </AppDialog>

    <AppDialog :open="deleteDialog.open" title="删除确认" @close="closeDelete">
      <p class="dialog-desc">确定删除「{{ deleteDialog.item?.title }}」吗？</p>
      <p class="dialog-hint">{{ deleteHint }}</p>

      <template #footer>
        <button class="btn" type="button" @click="closeDelete">取消</button>
        <button class="btn btn-danger" type="button" @click="confirmDelete">删除</button>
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
  </section>
</template>
