<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  AlertCircle,
  Check,
  Clapperboard,
  Cloud,
  ClipboardPaste,
  Copy,
  Download,
  FileText,
  History as HistoryIcon,
  Info,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Music2,
  Plug,
  RefreshCw,
  RotateCcw,
  Settings2,
  Sparkles,
  Trash2,
  Tv,
  UserRound,
  Wifi,
  WifiOff,
  X
} from 'lucide-vue-next'
import {
  HttpResolverApi,
  ResolverError,
  type CredentialInfo,
  type ThirdPartyInfo,
  type WatchHandle
} from '@my-toolbox/media-core'
import { useAuthStore } from '../stores/auth'
import { useCredentialSyncStore } from '../stores/credential-sync'
import { useResolverStore } from '../stores/resolver'
import {
  buildImagesZip,
  pickDefaultDownloadItems,
  saveBlobNative,
  zipFileName
} from '../utils/download'
import {
  DEFAULT_FILE_NAME_TEMPLATES,
  FILE_NAME_FIELD_OPTIONS,
  previewTemplate,
  templateError,
  type FileNameTemplates
} from '../utils/filename'
import {
  HISTORY_DAY_OPTIONS,
  formatHistoryTime,
  historyDaysLabel,
  historyEntryId,
  pruneHistory,
  readHistory,
  readHistoryDays,
  upsertHistory,
  writeHistory,
  writeHistoryDays,
  type HistoryEntry
} from '../utils/history'
import {
  describeJob,
  detectPlatform,
  formatBytes,
  formatDuration,
  formatMetaLine,
  isBusy,
  liveHint,
  normalizeError,
  thirdPartyHint,
  type ErrorAction,
  type ErrorNotice,
  type JobResult,
  type MediaItem,
  type ResolveJob
} from '../utils/media'

const resolver = useResolverStore()
const auth = useAuthStore()
const credentialSync = useCredentialSyncStore()
const api = computed(
  () => new HttpResolverApi({ baseUrl: resolver.baseUrl, token: resolver.token })
)

const input = ref('')
const job = ref<ResolveJob | null>(null)
const error = ref<ErrorNotice | null>(null)
const health = ref<'unknown' | 'checking' | 'online' | 'offline'>('unknown')
const healthVersion = ref('')
const settingsDialog = ref<HTMLDialogElement | null>(null)
const accountDialog = ref<HTMLDialogElement | null>(null)
const cookieDialog = ref<HTMLDialogElement | null>(null)
const thirdPartyDialog = ref<HTMLDialogElement | null>(null)
const confirmDialog = ref<HTMLDialogElement | null>(null)
const titleDialog = ref<HTMLDialogElement | null>(null)
const platformDialog = ref<HTMLDialogElement | null>(null)
const fileNameDialog = ref<HTMLDialogElement | null>(null)
const videoTemplateInput = ref<HTMLTextAreaElement | null>(null)
const imagesTemplateInput = ref<HTMLTextAreaElement | null>(null)
const liveTemplateInput = ref<HTMLTextAreaElement | null>(null)
const historyDialog = ref<HTMLDialogElement | null>(null)
const historyConfirmDialog = ref<HTMLDialogElement | null>(null)
const inputRef = ref<HTMLTextAreaElement | null>(null)
const pendingReset = ref<'cancel' | 'clear' | null>(null)
const titleRef = ref<HTMLElement | null>(null)
const titleOverflow = ref(false)
const copyStatus = ref<'idle' | 'copied' | 'failed'>('idle')
const selecting = ref(false)
const selected = ref<Set<number>>(new Set())
const zipBusy = ref(false)
const downloadNotice = ref('')
const pasteNotice = ref('')
let titleObserver: ResizeObserver | null = null
let noticeTimer: number | undefined
let pasteTimer: number | undefined
const draftMaxHeight = ref(resolver.maxHeight)
const draftFileNames = ref<FileNameTemplates>({ ...resolver.fileNameTemplate })
const fileNameError = ref('')
const activeTemplateField = ref<'video' | 'images' | 'live'>('video')
const settingsError = ref('')
const credentialStatus = ref('')
const accountMode = ref<'login' | 'register'>('login')
const accountEmail = ref('')
const accountPassword = ref('')
const accountInvite = ref('')
const accountNotice = ref('')
const syncConfirmDelete = ref(false)
const draftDouyinCookie = ref('')
const draftKuaishouCookie = ref('')
const draftBilibiliCookie = ref('')
const credentialInfo = ref<CredentialInfo[]>([])
const credentialsLoaded = ref(false)
const toast = ref('')
let toastTimer: number | undefined
const history = ref<HistoryEntry[]>([])
const historyDays = ref(readHistoryDays())
const draftHistoryDays = ref(historyDays.value)
const historyCoverFailed = ref<Set<string>>(new Set())
const submittedInput = ref('')
const thirdPartyInfo = ref<ThirdPartyInfo | null>(null)
const draftThirdPartyUrl = ref('')
const draftThirdPartyKey = ref('')
const draftThirdPartyEnabled = ref(false)
const draftThirdPartyAck = ref(false)

let pollTimer: number | undefined
let watchHandle: WatchHandle | null = null

const QUALITY_OPTIONS = [
  { value: 0, label: '最高（平台最高档）' },
  { value: 2160, label: '4K 上限（≤2160）' },
  { value: 1080, label: '1080p 上限（≤1080）' },
  { value: 720, label: '720p 上限（≤720）' }
] as const

const TEMPLATE_LABELS = { video: '视频', images: '图片', live: '实况' } as const

const busy = computed(() => isBusy(job.value))
const busyAny = busy
const result = computed(() => job.value?.result ?? null)
const imageMedia = computed(() => result.value?.media.filter((item) => item.kind === 'image') ?? [])
const liveNotice = computed(() => liveHint(result.value?.live))
const thirdPartyNotice = computed(() => thirdPartyHint(result.value?.live))
const qualityNoticeText = computed(() => {
  const notice = result.value?.qualityNotice
  if (!notice) return ''
  const label = notice.maxHeight === 2160 ? '4K' : notice.maxHeight === 1080 ? '1080p' : '720p'
  return `没有 ${label} 档位的画质，已返回默认最高画质资源。`
})
const durationText = computed(() => formatDuration(result.value?.durationMs))
const errorActionLabel = computed(() => {
  switch (error.value?.action) {
    case 'open-settings':
      return '去设置'
    case 'open-cookie-settings':
      return '配置 Cookie'
    case 'open-quality-settings':
      return '改画质'
    case 'open-template-settings':
      return '改文件名模板'
    case 'retry':
      return '重新解析'
    default:
      return ''
  }
})
const coverSourceLabel = computed(() => {
  const cover = result.value?.coverDownload
  if (cover?.state === 'failed') return '封面（失败）'
  if (cover?.source === 'origin') return '封面（原图）'
  if (cover?.source === 'frame') return '封面（抽帧）'
  if (cover?.source === 'thumb') return '封面（缩略图）'
  return '封面'
})
const coverRow = computed<MediaItem | null>(() => {
  const value = result.value
  const cover = value?.coverDownload
  if (!value || !cover) return null
  if (!(value.kind === 'video' || value.kind === 'live' || value.live?.detected)) return null
  const resolution = cover.width && cover.height ? `${cover.width}×${cover.height}` : '尺寸未知'
  return {
    index: -1,
    kind: 'image',
    label: resolution,
    fileName: cover.fileName,
    size: cover.size,
    state: cover.state === 'ready' ? 'ready' : 'failed',
    url: cover.url
  }
})
const rows = computed(() =>
  coverRow.value ? [coverRow.value, ...(result.value?.media ?? [])] : (result.value?.media ?? [])
)
const primaryMedia = computed<MediaItem | null>(() => {
  const media = result.value?.media ?? []
  return media.find((item) => item.kind === 'video') ?? media[0] ?? null
})
const metaText = computed(() => {
  const value = result.value
  if (!value) return ''
  const isImages = value.kind === 'images'
  const imageTotal = imageMedia.value.reduce((sum, item) => sum + (item.size ?? 0), 0)
  return formatMetaLine({
    author: value.author,
    durationMs: value.durationMs,
    size: isImages ? imageTotal : primaryMedia.value?.size,
    label: isImages ? undefined : primaryMedia.value?.label,
    count: isImages ? imageMedia.value.length : undefined
  })
})
const fullText = computed(() => {
  const value = result.value
  if (!value) return ''
  const title = value.title?.trim() ?? ''
  const desc = value.desc?.trim() ?? ''
  if (!desc || desc === title) return title
  if (!title || desc.includes(title)) return desc
  return `${title}\n\n${desc}`
})
const canSelect = computed(() => result.value?.kind === 'images' && imageMedia.value.length > 0)
const selectedImages = computed(() =>
  imageMedia.value.filter((item) => selected.value.has(item.index))
)
const defaultDownloads = computed(() => pickDefaultDownloadItems(result.value))
const downloadLabel = computed(() => {
  if (!selecting.value) return '下载'
  return selectedImages.value.length > 0 ? `下载选中 (${selectedImages.value.length})` : '下载选中'
})
const downloadDisabled = computed(() => {
  if (zipBusy.value) return true
  const targets = selecting.value ? selectedImages.value : defaultDownloads.value
  return targets.length === 0 || targets.some((item) => !item.url)
})
function mediaKindText(media: MediaItem) {
  if (media.index === -1) return coverSourceLabel.value
  if (result.value?.kind === 'live' && media.kind === 'video') return '实况'
  if (media.kind === 'video') return '视频'
  if (media.kind === 'audio') return '音频'
  return '图片'
}
const healthTone = computed(() => {
  if (health.value === 'online') return 'is-online'
  if (health.value === 'offline') return 'is-offline'
  return ''
})
const fileNamePreview = computed(() =>
  previewTemplate(
    draftFileNames.value[activeTemplateField.value],
    activeTemplateField.value === 'images' ? '.webp' : '.mp4'
  )
)
const platformHint = computed(() => {
  const platform = detectPlatform(input.value)
  if (!platform || !credentialsLoaded.value) return ''
  if (isCredentialConfigured(platform)) return ''
  if (platform === 'bilibili') {
    return '未配置 B 站 Cookie，匿名最高 720p；配置后可下载 1080p 及以上。'
  }
  if (platform === 'kuaishou') {
    return '普通视频和图文不需要 Cookie；实况动图需要先在浏览器完成验证并配置 Cookie。'
  }
  return '普通视频和图文不需要 Cookie；实况动图的动轨需要配置 Cookie。'
})

