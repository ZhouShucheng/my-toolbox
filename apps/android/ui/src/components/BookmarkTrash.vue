<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Bookmark, Folder, RotateCcw, Trash2 } from 'lucide-vue-next'
import AppDialog from './AppDialog.vue'
import { useBookmarksStore } from '../stores/bookmarks'
import { collectBookmarkLinks } from '@my-toolbox/toolbox-core/bookmarks'
import {
  MAX_TRASH_RETENTION_DAYS,
  MIN_TRASH_RETENTION_DAYS,
  trashRemainingDays,
  type TrashEntry
} from '@my-toolbox/toolbox-core/trash'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const store = useBookmarksStore()
const now = ref(Date.now())
const status = ref<{ kind: 'success' | 'error'; text: string } | null>(null)
const retentionDraft = ref(String(store.trashRetentionDays))
const confirmOpen = ref(false)
const confirmMode = ref<'purge' | 'clear'>('purge')
const confirmIds = ref<string[]>([])
let statusTimer: number | undefined

const confirmTitle = computed(() => (confirmMode.value === 'clear' ? '清空回收站' : '永久删除'))

const confirmText = computed(() => {
  if (confirmMode.value === 'clear') {
    return `确定永久删除回收站里的全部 ${store.trashEntries.length} 项吗？永久删除后无法恢复。`
  }

  const entry = store.trashEntries.find((item) => item.id === confirmIds.value[0])
  return entry
    ? `确定永久删除「${entry.item.title}」吗？文件夹会连同里面的内容一起删除，永久删除后无法恢复。`
    : '确定永久删除这一项吗？永久删除后无法恢复。'
})

function clearStatusTimer() {
  if (statusTimer !== undefined) {
    window.clearTimeout(statusTimer)
    statusTimer = undefined
  }
}

function showStatus(kind: 'success' | 'error', text: string) {
  clearStatusTimer()
  status.value = { kind, text }
  statusTimer = window.setTimeout(() => {
    status.value = null
    statusTimer = undefined
  }, 5000)
}

function displayUrl(url: string): string {
  try {
    return new URL(url).host || url
  } catch {
    return url
  }
}

function entryMeta(entry: TrashEntry): string {
  if (entry.item.type === 'bookmark') return displayUrl(entry.item.url)
  const count = collectBookmarkLinks(entry.item).length
  return count > 0 ? `文件夹 · ${count} 个书签` : '文件夹'
}

function refresh() {
  now.value = Date.now()
  store.pruneTrash(now.value)
  retentionDraft.value = String(store.trashRetentionDays)
  status.value = null
}

watch(
  () => props.open,
  (open) => {
    if (open) refresh()
  }
)

function close() {
  confirmOpen.value = false
  clearStatusTimer()
  status.value = null
  emit('close')
}

function commitRetention() {
  const days = Number(retentionDraft.value)
  if (!Number.isFinite(days)) {
    retentionDraft.value = String(store.trashRetentionDays)
    return
  }

  const saved = store.setTrashRetention(days)
  retentionDraft.value = String(store.trashRetentionDays)
  showStatus(
    saved ? 'success' : 'error',
    saved
      ? `保留期限已设为 ${store.trashRetentionDays} 天，只影响之后删除的条目`
      : store.saveError || '保留期限保存失败'
  )
}

function handleRestore(entry: TrashEntry) {
  const result = store.restoreTrash([entry.id])

  if (store.saveError) {
    showStatus('error', store.saveError)
    return
  }

  if (result.restored === 0 && result.skipped === 0) {
    showStatus('error', '恢复失败，回收站条目可能已失效')
    return
  }

  const parts: string[] = []
  if (result.restored > 0) parts.push(`已恢复 ${result.restored} 项`)
  if (result.skipped > 0) parts.push(`跳过 ${result.skipped} 项重复书签`)
  if (result.merged > 0) parts.push('同名文件夹已合并')
  if (result.relocated > 0) parts.push('原文件夹已不存在，已恢复到全部书签')
  showStatus('success', parts.join('，'))
}

function askPurge(entry: TrashEntry) {
  confirmMode.value = 'purge'
  confirmIds.value = [entry.id]
  confirmOpen.value = true
}

function askClear() {
  if (store.trashEntries.length === 0) return
  confirmMode.value = 'clear'
  confirmIds.value = []
  confirmOpen.value = true
}

function confirmPurge() {
  const removed =
    confirmMode.value === 'clear' ? store.clearTrash() : store.purgeTrash(confirmIds.value)
  confirmOpen.value = false

  showStatus(
    store.saveError && removed === 0 ? 'error' : 'success',
    store.saveError && removed === 0 ? store.saveError : `已永久删除 ${removed} 项`
  )
}

onBeforeUnmount(clearStatusTimer)
</script>

<template>
  <AppDialog :open="open" title="回收站" tall :autofocus-input="false" @close="close">
    <div class="trash-picker">
      <div class="trash-toolbar">
        <span class="trash-count">共 {{ store.trashEntries.length }} 项</span>
        <label class="trash-retention">
          <span>保留</span>
          <input
            v-model="retentionDraft"
            type="number"
            inputmode="numeric"
            :min="MIN_TRASH_RETENTION_DAYS"
            :max="MAX_TRASH_RETENTION_DAYS"
            aria-label="回收站保留天数"
            @change="commitRetention"
          />
          <span>天</span>
        </label>
        <button
          class="btn btn-ghost btn-sm trash-clear"
          type="button"
          :disabled="store.trashEntries.length === 0"
          @click="askClear"
        >
          <Trash2 :size="14" />
          清空
        </button>
      </div>

      <p class="trash-hint">到期后会在下次打开时自动清理；修改保留期限只影响之后删除的条目。</p>

      <p v-if="status" class="trash-status" :class="`is-${status.kind}`" role="status">
        {{ status.text }}
      </p>

      <ul v-if="store.trashEntries.length > 0" class="trash-list">
        <li v-for="entry in store.trashEntries" :key="entry.id" class="trash-row">
          <span class="trash-icon" :class="{ 'is-folder': entry.item.type === 'folder' }">
            <Folder v-if="entry.item.type === 'folder'" :size="16" />
            <Bookmark v-else :size="16" />
          </span>

          <div class="trash-text">
            <span class="trash-title">{{ entry.item.title }}</span>
            <span class="trash-meta">{{ entryMeta(entry) }}</span>
            <span class="trash-path">原位置：{{ entry.path.join(' / ') }}</span>
            <span class="trash-expiry">剩余 {{ trashRemainingDays(entry, now) }} 天</span>
          </div>

          <div class="trash-actions">
            <button class="btn btn-ghost btn-sm" type="button" @click="handleRestore(entry)">
              <RotateCcw :size="14" />
              恢复
            </button>
            <button
              class="btn btn-ghost btn-sm trash-delete"
              type="button"
              @click="askPurge(entry)"
            >
              永久删除
            </button>
          </div>
        </li>
      </ul>
      <p v-else class="trash-empty">回收站是空的。</p>
    </div>

    <template #footer>
      <button class="btn" type="button" @click="close">关闭</button>
    </template>
  </AppDialog>

  <AppDialog :open="confirmOpen" :title="confirmTitle" @close="confirmOpen = false">
    <p class="dialog-desc">{{ confirmText }}</p>

    <template #footer>
      <button class="btn" type="button" @click="confirmOpen = false">取消</button>
      <button class="btn btn-danger" type="button" @click="confirmPurge">
        {{ confirmMode === 'clear' ? '清空' : '永久删除' }}
      </button>
    </template>
  </AppDialog>
</template>
