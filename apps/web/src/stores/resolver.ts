import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { normalizeBaseUrl } from '../utils/media'
import { FALLBACK_BASE_URL } from '../utils/resolver-config'

interface StoredResolver {
  baseUrl: string
  token: string
  maxHeight: number
}

const STORAGE_KEY = 'toolbox:resolver'

function normalizeMaxHeight(value: unknown): number {
  return typeof value === 'number' && [2160, 1080, 720].includes(value) ? value : 0
}

/** 直接粘贴 `RESOLVER_TOKEN：xxx` 或 `Bearer xxx` 时去掉多余前缀。 */
function normalizeToken(value: string): string {
  return value
    .trim()
    .replace(/^bearer\s+/i, '')
    .replace(/^(?:resolver_token|token)\s*[:：=]\s*/i, '')
    .trim()
}

function readStored(): StoredResolver {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { baseUrl: FALLBACK_BASE_URL, token: '', maxHeight: 0 }
    const parsed = JSON.parse(raw) as Partial<StoredResolver>
    return {
      baseUrl: normalizeBaseUrl(parsed.baseUrl ?? '') ?? FALLBACK_BASE_URL,
      token: typeof parsed.token === 'string' ? normalizeToken(parsed.token) : '',
      maxHeight: normalizeMaxHeight(parsed.maxHeight)
    }
  } catch {
    return { baseUrl: FALLBACK_BASE_URL, token: '', maxHeight: 0 }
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
    baseUrl.value = normalizeBaseUrl(next.baseUrl) ?? FALLBACK_BASE_URL
    token.value = normalizeToken(next.token)
    maxHeight.value = normalizeMaxHeight(next.maxHeight ?? 0)
    persist()
  }

  function clear() {
    baseUrl.value = FALLBACK_BASE_URL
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