function toErrorNotice(cause: unknown, fallback = '解析失败，请稍后重试'): ErrorNotice {
  if (cause instanceof ResolverError) {
    return normalizeError({
      code: cause.code,
      message: cause.message,
      action: cause.action as ErrorAction | undefined,
      retryable: cause.retryable,
      hint: cause.hint
    })
  }
  return normalizeError(null, fallback)
}

async function checkHealth() {
  health.value = 'checking'
  try {
    const data = await api.value.health()
    healthVersion.value = data.version ?? ''
    health.value = data.ok ? 'online' : 'offline'
  } catch {
    health.value = 'offline'
    healthVersion.value = ''
  }
}

async function loadCredentials() {
  try {
    credentialInfo.value = await api.value.credentials()
    credentialsLoaded.value = true
  } catch {
    // 设置面板里静默处理
  }
}

function isCredentialConfigured(platform: 'douyin' | 'kuaishou' | 'bilibili') {
  return credentialInfo.value.some((entry) => entry.platform === platform && entry.configured)
}

async function saveCredential(platform: 'douyin' | 'kuaishou' | 'bilibili', cookie: string) {
  await api.value.saveCredential(platform, cookie)
}

async function deleteCredential(platform: 'douyin' | 'kuaishou' | 'bilibili') {
  const names = { douyin: '抖音', kuaishou: '快手', bilibili: 'B 站' } as const
  try {
    await api.value.deleteCredential(platform)
    credentialStatus.value = `${names[platform]}凭据已删除`
    void credentialSync.forget(platform)
    await loadCredentials()
  } catch {
    credentialStatus.value = '删除凭据失败，请检查服务是否运行'
  }
}

async function loadThirdParty() {
  try {
    const info = await api.value.thirdParty()
    thirdPartyInfo.value = info
    draftThirdPartyEnabled.value = info?.enabled ?? false
    draftThirdPartyAck.value = info?.ack ?? false
  } catch {
    // 静默处理
  }
}

function saveThirdParty() {
  return api.value.saveThirdParty({
    baseUrl: draftThirdPartyUrl.value.trim(),
    apiKey: draftThirdPartyKey.value.trim(),
    enabled: draftThirdPartyEnabled.value,
    ack: draftThirdPartyAck.value
  })
}

async function deleteThirdParty() {
  try {
    await api.value.deleteThirdParty()
    credentialStatus.value = '第三方兜底配置已删除'
    draftThirdPartyUrl.value = ''
    draftThirdPartyKey.value = ''
    draftThirdPartyEnabled.value = false
    draftThirdPartyAck.value = false
    await loadThirdParty()
  } catch {
    credentialStatus.value = '删除第三方配置失败，请检查服务是否运行'
  }
}

function openAccountDialog() {
  auth.clearError()
  accountNotice.value = ''
  syncConfirmDelete.value = false
  accountMode.value = 'login'
  accountPassword.value = ''
  accountInvite.value = ''
  if (!accountEmail.value) accountEmail.value = auth.email
  showDialog(accountDialog.value)
}

function closeAccountDialog() {
  accountDialog.value?.close()
}

async function submitAccount() {
  accountNotice.value = ''
  const email = accountEmail.value.trim()
  const password = accountPassword.value
  const ok =
    accountMode.value === 'login'
      ? await auth.login({ email, password })
      : await auth.register({ email, password, inviteCode: accountInvite.value.trim() })
  if (!ok) return
  accountPassword.value = ''
  accountInvite.value = ''
  accountNotice.value = '已登录，可开启 Cookie 同步'
  if (credentialSync.enabled) void credentialSync.syncNow()
}

async function signOutAccount() {
  await auth.logout()
  credentialSync.disable()
  accountNotice.value = '已退出登录，Cookie 同步已关闭'
}

async function toggleCredentialSync(event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  accountNotice.value = ''
  syncConfirmDelete.value = false
  if (!checked) {
    credentialSync.disable()
    accountNotice.value = '已关闭 Cookie 同步，云端副本仍保留'
    return
  }
  const ok = await credentialSync.enable()
  accountNotice.value = ok ? 'Cookie 同步已开启' : credentialSync.error || '开启同步失败'
  if (ok) {
    await loadCredentials()
    showToast('已从云端取回平台 Cookie')
  }
}

async function pullCloudCookies() {
  accountNotice.value = ''
  await credentialSync.pull()
  accountNotice.value =
    credentialSync.error ||
    (credentialSync.vaultCount > 0 ? '已从云端取回平台 Cookie' : '云端还没有 Cookie')
  await loadCredentials()
}

async function uploadCloudCookies() {
  accountNotice.value = ''
  await credentialSync.pushVault()
  accountNotice.value =
    credentialSync.error ||
    (credentialSync.vaultCount > 0 ? '已上传本机 Cookie' : '本机还没有保存过 Cookie')
}

async function removeCloudCookies() {
  const ok = await credentialSync.deleteCloudCopy()
  syncConfirmDelete.value = false
  accountNotice.value = ok ? '云端 Cookie 副本已删除，同步已关闭' : credentialSync.error
}

function showDialog(dialog: HTMLDialogElement | null) {
  if (dialog && !dialog.open) dialog.showModal()
}

function closeSettings() {
  settingsDialog.value?.close()
}

function closeCookieDialog() {
  cookieDialog.value?.close()
}

function closeThirdPartyDialog() {
  thirdPartyDialog.value?.close()
}

function openFileNameDialog() {
  draftFileNames.value = { ...resolver.fileNameTemplate }
  fileNameError.value = ''
  activeTemplateField.value = 'video'
  showDialog(fileNameDialog.value)
}

function closeFileNameDialog() {
  fileNameDialog.value?.close()
}

function resetFileNames() {
  draftFileNames.value = { ...DEFAULT_FILE_NAME_TEMPLATES }
  fileNameError.value = ''
}

function templateInputFor(field: 'video' | 'images' | 'live') {
  if (field === 'images') return imagesTemplateInput.value
  if (field === 'live') return liveTemplateInput.value
  return videoTemplateInput.value
}

function insertFileNameToken(token: string) {
  const field = activeTemplateField.value
  const input = templateInputFor(field)
  const value = draftFileNames.value[field]
  const start = input?.selectionStart ?? value.length
  const end = input?.selectionEnd ?? value.length
  draftFileNames.value = {
    ...draftFileNames.value,
    [field]: value.slice(0, start) + token + value.slice(end)
  }
  void nextTick(() => {
    input?.focus()
    input?.setSelectionRange(start + token.length, start + token.length)
  })
}

