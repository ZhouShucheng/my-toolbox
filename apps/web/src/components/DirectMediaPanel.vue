<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  Check,
  Clapperboard,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Info,
  Loader2,
  Lock,
  Music2,
  RefreshCw,
  Zap
} from 'lucide-vue-next'
import {
  canFetchDirect,
  DIRECT_FETCH_MAX_BYTES,
  fetchDirectBlob,
  openDirectUrl,
  saveBlob,
  saveDirectImagesZip
} from '../utils/direct-download'
import { canResolveEdge, resolveEdgeDirectUrl } from '../utils/edge-redirect'
import {
  formatBytes,
  formatDuration,
  type DirectItem,
  type DirectReason,
  type DirectResult
} from '../utils/media'

const props = defineProps<{ result: DirectResult }>()
const emit = defineEmits<{ reparse: [] }>()

const mediaItems = computed(() => props.result.items.filter((item) => item.kind !== 'image'))
const imageItems = computed(() => props.result.items.filter((item) => item.kind === 'image'))
const selected = ref<Set<number>>(new Set())
const busyKey = ref('')
const progress = ref<{ loaded: number; total: number } | null>(null)
const zipDone = ref(0)
const zipTotal = ref(0)
const notice = ref('')
let noticeTimer: number | undefined
let controller: AbortController | null = null

watch(
  () => props.result,
  (value) => {
    selected.value = new Set(
      value.items.filter((item) => item.kind === 'image').map((item) => item.index)
    )
  },
  { immediate: true }
)

const selectedImages = computed(() =>
  imageItems.value.filter((item) => selected.value.has(item.index))
)
const allSelected = computed(
  () => imageItems.value.length > 0 && selectedImages.value.length === imageItems.value.length
)
const busy = computed(() => Boolean(busyKey.value))
const percent = computed(() => {
  const value = progress.value
  if (!value || value.total <= 0) return 0
  return Math.min(99, Math.round((value.loaded / value.total) * 100))
})
const metaLine = computed(() => {
  const parts: string[] = []
  if (props.result.author) parts.push(`@${props.result.author}`)
  if (props.result.kind === 'images') parts.push(`图文 ${imageItems.value.length} 张`)
  else if (props.result.durationMs) parts.push(formatDuration(props.result.durationMs))
  if (props.result.publishedAt) {
    parts.push(new Date(props.result.publishedAt).toLocaleDateString())
  }
  return parts.join(' · ')
})
const zipDisabled = computed(
  () =>
    busy.value ||
    selectedImages.value.length === 0 ||
    selectedImages.value.some((item) => !item.fetchUrl)
)

function flash(text: string) {
  notice.value = text
  if (noticeTimer !== undefined) window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => {
    notice.value = ''
    noticeTimer = undefined
  }, 3200)
}

function kindLabel(item: DirectItem) {
  if (item.kind === 'audio') return '音频'
  if (item.kind === 'image') return '图片'
  return '视频'
}

function reasonText(reason: DirectReason | undefined) {
  switch (reason) {
    case 'AUDIO_REQUIRES_FFMPEG':
      return '抽音频需要完整版软件'
    case 'MERGE_REQUIRED':
      return '需要音视频合流，请用完整版软件'
    case 'LOGIN_REQUIRED':
      return '需要登录才能下载'
    case 'REFERER_REQUIRED':
      return '这个直链不能直接打开，请用完整版软件'
    case 'NO_CORS':
      return '浏览器不允许直接保存，可尝试打开链接'
    case 'MOTION_REQUIRES_COOKIE':
      return '实况动图需要完整版软件'
    default:
      return '当前环境不能直接下载'
  }
}

function actionFor(item: DirectItem): 'save' | 'open' | 'none' {
  if (canFetchDirect(item)) return 'save'
  // 抖音播放地址可由同源边缘函数代跟 302，换取浏览器可直接保存的 CDN 地址
  if (item.kind === 'video' && canResolveEdge(item.url)) return 'save'
  if (item.url || item.fetchUrl) return 'open'
  return 'none'
}

