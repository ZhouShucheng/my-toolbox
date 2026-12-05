import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  DEFAULT_FILE_NAME_TEMPLATES,
  templateError,
  type FileNameTemplates
} from '../utils/filename'
import { DEFAULT_BASE_URL, normalizeBaseUrl } from '../utils/media'

type DownloadMode = 'direct' | 'full'

interface StoredResolver {
  baseUrl: string
  token: string
  maxHeight: number
  fileNameTemplate: FileNameTemplates
  mode: DownloadMode
}

const STORAGE_KEY = 'toolbox:resolver'

function normalizeMaxHeight(value: unknown): number {
  return typeof value === 'number' && [2160, 1080, 720].includes(value) ? value : 0
}

function normalizeFileNameTemplate(value: unknown): FileNameTemplates {
  const result = { ...DEFAULT_FILE_NAME_TEMPLATES }
  if (!value || typeof value !== 'object') return result
  for (const key of ['video', 'images', 'live'] as const) {
    const candidate = (value as Record<string, unknown>)[key]
    if (typeof candidate !== 'string') continue
    const trimmed = candidate.trim()
    if (trimmed && !templateError(trimmed)) result[key] = trimmed
  }
  return result
}

function normalizeMode(value: unknown): DownloadMode {
  return value === 'direct' ? 'direct' : 'full'
}

function readStored(): StoredResolver {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return {
        baseUrl: DEFAULT_BASE_URL,
        token: '',
        maxHeight: 0,
        fileNameTemplate: { ...DEFAULT_FILE_NAME_TEMPLATES },
        mode: 'full'
      }
    }
    const parsed = JSON.parse(raw) as Partial<StoredResolver>
    return {
      baseUrl: normalizeBaseUrl(parsed.baseUrl ?? '') ?? DEFAULT_BASE_URL,
      token: typeof parsed.token === 'string' ? parsed.token : '',
      maxHeight: normalizeMaxHeight(parsed.maxHeight),
      fileNameTemplate: normalizeFileNameTemplate(parsed.fileNameTemplate),
      mode: normalizeMode(parsed.mode)
    }
  } catch {
    return {
      baseUrl: DEFAULT_BASE_URL,
      token: '',
      maxHeight: 0,
      fileNameTemplate: { ...DEFAULT_FILE_NAME_TEMPLATES },
      mode: 'full'
    }
  }
}

export const useResolverStore = defineStore('resolver', () => {
  const initial = readStored()
  const baseUrl = ref(initial.baseUrl)
  const token = ref(initial.token)
  const maxHeight = ref(initial.maxHeight)
  const fileNameTemplate = ref<FileNameTemplates>(initial.fileNameTemplate)
  const mode = ref<DownloadMode>(initial.mode)

  const configured = computed(() => Boolean(baseUrl.value && token.value))

  function persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          baseUrl: baseUrl.value,
          token: token.value,
          maxHeight: maxHeight.value,
          fileNameTemplate: fileNameTemplate.value,
          mode: mode.value
        })
      )
    } catch {
      /* 隐私模式下忽略 */
    }
  }

  function save(next: {
    baseUrl: string
    token: string
    maxHeight?: number
    fileNameTemplate?: FileNameTemplates
    mode?: DownloadMode
  }) {
    const normalized = normalizeBaseUrl(next.baseUrl) ?? DEFAULT_BASE_URL
    baseUrl.value = normalized
    token.value = next.token.trim()
    maxHeight.value = normalizeMaxHeight(next.maxHeight ?? 0)
    fileNameTemplate.value = normalizeFileNameTemplate(next.fileNameTemplate)
    if (next.mode) mode.value = normalizeMode(next.mode)
    persist()
  }

  function setMode(next: DownloadMode) {
    mode.value = normalizeMode(next)
    persist()
  }

  function clear() {
    baseUrl.value = DEFAULT_BASE_URL
    token.value = ''
    maxHeight.value = 0
    fileNameTemplate.value = { ...DEFAULT_FILE_NAME_TEMPLATES }
    mode.value = 'full'
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* 忽略 */
    }
  }

  return { baseUrl, token, maxHeight, fileNameTemplate, mode, configured, save, setMode, clear }
})
