import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { DEFAULT_BASE_URL, normalizeBaseUrl } from '../utils/media'

interface StoredResolver {
  baseUrl: string
  token: string
  maxHeight: number
}

const STORAGE_KEY = 'toolbox:resolver'

function normalizeMaxHeight(value: unknown): number {
  return typeof value === 'number' && [2160, 1080, 720].includes(value) ? value : 0
}

function readStored(): StoredResolver {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { baseUrl: DEFAULT_BASE_URL, token: '', maxHeight: 0 }
    const parsed = JSON.parse(raw) as Partial<StoredResolver>
    return {
      baseUrl: normalizeBaseUrl(parsed.baseUrl ?? '') ?? DEFAULT_BASE_URL,
      token: typeof parsed.token === 'string' ? parsed.token : '',
      maxHeight: normalizeMaxHeight(parsed.maxHeight)
    }
  } catch {
    return { baseUrl: DEFAULT_BASE_URL, token: '', maxHeight: 0 }
  }
}

/** Web 只做直链解析，保存服务地址、Token 和画质上限。 */
export const useResolverStore = defineStore('resolver', () => {
  const initial = readStored()
  const baseUrl = ref(initial.baseUrl)
  const token = ref(initial.token)
  const maxHeight = ref(initial.maxHeight)

  const configured = computed(() => Boolean(baseUrl.value && token.value))

  function persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          baseUrl: baseUrl.value,
          token: token.value,
          maxHeight: maxHeight.value
        })
      )
    } catch {
      /* 隐私模式下忽略 */
    }
  }

  function save(next: { baseUrl: string; token: string; maxHeight?: number }) {
    baseUrl.value = normalizeBaseUrl(next.baseUrl) ?? DEFAULT_BASE_URL
    token.value = next.token.trim()
    maxHeight.value = normalizeMaxHeight(next.maxHeight ?? 0)
    persist()
  }

  function clear() {
    baseUrl.value = DEFAULT_BASE_URL
    token.value = ''
    maxHeight.value = 0
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* 忽略 */
    }
  }

  return { baseUrl, token, maxHeight, configured, save, clear }
})