function actionLabel(item: DirectItem) {
  if (actionFor(item) === 'save') return '保存文件'
  if (actionFor(item) === 'open') return '打开'
  return '不可用'
}

function flashForLarge(item: DirectItem) {
  if (item.kind === 'video' && item.size && item.size > DIRECT_FETCH_MAX_BYTES) {
    flash('文件较大，已改为新标签打开，保存由浏览器接管')
  }
}

function openItem(item: DirectItem) {
  const url = item.url || item.fetchUrl
  if (!url) {
    flash(reasonText(item.reason))
    return
  }
  flashForLarge(item)
  openDirectUrl(url)
}

async function saveItem(item: DirectItem) {
  const abort = new AbortController()
  controller = abort
  busyKey.value = `media-${item.index}`
  progress.value = { loaded: 0, total: item.size ?? 0 }
  try {
    let fetchUrl = item.fetchUrl
    let size = item.size

    if (!canFetchDirect(item)) {
      if (!item.url || !canResolveEdge(item.url)) {
        openItem(item)
        return
      }
      const edge = await resolveEdgeDirectUrl(item.url, abort.signal)
      if (!edge) {
        flash('云端拿不到可保存的直链，已改为打开')
        openItem(item)
        return
      }
      if (edge.size && edge.size > DIRECT_FETCH_MAX_BYTES) {
        flashForLarge({ ...item, size: edge.size })
        openItem(item)
        return
      }
      fetchUrl = edge.url
      size = edge.size
    }

    const blob = await fetchDirectBlob(
      fetchUrl!,
      size,
      (value) => {
        progress.value = { loaded: value.loaded, total: value.total }
      },
      abort.signal
    )
    saveBlob(blob, item.fileName)
    flash(`已保存 ${item.fileName}`)
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') flash('已取消下载')
    else flash(`保存失败：${(error as Error)?.message ?? '未知错误'}`)
  } finally {
    controller = null
    busyKey.value = ''
    progress.value = null
  }
}

function toggleSelect(index: number) {
  const next = new Set(selected.value)
  if (next.has(index)) next.delete(index)
  else next.add(index)
  selected.value = next
}

function selectAll() {
  selected.value = new Set(imageItems.value.map((item) => item.index))
}

function clearSelected() {
  selected.value = new Set()
}

async function downloadSelectedImages() {
  if (zipDisabled.value) return
  const items = selectedImages.value
  const abort = new AbortController()
  controller = abort
  busyKey.value = 'zip'
  zipTotal.value = items.length
  zipDone.value = 0
  try {
    await saveDirectImagesZip(
      items,
      props.result.archiveBase,
      items.length < imageItems.value.length,
      (done, total) => {
        zipDone.value = done
        zipTotal.value = total
      },
      abort.signal
    )
    flash(`已打包 ${items.length} 张图片`)
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') flash('已取消打包')
    else flash(`打包失败：${(error as Error)?.message ?? '未知错误'}`)
  } finally {
    controller = null
    busyKey.value = ''
    zipDone.value = 0
    zipTotal.value = 0
  }
}

function cancelTask() {
  controller?.abort()
  controller = null
  busyKey.value = ''
  progress.value = null
}

function emitReParse() {
  cancelTask()
  emit('reparse')
}

onBeforeUnmount(() => {
  controller?.abort()
  if (noticeTimer !== undefined) window.clearTimeout(noticeTimer)
})
</script>