function saveFileNameSettings() {
  for (const field of ['video', 'images', 'live'] as const) {
    const error = templateError(draftFileNames.value[field])
    if (error) {
      activeTemplateField.value = field
      fileNameError.value = `${TEMPLATE_LABELS[field]}：${error}`
      return
    }
  }
  fileNameError.value = ''
  closeFileNameDialog()
}

function openSettings() {
  draftMaxHeight.value = resolver.maxHeight
  draftFileNames.value = { ...resolver.fileNameTemplate }
  draftDouyinCookie.value = ''
  draftKuaishouCookie.value = ''
  draftBilibiliCookie.value = ''
  draftThirdPartyUrl.value = ''
  draftThirdPartyKey.value = ''
  draftThirdPartyEnabled.value = thirdPartyInfo.value?.enabled ?? false
  draftThirdPartyAck.value = thirdPartyInfo.value?.ack ?? false
  draftHistoryDays.value = historyDays.value
  settingsError.value = ''
  credentialStatus.value = ''
  showDialog(settingsDialog.value)
  if (resolver.configured) {
    void loadCredentials()
    void loadThirdParty()
  }
}

function openCookieSettings() {
  openSettings()
  showDialog(cookieDialog.value)
}

async function saveSettings() {
  const invalidField = (['video', 'images', 'live'] as const).find((field) =>
    templateError(draftFileNames.value[field])
  )
  if (invalidField) {
    settingsError.value = `文件名模板格式不正确：${TEMPLATE_LABELS[invalidField]}`
    return
  }

  const douyinCookie = draftDouyinCookie.value.trim()
  const kuaishouCookie = draftKuaishouCookie.value.trim()
  const bilibiliCookie = draftBilibiliCookie.value.trim()
  if (douyinCookie || kuaishouCookie || bilibiliCookie) {
    try {
      if (douyinCookie) await saveCredential('douyin', douyinCookie)
      if (kuaishouCookie) await saveCredential('kuaishou', kuaishouCookie)
      if (bilibiliCookie) await saveCredential('bilibili', bilibiliCookie)
    } catch {
      settingsError.value = '平台凭据保存失败，请检查服务是否运行'
      return
    }
    if (douyinCookie) credentialSync.remember('douyin', douyinCookie)
    if (kuaishouCookie) credentialSync.remember('kuaishou', kuaishouCookie)
    if (bilibiliCookie) credentialSync.remember('bilibili', bilibiliCookie)
    if (credentialSync.enabled) void credentialSync.pushVault()
  }

  const thirdPartyChanged =
    Boolean(draftThirdPartyUrl.value.trim() || draftThirdPartyKey.value.trim()) ||
    draftThirdPartyEnabled.value !== (thirdPartyInfo.value?.enabled ?? false)
  if (thirdPartyChanged) {
    if (draftThirdPartyEnabled.value && !draftThirdPartyAck.value) {
      settingsError.value = '请先确认已知晓分享链接会发送给第三方服务'
      return
    }
    try {
      await saveThirdParty()
    } catch {
      settingsError.value = '第三方兜底配置保存失败，请检查服务是否运行'
      return
    }
  }

  resolver.save({
    baseUrl: resolver.baseUrl,
    token: resolver.token,
    maxHeight: draftMaxHeight.value,
    fileNameTemplate: draftFileNames.value
  })
  historyDays.value = draftHistoryDays.value
  writeHistoryDays(historyDays.value)
  history.value = pruneHistory(history.value, historyDays.value)
  writeHistory(history.value)
  void refreshJobFileNames()
  settingsError.value = ''
  credentialStatus.value =
    douyinCookie || kuaishouCookie || bilibiliCookie ? '平台凭据已保存到本机服务' : ''
  draftDouyinCookie.value = ''
  draftKuaishouCookie.value = ''
  draftBilibiliCookie.value = ''
  draftThirdPartyUrl.value = ''
  draftThirdPartyKey.value = ''
  closeSettings()
  showToast('设置已保存')
  void loadCredentials()
  void loadThirdParty()
  void checkHealth()
}

async function refreshJobFileNames() {
  const current = job.value
  if (!current) return
  try {
    job.value = await api.value.updateFileNames(current.id, resolver.fileNameTemplate)
  } catch {
    // 改名失败不影响设置保存；新模板会在下次解析时生效
  }
}

function stopWatching() {
  watchHandle?.close()
  watchHandle = null
  if (pollTimer !== undefined) {
    window.clearInterval(pollTimer)
    pollTimer = undefined
  }
}

function handleErrorAction() {
  const current = error.value
  if (!current) return
  if (current.action === 'open-settings' || current.action === 'open-quality-settings') {
    openSettings()
    return
  }
  if (current.action === 'open-cookie-settings') {
    openCookieSettings()
    return
  }
  if (current.action === 'open-template-settings') {
    openSettings()
    openFileNameDialog()
    return
  }
  if (current.action === 'retry') {
    void resolve()
  }
}

function forgetRemote(id: string) {
  void api.value.cancelJob(id).catch(() => undefined)
}

function resetJob(removeRemote = true) {
  stopWatching()
  if (job.value && removeRemote) forgetRemote(job.value.id)
  job.value = null
  error.value = null
}

function askReset() {
  pendingReset.value = busy.value ? 'cancel' : 'clear'
  showDialog(confirmDialog.value)
}

function closeConfirmDialog() {
  confirmDialog.value?.close()
}

function confirmReset() {
  confirmDialog.value?.close()
  pendingReset.value = null
  resetJob()
}

function toggleSelecting() {
  if (!canSelect.value) return
  selecting.value = !selecting.value
  selected.value = new Set()
}

function toggleImageSelection(index: number) {
  const next = new Set(selected.value)
  if (next.has(index)) next.delete(index)
  else next.add(index)
  selected.value = next
}

function selectAllImages() {
  selected.value = new Set(imageMedia.value.map((item) => item.index))
}

function clearSelectedImages() {
  selected.value = new Set()
}

function measureTitle() {
  const element = titleRef.value
  titleOverflow.value = Boolean(element && element.scrollHeight > element.clientHeight + 1)
}

function observeTitle() {
  titleObserver?.disconnect()
  titleObserver = null
  if (typeof ResizeObserver === 'undefined' || !titleRef.value) return
  titleObserver = new ResizeObserver(() => measureTitle())
  titleObserver.observe(titleRef.value)
}

function openTitleDialog() {
  copyStatus.value = 'idle'
  showDialog(titleDialog.value)
}

function closeTitleDialog() {
  titleDialog.value?.close()
}

function openPlatformDialog() {
  showDialog(platformDialog.value)
}

function closePlatformDialog() {
  platformDialog.value?.close()
}

function openHistory() {
  history.value = readHistory(historyDays.value)
  historyCoverFailed.value = new Set()
  showDialog(historyDialog.value)
}

function closeHistory() {
  historyDialog.value?.close()
}

function markHistoryCoverFailed(id: string) {
  const next = new Set(historyCoverFailed.value)
  next.add(id)
  historyCoverFailed.value = next
}

function reparseHistory(entry: HistoryEntry) {
  input.value = entry.input
  closeHistory()
  void nextTick(() => inputRef.value?.focus())
}

function deleteHistoryEntry(id: string) {
  history.value = history.value.filter((entry) => entry.id !== id)
  writeHistory(history.value)
}

function askClearHistory() {
  showDialog(historyConfirmDialog.value)
}

function closeHistoryConfirm() {
  historyConfirmDialog.value?.close()
}

function confirmClearHistory() {
  history.value = []
  writeHistory(history.value)
  closeHistoryConfirm()
}

function recordHistory(value: JobResult) {
  const source = submittedInput.value.trim()
  const entry: HistoryEntry = {
    id: historyEntryId(source || value.title),
    input: source || value.title,
    platform: value.platform as HistoryEntry['platform'],
    kind: value.kind,
    title: value.title,
    author: value.author ?? '',
    durationMs: value.durationMs,
    cover: value.cover ? coverSource(value.cover) : undefined,
    files: value.media.map((item) => ({ name: item.fileName, size: item.size })),
    savedAt: Date.now()
  }
  history.value = upsertHistory(history.value, entry, historyDays.value)
  writeHistory(history.value)
}

function historyKindLabel(entry: HistoryEntry) {
  if (entry.kind === 'images') return '图文'
  if (entry.kind === 'live') return '实况'
  return '视频'
}

