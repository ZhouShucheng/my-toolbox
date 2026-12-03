import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { DEFAULT_BASE_URL, normalizeBaseUrl } from '../utils/media'

interface StoredResolver {
  baseUrl: string
  token: string
}

const STORAGE_KEY = 'toolbox:resolver'

function readStored(): StoredResolver {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { baseUrl: DEFAULT_BASE_URL, token: '' }
    const parsed = JSON.parse(raw) as Partial<StoredResolver>
    return {
      baseUrl: normalizeBaseUrl(parsed.baseUrl ?? '') ?? DEFAULT_BASE_URL,
      token: typeof parsed.token === 'string' ? parsed.token : ''
    }
  } catch {
    return { baseUrl: DEFAULT_BASE_URL, token: '' }
  }
}

export const useResolverStore = defineStore('resolver', () => {
  const initial = readStored()
  const baseUrl = ref(initial.baseUrl)
  const token = ref(initial.token)

  const configured = computed(() => Boolean(baseUrl.value && token.value))

  function save(next: { baseUrl: string; token: string }) {
    const normalized = normalizeBaseUrl(next.baseUrl) ?? DEFAULT_BASE_URL
    baseUrl.value = normalized
    token.value = next.token.trim()
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ baseUrl: baseUrl.value, token: token.value })
      )
    } catch {
      /* 隐私模式下忽略 */
    }
  }

  function clear() {
    baseUrl.value = DEFAULT_BASE_URL
    token.value = ''
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* 忽略 */
    }
  }

  return { baseUrl, token, configured, save, clear }
})