<template>
  <article class="panel direct-result" aria-labelledby="direct-result-title">
    <div class="direct-head">
      <div v-if="result.cover" class="direct-cover">
        <img :src="result.cover" alt="" loading="lazy" decoding="async" />
      </div>
      <div class="direct-heading">
        <h2 id="direct-result-title" class="direct-title">{{ result.title }}</h2>
        <p v-if="metaLine" class="direct-meta">{{ metaLine }}</p>
        <span class="direct-badge">
          <Zap :size="13" aria-hidden="true" />
          浏览器直连平台，文件不经过解析服务
        </span>
      </div>
      <button class="btn btn-sm" type="button" :disabled="busy" @click="emitReParse">
        <RefreshCw :size="14" aria-hidden="true" />
        重新解析
      </button>
    </div>

    <ul v-if="result.notices.length" class="direct-notices">
      <li v-for="text in result.notices" :key="text">
        <Info :size="14" aria-hidden="true" />
        {{ text }}
      </li>
    </ul>

    <div v-if="mediaItems.length" class="direct-list">
      <div v-for="item in mediaItems" :key="`media-${item.index}`" class="direct-row">
        <span class="direct-kind">
          <Music2 v-if="item.kind === 'audio'" :size="15" aria-hidden="true" />
          <Clapperboard v-else :size="15" aria-hidden="true" />
          {{ kindLabel(item) }}
        </span>
        <div class="direct-body">
          <strong>{{ item.label }}</strong>
          <span class="direct-sub">{{ item.fileName }}</span>
        </div>
        <span class="direct-size">{{ item.size ? formatBytes(item.size) : '大小未知' }}</span>
        <div class="direct-action">
          <button
            v-if="actionFor(item) !== 'none'"
            class="btn btn-primary btn-sm"
            type="button"
            :disabled="busy"
            @click="actionFor(item) === 'save' ? saveItem(item) : openItem(item)"
          >
            <Loader2
              v-if="busyKey === `media-${item.index}`"
              :size="14"
              class="spin"
              aria-hidden="true"
            />
            <Download v-else-if="actionFor(item) === 'save'" :size="14" aria-hidden="true" />
            <ExternalLink v-else :size="14" aria-hidden="true" />
            {{ busyKey === `media-${item.index}` ? '保存中…' : actionLabel(item) }}
          </button>
          <span v-else class="direct-reason">
            <Lock :size="13" aria-hidden="true" />
            {{ reasonText(item.reason) }}
          </span>
        </div>
      </div>
    </div>

    <section v-if="imageItems.length" class="direct-images" aria-label="图片下载">
      <div class="direct-images-head">
        <p>
          已选 <strong>{{ selectedImages.length }}</strong> / {{ imageItems.length }}
        </p>
        <div class="direct-images-actions">
          <button class="btn btn-sm" type="button" :disabled="busy" @click="selectAll">
            {{ allSelected ? '已全选' : '全选' }}
          </button>
          <button
            class="btn btn-sm"
            type="button"
            :disabled="busy || selectedImages.length === 0"
            @click="clearSelected"
          >
            全不选
          </button>
          <button
            class="btn btn-primary btn-sm"
            type="button"
            :disabled="zipDisabled"
            @click="downloadSelectedImages"
          >
            <Loader2 v-if="busyKey === 'zip'" :size="14" class="spin" aria-hidden="true" />
            <ImageIcon v-else :size="14" aria-hidden="true" />
            {{
              busyKey === 'zip'
                ? `打包中 ${zipDone}/${zipTotal}`
                : `下载选中 (${selectedImages.length})`
            }}
          </button>
        </div>
      </div>
      <p v-if="selectedImages.some((item) => !item.fetchUrl)" class="direct-images-hint">
        有图片所在节点不允许浏览器打包，请逐张打开保存。
      </p>

      <div class="direct-gallery">
        <figure v-for="item in imageItems" :key="`image-${item.index}`" class="direct-thumb">
          <img :src="item.url || item.fetchUrl" :alt="item.label" loading="lazy" decoding="async" />
          <button
            class="direct-select"
            type="button"
            :aria-pressed="selected.has(item.index)"
            :aria-label="`${selected.has(item.index) ? '取消选择' : '选择'}图片 ${item.index + 1}`"
            @click="toggleSelect(item.index)"
          >
            <Check v-if="selected.has(item.index)" :size="14" aria-hidden="true" />
          </button>
          <figcaption>
            <span>{{ item.label }}</span>
            <span class="direct-thumb-actions">
              <button
                v-if="canFetchDirect(item)"
                type="button"
                :disabled="busy"
                @click="saveItem(item)"
              >
                保存
              </button>
              <button v-else type="button" :disabled="busy" @click="openItem(item)">打开</button>
            </span>
          </figcaption>
        </figure>
      </div>
    </section>

    <div v-if="busy" class="direct-progress" role="status" aria-live="polite">
      <div class="direct-progress-head">
        <span>{{ busyKey === 'zip' ? '正在打包图片…' : '正在保存文件…' }}</span>
        <span class="direct-progress-num">
          {{ busyKey === 'zip' ? `${zipDone}/${zipTotal}` : percent ? `${percent}%` : '' }}
        </span>
      </div>
      <progress
        v-if="busyKey !== 'zip' && progress"
        class="direct-progress-bar"
        max="100"
        :value="percent"
        aria-label="下载进度"
      ></progress>
      <progress
        v-else-if="busyKey === 'zip' && zipTotal > 0"
        class="direct-progress-bar"
        max="100"
        :value="Math.round((zipDone / zipTotal) * 100)"
        aria-label="打包进度"
      ></progress>
      <button class="btn btn-ghost btn-sm" type="button" @click="cancelTask">取消</button>
    </div>

    <p v-if="notice" class="direct-toast" role="status" aria-live="polite">{{ notice }}</p>
  </article>