function historyPlatformLabel(entry: HistoryEntry) {
  if (entry.platform === 'kuaishou') return '快手'
  if (entry.platform === 'bilibili') return 'B 站'
  return '抖音'
}

function historyFileSummary(entry: HistoryEntry) {
  if (entry.files.length === 0) return ''
  const total = entry.files.reduce((sum, file) => sum + (file.size ?? 0), 0)
  return `${entry.files.length} 个文件 · ${formatBytes(total)}`
}

async function copyTitle() {
  const text = fullText.value
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    copyStatus.value = 'copied'
    return
  } catch {
    // 剪贴板不可用时退回 textarea + execCommand
  }

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  try {
    copyStatus.value = document.execCommand('copy') ? 'copied' : 'failed'
  } catch {
    copyStatus.value = 'failed'
  } finally {
    textarea.remove()
  }
}

function showDownloadNotice(text: string) {
  if (noticeTimer !== undefined) window.clearTimeout(noticeTimer)
  downloadNotice.value = text
  noticeTimer = window.setTimeout(() => {
    downloadNotice.value = ''
    noticeTimer = undefined
  }, 4000)
}

function showToast(text: string) {
  if (toastTimer !== undefined) window.clearTimeout(toastTimer)
  toast.value = text
  toastTimer = window.setTimeout(() => {
    toast.value = ''
    toastTimer = undefined
  }, 2200)
}

function showPasteNotice(text: string) {
  if (pasteTimer !== undefined) window.clearTimeout(pasteTimer)
  pasteNotice.value = text
  pasteTimer = window.setTimeout(() => {
    pasteNotice.value = ''
    pasteTimer = undefined
  }, 4000)
}

async function pasteInput() {
  const clipboard = navigator.clipboard
  if (!clipboard || typeof clipboard.readText !== 'function') {
    showPasteNotice('当前浏览器不允许读取剪贴板，请长按输入框粘贴')
    return
  }
  try {
    const text = await clipboard.readText()
    if (!text.trim()) {
      showPasteNotice('剪贴板里没有文字')
      return
    }
    input.value = text.trim()
    error.value = null
    pasteNotice.value = ''
  } catch {
    showPasteNotice('读取剪贴板失败，请长按输入框粘贴')
  }
}

function triggerDownload(item: MediaItem) {
  const url = downloadHref(item)
  const bridge = window.ToolboxNative
  if (bridge?.saveUrl) {
    bridge.saveUrl(url, item.fileName)
    showToast(`保存：${item.fileName}`)
    return
  }
  const link = document.createElement('a')
  link.href = url
  link.download = item.fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
}

async function handleDownload() {
  const targets = selecting.value ? selectedImages.value : defaultDownloads.value
  if (targets.length === 0 || targets.some((item) => !item.url)) return

  if (targets.length > 1 && targets.every((item) => item.kind === 'image')) {
    zipBusy.value = true
    try {
      const blob = await buildImagesZip(targets, (item) => downloadHref(item))
      const fileName = zipFileName(
        result.value?.archiveBase || result.value?.title || '',
        selecting.value
      )
      if (await saveBlobNative(blob, fileName)) {
        showDownloadNotice(`已保存 ${fileName}`)
      } else {
        const href = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = href
        link.download = fileName
        document.body.appendChild(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(href), 10_000)
        showDownloadNotice(`已打包 ${targets.length} 张图片`)
      }
    } catch {
      showDownloadNotice('图片打包失败，请重试')
    } finally {
      zipBusy.value = false
    }
    return
  }

  for (const [index, item] of targets.entries()) {
    if (index > 0) await new Promise((resolve) => window.setTimeout(resolve, 350))
    triggerDownload(item)
  }
  if (targets.length > 1) showDownloadNotice(`已开始下载 ${targets.length} 个文件`)
}

function applyJobUpdate(data: ResolveJob) {
  job.value = data
  if (data.status === 'failed') {
    error.value = normalizeError(data.error)
    stopWatching()
    return
  }
  if (['ready', 'canceled'].includes(data.status)) {
    if (data.status === 'canceled') error.value = normalizeError(data.error)
    stopWatching()
  }
}

function startFallbackPolling(id: string) {
  watchHandle?.close()
  watchHandle = null
  if (pollTimer !== undefined) return

  const tick = async () => {
    try {
      applyJobUpdate(await api.value.job(id))
    } catch (cause) {
      if (cause instanceof ResolverError) {
        if (cause.code === 'UNAUTHORIZED') {
          stopWatching()
          error.value = toErrorNotice(cause)
          openSettings()
          return
        }
        if (cause.code === 'NOT_FOUND') {
          stopWatching()
          job.value = null
          error.value = toErrorNotice(cause)
          return
        }
      }
      // 单次轮询失败不立刻终止，下一次继续
    }
  }

  void tick()
  pollTimer = window.setInterval(tick, 2000)
}

function startWatching(id: string) {
  stopWatching()
  let fallbackStarted = false
  const fallback = () => {
    if (fallbackStarted) return
    fallbackStarted = true
    startFallbackPolling(id)
  }

  watchHandle = api.value.watchJob(id, {
    onJob: applyJobUpdate,
    onRemoved: () => {
      job.value = null
      error.value = normalizeError({ code: 'NOT_FOUND', message: '任务已过期或被清理，请重新解析' })
      stopWatching()
    },
    onError: (streamError) => {
      watchHandle = null
      if (streamError.status === 401) {
        stopWatching()
        error.value = normalizeError({
          code: 'UNAUTHORIZED',
          message: 'Token 不正确，请在设置里重新填写'
        })
        openSettings()
        return
      }
      if (streamError.status === 404) {
        stopWatching()
        job.value = null
        error.value = normalizeError({ code: 'NOT_FOUND', message: '任务或文件已过期，请重新解析' })
        return
      }
      fallback()
    },
    onEnd: () => {
      watchHandle = null
      if (job.value && ['ready', 'failed', 'canceled'].includes(job.value.status)) return
      fallback()
    }
  })
}

async function resolve() {
  if (!resolver.configured) {
    openSettings()
    return
  }

  const text = input.value.trim()
  if (!text || busyAny.value) return
  submittedInput.value = text

  if (job.value) resetJob()
  error.value = null
  health.value = 'online'

  try {
    const created = await api.value.resolve({
      text,
      ...(resolver.maxHeight ? { maxHeight: resolver.maxHeight } : {}),
      fileNameTemplate: resolver.fileNameTemplate
    })
    job.value = created
    startWatching(created.id)
  } catch (cause) {
    error.value = toErrorNotice(cause)
    if (cause instanceof ResolverError && cause.code === 'UNAUTHORIZED') openSettings()
    if (error.value.code === 'NETWORK') health.value = 'offline'
  }
}

function downloadHref(media: MediaItem) {
  // WebView 的 DownloadListener 拿不到 <a download>，把服务端已生成的名字带在 URL 上。
  return api.value.mediaUrl(media.url, media.fileName)
}

function coverSource(url: string | undefined) {
  if (!url) return ''
  return /^(?:https?:|data:|blob:)/i.test(url) ? url : api.value.mediaUrl(url)
}

watch(result, async (value) => {
  if (value && job.value?.status === 'ready') recordHistory(value)
  selecting.value = false
  selected.value = new Set()
  downloadNotice.value = ''
  await nextTick()
  observeTitle()
  measureTitle()
})

onMounted(() => {
  void auth.init()
  void credentialSync.init()
  history.value = readHistory(historyDays.value)
  writeHistory(history.value)
  if (resolver.configured) {
    void checkHealth()
    void loadCredentials()
  } else {
    openSettings()
  }
})

onBeforeUnmount(() => {
  stopWatching()
  titleObserver?.disconnect()
  if (noticeTimer !== undefined) window.clearTimeout(noticeTimer)
  if (pasteTimer !== undefined) window.clearTimeout(pasteTimer)
  if (toastTimer !== undefined) window.clearTimeout(toastTimer)
  if (job.value) forgetRemote(job.value.id)
})
</script>

