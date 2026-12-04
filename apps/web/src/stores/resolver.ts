import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  DEFAULT_FILE_NAME_TEMPLATES,
  templateError,
  type FileNameTemplates
} from '../utils/filename'
import { DEFAULT_BASE_URL, normalizeBaseUrl } from '../utils/media'

interface StoredResolver {
  baseUrl: string
  token: string
  maxHeight: number
  fileNameTemplate: FileNameTemplates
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

function readStored(): StoredResolver {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return {
        baseUrl: DEFAULT_BASE_URL,
        token: '',
        maxHeight: 0,
        fileNameTemplate: { ...DEFAULT_FILE_NAME_TEMPLATES }
      }
    }
    const parsed = JSON.parse(raw) as Partial<StoredResolver>
    return {
      baseUrl: normalizeBaseUrl(parsed.baseUrl ?? '') ?? DEFAULT_BASE_URL,
      token: typeof parsed.token === 'string' ? parsed.token : '',
      maxHeight: normalizeMaxHeight(parsed.maxHeight),
      fileNameTemplate: normalizeFileNameTemplate(parsed.fileNameTemplate)
    }
  } catch {
    return {
      baseUrl: DEFAULT_BASE_URL,
      token: '',
      maxHeight: 0,
      fileNameTemplate: { ...DEFAULT_FILE_NAME_TEMPLATES }
    }
  }
}

export const useResolverStore = defineStore('resolver', () => {
  const initial = readStored()
  const baseUrl = ref(initial.baseUrl)
  const token = ref(initial.token)
  const maxHeight = ref(initial.maxHeight)
  const fileNameTemplate = ref<FileNameTemplates>(initial.fileNameTemplate)

  const configured = computed(() => Boolean(baseUrl.value && token.value))

  function save(next: {
    baseUrl: string
    token: string
    maxHeight?: number
    fileNameTemplate?: FileNameTemplates
  }) {
    const normalized = normalizeBaseUrl(next.baseUrl) ?? DEFAULT_BASE_URL
    baseUrl.value = normalized
    token.value = next.token.trim()
    maxHeight.value = normalizeMaxHeight(next.maxHeight ?? 0)
    fileNameTemplate.value = normalizeFileNameTemplate(next.fileNameTemplate)
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          baseUrl: baseUrl.value,
          token: token.value,
          maxHeight: maxHeight.value,
          fileNameTemplate: fileNameTemplate.value
        })
      )
    } catch {
      /* 隐私模式下忽略 */
    }
  }

  function clear() {
    baseUrl.value = DEFAULT_BASE_URL
    token.value = ''
    maxHeight.value = 0
    fileNameTemplate.value = { ...DEFAULT_FILE_NAME_TEMPLATES }
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* 忽略 */
    }
  }

  return { baseUrl, token, maxHeight, fileNameTemplate, configured, save, clear }
})