</template>

<style scoped>
.direct-result {
  display: grid;
  gap: 16px;
}

.direct-head {
  display: flex;
  gap: 14px;
  align-items: flex-start;
}

.direct-cover {
  width: 72px;
  height: 72px;
  flex: none;
  overflow: hidden;
  border-radius: 12px;
  background: var(--surface-2);
}

.direct-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.direct-heading {
  flex: 1;
  min-width: 0;
}

.direct-title {
  margin: 0;
  font-size: 1.05rem;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.direct-meta {
  margin: 4px 0 6px;
  color: var(--muted);
  font-size: 0.82rem;
}

.direct-badge {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 0.74rem;
}

.direct-notices {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--surface-2);
  font-size: 0.82rem;
  list-style: none;
}

.direct-notices li {
  display: flex;
  gap: 6px;
  align-items: center;
  color: var(--muted);
}

.direct-list {
  display: grid;
  gap: 8px;
}

.direct-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  gap: 10px;
  align-items: center;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
}

.direct-kind {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  color: var(--muted);
  font-size: 0.76rem;
  white-space: nowrap;
}

.direct-body {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.direct-body strong {
  font-size: 0.86rem;
}

.direct-sub {
  overflow: hidden;
  color: var(--muted);
  font-size: 0.72rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.direct-size {
  color: var(--muted);
  font-size: 0.75rem;
  white-space: nowrap;
}

.direct-reason {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  max-width: 190px;
  color: var(--muted);
  font-size: 0.74rem;
}

.direct-images {
  display: grid;
  gap: 10px;
}

.direct-images-head {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.direct-images-head p {
  margin: 0;
  color: var(--muted);
  font-size: 0.82rem;
}

.direct-images-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.direct-images-hint {
  margin: 0;
  color: var(--muted);
  font-size: 0.76rem;
}

.direct-gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(108px, 1fr));
  gap: 8px;
}

.direct-thumb {
  position: relative;
  display: grid;
  gap: 4px;
  margin: 0;
}

.direct-thumb img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface-2);
}

.direct-select {
  position: absolute;
  top: 6px;
  left: 6px;
  display: grid;
  width: 24px;
  height: 24px;
  place-items: center;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--primary);
  cursor: pointer;
}

.direct-thumb figcaption {
  display: flex;
  gap: 4px;
  align-items: center;
  justify-content: space-between;
  color: var(--muted);
  font-size: 0.72rem;
}

.direct-thumb-actions button {
  border: 0;
  background: none;
  color: var(--primary);
  font-size: 0.74rem;
  cursor: pointer;
  padding: 2px 4px;
}

.direct-progress {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--surface-2);
}

.direct-progress-head {
  display: flex;
  justify-content: space-between;
  color: var(--muted);
  font-size: 0.8rem;
}

.direct-progress-bar {
  width: 100%;
  height: 6px;
}

.direct-toast {
  margin: 0;
  color: var(--muted);
  font-size: 0.8rem;
}

@media (max-width: 560px) {
  .direct-row {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .direct-size {
    display: none;
  }
}
</style>