<template>
  <section class="tool">
    <div class="tool-head">
      <div class="tool-title">
        <div class="tool-heading">
          <h1>视频解析</h1>
          <div class="tool-heading-actions">
            <button class="btn btn-sm" type="button" @click="openHistory">
              <HistoryIcon :size="14" aria-hidden="true" />
              历史
            </button>
            <button
              class="media-help-btn"
              type="button"
              aria-haspopup="dialog"
              aria-label="查看支持的平台"
              @click="openPlatformDialog"
            >
              ?
            </button>
          </div>
        </div>
        <p>粘贴抖音、快手或 B 站分享文案，由 App 内置解析服务下载、合流和抽音频。</p>
      </div>
    </div>

    <div class="media-service" :class="healthTone">
      <component
        :is="health === 'online' ? Wifi : health === 'offline' ? WifiOff : Loader2"
        :size="15"
        :class="{ spin: health === 'checking' }"
        aria-hidden="true"
      />
      <span v-if="health === 'online'"
        >解析服务已连接{{ healthVersion ? ` · v${healthVersion}` : '' }}</span
      >
      <span v-else-if="health === 'checking'">正在检查解析服务…</span>
      <span v-else-if="health === 'offline'">解析服务未启动</span>
      <span v-else>解析服务状态未知</span>
      <div class="media-service-actions">
        <button class="btn btn-sm" type="button" @click="openSettings">
          <Settings2 :size="15" aria-hidden="true" />
          设置
        </button>
        <button class="btn btn-sm" type="button" @click="checkHealth">
          <RefreshCw :size="15" aria-hidden="true" :class="{ spin: health === 'checking' }" />
          检查
        </button>
      </div>
    </div>

    <p v-if="health === 'offline'" class="media-command">
      内置解析服务没有响应，请重启 App 后再试。
    </p>

    <p class="media-mode-hint">
      完整功能：文件经本机服务下载，支持 1080P 合流、实况动图、抽音频和文件名模板。
    </p>

    <dialog ref="settingsDialog" class="media-dialog" aria-labelledby="resolver-form-title">
      <form class="media-dialog-form" @submit.prevent="saveSettings">
        <div class="dialog-head">
          <h2 id="resolver-form-title">
            <Settings2 :size="16" aria-hidden="true" />
            解析服务
          </h2>
          <button class="dialog-close" type="button" aria-label="关闭设置" @click="closeSettings">
            <X :size="18" aria-hidden="true" />
          </button>
        </div>

        <div class="dialog-body">
          <div class="media-form">
            <label class="media-field" for="quality-max">
              <span>画质上限</span>
              <select
                id="quality-max"
                v-model.number="draftMaxHeight"
                name="maxHeight"
                aria-label="画质上限"
              >
                <option v-for="option in QUALITY_OPTIONS" :key="option.value" :value="option.value">
                  {{ option.label }}
                </option>
              </select>
            </label>
            <label class="media-field" for="history-days">
              <span>下载历史保留</span>
              <select
                id="history-days"
                v-model.number="draftHistoryDays"
                name="historyDays"
                aria-label="下载历史保留时间"
              >
                <option
                  v-for="option in HISTORY_DAY_OPTIONS"
                  :key="option.days"
                  :value="option.days"
                >
                  {{ option.label }}
                </option>
              </select>
            </label>
          </div>

          <p id="resolver-help" class="media-hint">
            画质上限只影响主视频，改后需要重新解析；4K 需要 B 站 Cookie 和账号权限，抖音最高为 1080p
            档。服务地址和 Token 由 App 自动配置，不需要手动填写。
          </p>

          <div class="media-subsettings">
            <div class="media-subsettings-group">
              <button class="btn btn-sm" type="button" @click="showDialog(cookieDialog)">
                <KeyRound :size="15" aria-hidden="true" />
                Cookie 配置
              </button>
              <button class="media-help-btn" type="button" popovertarget="cookie-help">
                <span aria-hidden="true">?</span>
                <span class="visually-hidden">Cookie 配置说明</span>
              </button>
            </div>
            <div class="media-subsettings-group">
              <button class="btn btn-sm" type="button" @click="showDialog(thirdPartyDialog)">
                <Plug :size="15" aria-hidden="true" />
                第三方 API
              </button>
              <button class="media-help-btn" type="button" popovertarget="third-party-help">
                <span aria-hidden="true">?</span>
                <span class="visually-hidden">第三方 API 说明</span>
              </button>
            </div>
            <div class="media-subsettings-group">
              <button class="btn btn-sm" type="button" @click="openFileNameDialog">
                <FileText :size="15" aria-hidden="true" />
                文件名模板
              </button>
            </div>
            <div class="media-subsettings-group">
              <button class="btn btn-sm" type="button" @click="openAccountDialog">
                <UserRound :size="15" aria-hidden="true" />
                账号与同步
              </button>
            </div>
          </div>

          <div id="cookie-help" popover class="media-help-popover" role="note">
            <p>
              平台凭据（可选）：抖音 / 快手用于实况动图，B 站用于
              1080p；只保存在本机服务，不会回传页面。
            </p>
            <p>
              电脑：登录抖音 / 快手网页 → 按 F12 → Network → 刷新后点第一个请求 → Headers 里复制
              <code>Cookie</code> 请求头的值。
            </p>
            <p>
              手机：用 Kiwi Browser 登录并装 Cookie-Editor 扩展，导出「Header
              String」；快手需先在浏览器手动通过验证。 抖音 Cookie 必须包含 <code>UIFID</code>；B 站
              Cookie 需包含 <code>SESSDATA</code>，没有也能解析，但视频最高 720p。Cookie
              不要发给别人或第三方网站。
            </p>
          </div>

          <div id="third-party-help" popover class="media-help-popover" role="note">
            <p>
              第三方 API
              兜底（可选，默认关闭）：仅本地拿不到动轨时使用，会把分享链接发给你填写的服务。
            </p>
          </div>

          <p v-if="settingsError" id="resolver-error" class="media-form-error" role="alert">
            {{ settingsError }}
          </p>
        </div>

        <div class="dialog-foot">
          <button class="btn" type="button" @click="closeSettings">取消</button>
          <button class="btn btn-primary" type="submit">保存设置</button>
        </div>
      </form>
    </dialog>

    <dialog ref="accountDialog" class="media-dialog" aria-labelledby="account-dialog-title">
      <div class="dialog-head">
        <h2 id="account-dialog-title">
          <UserRound :size="16" aria-hidden="true" />
          账号与同步
        </h2>
        <button
          class="dialog-close"
          type="button"
          aria-label="关闭账号与同步"
          @click="closeAccountDialog"
        >
          <X :size="18" aria-hidden="true" />
        </button>
      </div>

      <div class="dialog-body">
        <template v-if="!auth.signedIn">
          <form class="media-account-form" @submit.prevent="submitAccount">
            <p class="media-hint">
              账号只用于把平台 Cookie 加密同步到云端；本机解析和下载不需要登录。注册需要邀请码。
            </p>

            <div class="media-account-tabs" role="tablist" aria-label="登录或注册">
              <button
                type="button"
                role="tab"
                :aria-selected="accountMode === 'login'"
                :class="{ 'is-active': accountMode === 'login' }"
                @click="accountMode = 'login'"
              >
                登录
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="accountMode === 'register'"
                :class="{ 'is-active': accountMode === 'register' }"
                @click="accountMode = 'register'"
              >
                注册
              </button>
            </div>

            <label class="media-field" for="account-email">
              <span>邮箱</span>
              <input
                id="account-email"
                v-model.trim="accountEmail"
                type="email"
                autocomplete="email"
                maxlength="254"
                required
              />
            </label>
            <label class="media-field" for="account-password">
              <span>密码</span>
              <input
                id="account-password"
                v-model="accountPassword"
                type="password"
                :autocomplete="accountMode === 'login' ? 'current-password' : 'new-password'"
                minlength="8"
                maxlength="200"
                required
                @keydown.enter.prevent="submitAccount"
              />
            </label>
            <label v-if="accountMode === 'register'" class="media-field" for="account-invite">
              <span>邀请码</span>
              <input
                id="account-invite"
                v-model.trim="accountInvite"
                type="text"
                maxlength="200"
                required
                @keydown.enter.prevent="submitAccount"
              />
            </label>

            <p v-if="auth.error" class="media-form-error" role="alert">{{ auth.error }}</p>

            <div class="media-form-actions">
              <button class="btn btn-primary" type="submit" :disabled="auth.busy">
                {{ auth.busy ? '请稍候…' : accountMode === 'login' ? '登录' : '注册并登录' }}
              </button>
            </div>
          </form>
        </template>

        <template v-else>
          <p class="media-account-current">
            当前账号：<strong>{{ auth.email }}</strong>
          </p>
          <div class="media-account-actions">
            <button class="btn btn-sm" type="button" :disabled="auth.busy" @click="signOutAccount">
              <LogOut :size="15" aria-hidden="true" />
              退出登录
            </button>
          </div>

          <div class="media-account-sync">
            <label class="media-switch">
              <input
                type="checkbox"
                :checked="credentialSync.enabled"
                :disabled="credentialSync.syncing"
                @change="toggleCredentialSync"
              />
              <span>允许把平台 Cookie 同步到云端</span>
            </label>
            <p class="media-hint">
              开启后，抖音 / 快手 / B 站 Cookie
              加密保存在云端，换设备登录同一账号可一键取回；删除云端副本后同步随之关闭。本机解析仍使用内置服务。
            </p>
            <p class="media-account-state" :class="`is-${credentialSync.status}`" role="status">
              {{ credentialSync.statusText }}
            </p>
            <p v-if="credentialSync.error" class="media-form-error" role="alert">
              {{ credentialSync.error }}
            </p>
            <div class="media-form-actions">
              <button
                class="btn btn-sm"
                type="button"
                :disabled="credentialSync.syncing"
                @click="pullCloudCookies"
              >
                <Cloud :size="15" aria-hidden="true" />
                从云端获取
              </button>
              <button
                class="btn btn-sm"
                type="button"
                :disabled="credentialSync.syncing"
                @click="uploadCloudCookies"
              >
                上传本机 Cookie
              </button>
              <template v-if="!syncConfirmDelete">
                <button
                  class="btn btn-sm btn-danger"
                  type="button"
                  @click="syncConfirmDelete = true"
                >
                  删除云端副本
                </button>
              </template>
              <template v-else>
                <button class="btn btn-sm btn-danger" type="button" @click="removeCloudCookies">
                  确认删除
                </button>
                <button class="btn btn-sm" type="button" @click="syncConfirmDelete = false">
                  取消
                </button>
              </template>
            </div>
          </div>
        </template>

        <p v-if="accountNotice" class="media-account-notice" role="status">{{ accountNotice }}</p>
      </div>

      <div class="dialog-foot">
        <button class="btn" type="button" @click="closeAccountDialog">关闭</button>
      </div>
    </dialog>

    <dialog ref="cookieDialog" class="media-dialog" aria-labelledby="cookie-dialog-title">
      <div class="dialog-head">
        <h2 id="cookie-dialog-title">Cookie 配置</h2>
        <button
          class="dialog-close"
          type="button"
          aria-label="关闭 Cookie 配置"
          @click="closeCookieDialog"
        >
          <X :size="18" aria-hidden="true" />
        </button>
      </div>
      <div class="dialog-body">
        <div class="media-form">
          <label class="media-field" for="douyin-cookie">
            <span>抖音 Cookie <em v-if="isCredentialConfigured('douyin')">（已配置）</em></span>
            <input
              id="douyin-cookie"
              v-model="draftDouyinCookie"
              name="douyinCookie"
              type="password"
              autocomplete="off"
              spellcheck="false"
              aria-label="抖音 Cookie"
              placeholder="已配置则留空；粘贴浏览器里的完整 Cookie"
            />
          </label>
          <label class="media-field" for="kuaishou-cookie">
            <span>快手 Cookie <em v-if="isCredentialConfigured('kuaishou')">（已配置）</em></span>
            <input
              id="kuaishou-cookie"
              v-model="draftKuaishouCookie"
              name="kuaishouCookie"
              type="password"
              autocomplete="off"
              spellcheck="false"
              aria-label="快手 Cookie"
              placeholder="已配置则留空；粘贴浏览器里的完整 Cookie"
            />
          </label>
          <label class="media-field" for="bilibili-cookie">
            <span>B 站 Cookie <em v-if="isCredentialConfigured('bilibili')">（已配置）</em></span>
            <input
              id="bilibili-cookie"
              v-model="draftBilibiliCookie"
              name="bilibiliCookie"
              type="password"
              autocomplete="off"
              spellcheck="false"
              aria-label="B 站 Cookie"
              placeholder="可选；配置后可用 1080p，需包含 SESSDATA"
            />
          </label>
        </div>
        <p v-if="credentialStatus" class="media-hint" role="status">{{ credentialStatus }}</p>
        <div class="media-form-actions">
          <button
            v-if="isCredentialConfigured('douyin')"
            class="btn btn-ghost btn-sm"
            type="button"
            @click="deleteCredential('douyin')"
          >
            清除抖音凭据
          </button>
          <button
            v-if="isCredentialConfigured('kuaishou')"
            class="btn btn-ghost btn-sm"
            type="button"
            @click="deleteCredential('kuaishou')"
          >
            清除快手凭据
          </button>
          <button
            v-if="isCredentialConfigured('bilibili')"
            class="btn btn-ghost btn-sm"
            type="button"
            @click="deleteCredential('bilibili')"
          >
            清除 B 站凭据
          </button>
        </div>
        <p class="media-hint">修改后回到上一层点「保存设置」生效。</p>
      </div>
      <div class="dialog-foot">
        <button class="btn btn-primary" type="button" @click="closeCookieDialog">完成</button>
      </div>
    </dialog>

    <dialog ref="thirdPartyDialog" class="media-dialog" aria-labelledby="third-party-dialog-title">
      <div class="dialog-head">
        <h2 id="third-party-dialog-title">第三方 API</h2>
        <button
          class="dialog-close"
          type="button"
          aria-label="关闭第三方 API 配置"
          @click="closeThirdPartyDialog"
        >
          <X :size="18" aria-hidden="true" />
        </button>
      </div>
      <div class="dialog-body">
        <div class="media-form">
          <label class="media-field" for="third-party-url">
            <span>API 地址 <em v-if="thirdPartyInfo?.configured">（已配置）</em></span>
            <input
              id="third-party-url"
              v-model="draftThirdPartyUrl"
              name="thirdPartyUrl"
              type="text"
              inputmode="url"
              autocomplete="off"
              spellcheck="false"
              aria-label="第三方 API 地址"
              placeholder="留空则保持当前地址，例如 https://api.example.com/parse"
            />
          </label>
          <label class="media-field" for="third-party-key">
            <span>API 密钥</span>
            <input
              id="third-party-key"
              v-model="draftThirdPartyKey"
              name="thirdPartyKey"
              type="password"
              autocomplete="off"
              spellcheck="false"
              aria-label="第三方 API 密钥"
              placeholder="留空则保持当前密钥"
            />
          </label>
        </div>
        <div class="media-form-actions">
          <label class="media-check" for="third-party-enabled">
            <input
              id="third-party-enabled"
              v-model="draftThirdPartyEnabled"
              type="checkbox"
              aria-label="启用第三方兜底"
            />
            启用第三方兜底
          </label>
          <label class="media-check" for="third-party-ack">
            <input
              id="third-party-ack"
              v-model="draftThirdPartyAck"
              type="checkbox"
              aria-label="已知晓隐私风险"
            />
            我已知晓链接会发送给我配置的第三方服务
          </label>
          <button
            v-if="thirdPartyInfo?.configured"
            class="btn btn-ghost btn-sm"
            type="button"
            @click="deleteThirdParty"
          >
            清除第三方配置
          </button>
        </div>
        <p v-if="credentialStatus" class="media-hint" role="status">{{ credentialStatus }}</p>
        <p class="media-hint">修改后回到上一层点「保存设置」生效。</p>
      </div>
      <div class="dialog-foot">
        <button class="btn btn-primary" type="button" @click="closeThirdPartyDialog">完成</button>
      </div>
    </dialog>

    <dialog ref="fileNameDialog" class="media-dialog" aria-labelledby="file-name-dialog-title">
      <div class="dialog-head">
        <h2 id="file-name-dialog-title">文件名模板</h2>
        <button
          class="dialog-close"
          type="button"
          aria-label="关闭文件名模板"
          @click="closeFileNameDialog"
        >
          <X :size="18" aria-hidden="true" />
        </button>
      </div>
      <div class="dialog-body">
        <p class="media-template-hint">
          点击字段插入到当前输入框；标题过长会自动截断，避免超过文件名长度限制。封面基础名固定为「平台_作者_标题_发布日期」，音频跟随视频模板。完成后回到设置点「保存设置」生效。
        </p>
        <div class="media-template-fields">
          <button
            v-for="option in FILE_NAME_FIELD_OPTIONS"
            :key="option.token"
            class="media-template-chip"
            type="button"
            @click="insertFileNameToken(option.token)"
          >
            {{ option.label }}
          </button>
        </div>
        <div class="media-template-inputs">
          <label class="media-field" for="template-video">
            <span>视频模板</span>
            <textarea
              id="template-video"
              ref="videoTemplateInput"
              v-model="draftFileNames.video"
              class="media-template-input"
              :class="{ 'is-active': activeTemplateField === 'video' }"
              rows="2"
              spellcheck="false"
              @focus="activeTemplateField = 'video'"
            ></textarea>
          </label>
          <label class="media-field" for="template-images">
            <span>图片模板</span>
            <textarea
              id="template-images"
              ref="imagesTemplateInput"
              v-model="draftFileNames.images"
              class="media-template-input"
              :class="{ 'is-active': activeTemplateField === 'images' }"
              rows="2"
              spellcheck="false"
              @focus="activeTemplateField = 'images'"
            ></textarea>
          </label>
          <label class="media-field" for="template-live">
            <span>实况 / 动图模板</span>
            <textarea
              id="template-live"
              ref="liveTemplateInput"
              v-model="draftFileNames.live"
              class="media-template-input"
              :class="{ 'is-active': activeTemplateField === 'live' }"
              rows="2"
              spellcheck="false"
              @focus="activeTemplateField = 'live'"
            ></textarea>
          </label>
        </div>
        <p class="media-template-preview">
          预览：<code>{{ fileNamePreview }}</code>
        </p>
        <p v-if="fileNameError" class="media-form-error" role="alert">{{ fileNameError }}</p>
      </div>
      <div class="dialog-foot">
        <button class="btn" type="button" @click="resetFileNames">恢复默认</button>
        <button class="btn" type="button" @click="closeFileNameDialog">取消</button>
        <button class="btn btn-primary" type="button" @click="saveFileNameSettings">完成</button>
      </div>
    </dialog>

    <dialog
      ref="confirmDialog"
      class="media-dialog media-confirm"
      aria-labelledby="confirm-dialog-title"
    >
      <div class="dialog-head">
        <h2 id="confirm-dialog-title">
          {{ pendingReset === 'cancel' ? '取消当前解析？' : '清空解析结果？' }}
        </h2>
        <button
          class="dialog-close"
          type="button"
          aria-label="关闭确认弹窗"
          @click="closeConfirmDialog"
        >
          <X :size="18" aria-hidden="true" />
        </button>
      </div>
      <div class="dialog-body">
        <p v-if="pendingReset === 'cancel'">
          正在解析或下载的任务会停止，已生成的临时文件会从本机服务删除。
        </p>
        <p v-else>已下载的文件会从本机服务删除，需要重新解析才能再次下载。</p>
      </div>
      <div class="dialog-foot">
        <button class="btn" type="button" @click="closeConfirmDialog">返回</button>
        <button class="btn btn-danger" type="button" @click="confirmReset">
          {{ pendingReset === 'cancel' ? '确认取消' : '确认清空' }}
        </button>
      </div>
    </dialog>

    <dialog ref="titleDialog" class="media-dialog" aria-labelledby="title-dialog-heading">
      <div class="dialog-head">
        <h2 id="title-dialog-heading">完整文案</h2>
        <button
          class="dialog-close"
          type="button"
          aria-label="关闭完整文案"
          @click="closeTitleDialog"
        >
          <X :size="18" aria-hidden="true" />
        </button>
      </div>
      <div class="dialog-body">
        <p class="media-title-full">{{ fullText }}</p>
        <p v-if="copyStatus === 'copied'" class="media-copy-status" role="status">已复制</p>
        <p v-else-if="copyStatus === 'failed'" class="media-copy-status is-error" role="alert">
          复制失败，请手动选择文字复制。
        </p>
      </div>
      <div class="dialog-foot">
        <button class="btn" type="button" @click="closeTitleDialog">关闭</button>
        <button class="btn btn-primary" type="button" @click="copyTitle">
          <Copy :size="15" aria-hidden="true" />
          复制文案
        </button>
      </div>
    </dialog>

    <dialog ref="platformDialog" class="media-dialog" aria-labelledby="platform-dialog-heading">
      <div class="dialog-head">
        <h2 id="platform-dialog-heading">支持的平台</h2>
        <button
          class="dialog-close"
          type="button"
          aria-label="关闭支持平台"
          @click="closePlatformDialog"
        >
          <X :size="18" aria-hidden="true" />
        </button>
      </div>
      <div class="dialog-body">
        <ul class="media-platforms media-platforms-dialog">
          <li>
            <Clapperboard :size="13" aria-hidden="true" />
            <strong>抖音</strong>
            <span>视频 · 图文 · 实况</span>
          </li>
          <li>
            <Music2 :size="13" aria-hidden="true" />
            <strong>快手</strong>
            <span>视频 · 图文 · 实况</span>
          </li>
          <li>
            <Tv :size="13" aria-hidden="true" />
            <strong>B 站</strong>
            <span>视频 · 图文 · 1080p 需 Cookie</span>
          </li>
        </ul>
        <p class="media-platform-note">
          实况动图需要配置对应平台的 Cookie；B 站未配置 Cookie 时最高 720p，配置含 SESSDATA 的
          Cookie 后可下载 1080p。解析和下载都只经过本机服务。
        </p>
      </div>
      <div class="dialog-foot">
        <button class="btn" type="button" @click="closePlatformDialog">关闭</button>
      </div>
    </dialog>

    <dialog ref="historyDialog" class="media-dialog" aria-labelledby="history-dialog-heading">
      <div class="dialog-head">
        <h2 id="history-dialog-heading">下载历史</h2>
        <button class="dialog-close" type="button" aria-label="关闭下载历史" @click="closeHistory">
          <X :size="18" aria-hidden="true" />
        </button>
      </div>
      <div class="dialog-body">
        <ul v-if="history.length > 0" class="history-list">
          <li v-for="entry in history" :key="entry.id" class="history-row">
            <div class="history-cover">
              <img
                v-if="entry.cover && !historyCoverFailed.has(entry.id)"
                :src="entry.cover"
                alt=""
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
                @error="markHistoryCoverFailed(entry.id)"
              />
              <span v-else class="history-cover-fallback">
                {{ entry.cover ? '封面过期' : '无封面' }}
              </span>
            </div>
            <div class="history-info">
              <p class="history-title">{{ entry.title }}</p>
              <p class="history-meta">
                {{ historyPlatformLabel(entry) }} · {{ historyKindLabel(entry) }} ·
                {{ formatHistoryTime(entry.savedAt) }}
              </p>
              <p v-if="entry.author || historyFileSummary(entry)" class="history-meta">
                {{ entry.author ? `@${entry.author}` : '' }}
                {{ entry.author && historyFileSummary(entry) ? ' · ' : '' }}
                {{ historyFileSummary(entry) }}
              </p>
            </div>
            <div class="history-actions">
              <button class="btn btn-sm" type="button" @click="reparseHistory(entry)">
                <RotateCcw :size="13" aria-hidden="true" />
                重新解析
              </button>
              <button
                class="history-delete"
                type="button"
                :aria-label="`删除历史：${entry.title}`"
                @click="deleteHistoryEntry(entry.id)"
              >
                <Trash2 :size="15" aria-hidden="true" />
              </button>
            </div>
          </li>
        </ul>
        <p v-else class="history-empty">还没有记录，解析成功后会自动保存。</p>
        <p class="history-note">
          只保存在本机浏览器，包含分享文案和封面链接；保留{{
            historyDaysLabel(historyDays)
          }}。封面链接失效时显示「封面过期」。
        </p>
      </div>
      <div class="dialog-foot history-foot">
        <button
          v-if="history.length > 0"
          class="btn btn-danger"
          type="button"
          @click="askClearHistory"
        >
          清空历史
        </button>
        <button class="btn" type="button" @click="closeHistory">关闭</button>
      </div>
    </dialog>

    <dialog
      ref="historyConfirmDialog"
      class="media-dialog media-confirm"
      aria-labelledby="history-confirm-title"
    >
      <div class="dialog-head">
        <h2 id="history-confirm-title">清空下载历史？</h2>
        <button
          class="dialog-close"
          type="button"
          aria-label="关闭清空历史弹窗"
          @click="closeHistoryConfirm"
        >
          <X :size="18" aria-hidden="true" />
        </button>
      </div>
      <div class="dialog-body">
        <p>本机浏览器里保存的解析记录会全部删除，封面链接和分享文案一并清除。</p>
      </div>
      <div class="dialog-foot">
        <button class="btn" type="button" @click="closeHistoryConfirm">返回</button>
        <button class="btn btn-danger" type="button" @click="confirmClearHistory">确认清空</button>
      </div>
    </dialog>

    <form class="media-parse" aria-labelledby="media-parse-title" @submit.prevent="resolve">
      <div class="panel">
        <div class="panel-head">
          <span id="media-parse-title" class="panel-title">
            <Link2 :size="16" />
            分享文案
          </span>
          <div class="panel-tools">
            <button class="btn btn-ghost btn-sm" type="button" @click="pasteInput">
              <ClipboardPaste :size="15" aria-hidden="true" />
              粘贴
            </button>
            <button v-if="input" class="btn btn-ghost btn-sm" type="button" @click="input = ''">
              清空输入
            </button>
          </div>
        </div>

        <textarea
          ref="inputRef"
          v-model="input"
          class="code-area media-input"
          name="share"
          spellcheck="false"
          autocapitalize="off"
          autocomplete="off"
          autocorrect="off"
          aria-label="分享文案"
          placeholder="粘贴抖音、快手或 B 站分享文案或链接，例如：&#10;3.14 复制打开抖音，看看【…】 https://v.douyin.com/xxxx/ 复制此链接…&#10;或：陪伴是最长情的告白 https://v.kuaishou.com/xxxxx 复制此链接…&#10;或：【视频标题-哔哩哔哩】 https://b23.tv/xxxxx"
        />

        <p v-if="pasteNotice" class="media-hint media-paste-notice" role="status">
          {{ pasteNotice }}
        </p>

        <div class="panel-foot">
          <span>{{ input.length }} 字符</span>
          <span class="hint">自动识别短链、长链和图文</span>
        </div>
      </div>

      <div v-if="platformHint" class="media-platform-hint">
        <Info :size="15" aria-hidden="true" />
        <p>{{ platformHint }}</p>
        <button class="btn btn-sm" type="button" @click="openCookieSettings">去设置</button>
      </div>

      <div class="media-actions">
        <button class="btn btn-primary" type="submit" :disabled="busyAny || !input.trim()">
          <component :is="busyAny ? Loader2 : Sparkles" :size="17" :class="{ spin: busyAny }" />
          {{ busyAny ? '解析中…' : '解析' }}
        </button>
        <button v-if="job" class="btn btn-ghost" type="button" @click="askReset">
          <component :is="busy ? X : Trash2" :size="16" aria-hidden="true" />
          {{ busy ? '取消解析' : '清空结果' }}
        </button>
      </div>
    </form>

    <div v-if="job && busy" class="media-progress-wrap">
      <div class="media-progress-head">
        <p role="status" aria-live="polite">{{ describeJob(job) }}</p>
        <span v-if="job.status === 'downloading'" class="media-progress-num">
          {{ job.progress }}%
        </span>
      </div>
      <progress
        class="media-progress"
        max="100"
        :value="job.status === 'downloading' ? job.progress : undefined"
        aria-label="解析进度"
      ></progress>
    </div>

    <div v-if="error" class="media-error" role="alert">
      <AlertCircle :size="16" aria-hidden="true" />
      <div class="media-error-body">
        <p class="media-error-message">{{ error.message }}</p>
        <p v-if="error.hint" class="media-error-hint">{{ error.hint }}</p>
        <div v-if="errorActionLabel" class="media-error-actions">
          <button
            class="btn btn-sm"
            type="button"
            :disabled="error.action === 'retry' && busy"
            @click="handleErrorAction"
          >
            {{ errorActionLabel }}
          </button>
        </div>
      </div>
    </div>

    <article v-if="result" class="panel media-result">
      <div class="media-summary">
        <div v-if="result.cover" class="media-cover">
          <img
            :src="coverSource(result.cover)"
            alt=""
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
          />
          <span v-if="durationText" class="media-cover-duration" aria-hidden="true">
            {{ durationText }}
          </span>
        </div>
        <div class="media-info">
          <div class="media-info-top">
            <span class="media-badge">
              <Clapperboard :size="13" aria-hidden="true" />
              {{ result.kind === 'images' ? '图文' : result.kind === 'live' ? '实况' : '视频' }}
            </span>
            <div class="media-summary-actions">
              <button
                v-if="canSelect"
                class="btn btn-sm"
                type="button"
                :aria-pressed="selecting"
                @click="toggleSelecting"
              >
                {{ selecting ? '取消选择' : '选择' }}
              </button>
              <button
                class="btn btn-primary btn-sm"
                type="button"
                :disabled="downloadDisabled"
                @click="handleDownload"
              >
                <Loader2 v-if="zipBusy" :size="14" class="spin" aria-hidden="true" />
                <Download v-else :size="14" aria-hidden="true" />
                {{ zipBusy ? '打包中…' : downloadLabel }}
              </button>
            </div>
          </div>
          <h2 ref="titleRef" class="media-title">{{ result.title }}</h2>
          <div class="media-info-foot">
            <p class="media-meta">{{ metaText }}</p>
            <button
              v-if="titleOverflow"
              class="media-expand"
              type="button"
              @click="openTitleDialog"
            >
              展开
            </button>
          </div>
        </div>
      </div>

      <p v-if="downloadNotice" class="media-hint media-download-notice" role="status">
        {{ downloadNotice }}
      </p>

      <div v-if="liveNotice" class="media-hint media-live-notice" role="status">
        <Sparkles :size="14" aria-hidden="true" />
        <span>{{ liveNotice }}</span>
        <button
          v-if="result?.live?.reason && result.live.reason !== 'MOTION_NOT_FOUND'"
          class="btn btn-sm"
          type="button"
          @click="openCookieSettings"
        >
          去配置 Cookie
        </button>
      </div>
      <p v-if="thirdPartyNotice" class="media-hint media-live-notice" role="status">
        <Sparkles :size="14" aria-hidden="true" />
        {{ thirdPartyNotice }}
      </p>
      <p v-if="qualityNoticeText" class="media-hint media-live-notice" role="status">
        <Info :size="14" aria-hidden="true" />
        {{ qualityNoticeText }}
      </p>

      <div v-if="selecting" class="media-selection-bar">
        <span>已选 {{ selectedImages.length }} / {{ imageMedia.length }}</span>
        <div class="media-selection-actions">
          <button class="btn btn-sm" type="button" @click="selectAllImages">全选</button>
          <button class="btn btn-sm" type="button" @click="clearSelectedImages">全不选</button>
        </div>
      </div>

      <div
        v-if="result.kind === 'images' || result.kind === 'live'"
        class="media-gallery"
        :class="{ 'is-selecting': selecting }"
      >
        <template v-for="media in imageMedia" :key="media.index">
          <a
            v-if="!selecting"
            :href="downloadHref(media)"
            :download="media.fileName"
            class="media-thumb"
          >
            <img :src="downloadHref(media)" :alt="media.label" loading="lazy" decoding="async" />
          </a>
          <button
            v-else
            class="media-thumb media-thumb-select"
            :class="{ 'is-selected': selected.has(media.index) }"
            type="button"
            :aria-pressed="selected.has(media.index)"
            :aria-label="`${selected.has(media.index) ? '取消选择' : '选择'}图片 ${media.index + 1}`"
            @click="toggleImageSelection(media.index)"
          >
            <img :src="downloadHref(media)" :alt="media.label" loading="lazy" decoding="async" />
            <span class="media-thumb-check" aria-hidden="true">
              <Check v-if="selected.has(media.index)" :size="16" />
            </span>
          </button>
        </template>
      </div>

      <ul class="media-list">
        <li v-for="media in rows" :key="media.index" class="media-row">
          <div class="media-row-main">
            <span class="media-kind">
              <Music2 v-if="media.kind === 'audio'" :size="14" aria-hidden="true" />
              {{ mediaKindText(media) }}
            </span>
            <strong>{{ media.label }}</strong>
            <span v-if="media.state === 'failed'" class="media-size">下载失败</span>
            <span v-else class="media-size">{{ formatBytes(media.size) }}</span>
          </div>
          <a
            v-if="media.url"
            class="btn btn-primary btn-sm"
            :href="downloadHref(media)"
            :download="media.fileName"
            :aria-label="`下载${mediaKindText(media)} ${media.label}`"
            @click.prevent="triggerDownload(media)"
          >
            <Download :size="15" aria-hidden="true" />
            下载
          </a>
        </li>
      </ul>
    </article>

    <p class="media-privacy">
      解析时，链接会发送到 App 内置的解析服务，由本机服务访问抖音、快手或 B
      站获取媒体；数据只在设备上处理，不会上传到第三方。
    </p>

    <div v-if="toast" class="media-toast" role="status" aria-live="polite">{{ toast }}</div>
  </section>
</template>
