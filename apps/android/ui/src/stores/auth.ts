import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { HttpResolverApi, ResolverError, type AuthUser } from '@my-toolbox/media-core'
import { CLOUD_BASE_URL } from '../utils/cloud'

const STORAGE_KEY = 'toolbox:auth'

interface StoredAuth {
  token: string
  email: string
}

function readStored(): StoredAuth {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { token: '', email: '' }
    const parsed = JSON.parse(raw) as Partial<StoredAuth>
    return {
      token: typeof parsed.token === 'string' ? parsed.token : '',
      email: typeof parsed.email === 'string' ? parsed.email : ''
    }
  } catch {
    return { token: '', email: '' }
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请稍后重试'
}

/**
 * App 端账号。登录时带 `client: "app"`，会话以 Bearer 保存，
 * 这样才能访问只对 App 开放的 Cookie 同步接口。
 */
export const useAuthStore = defineStore('auth', () => {
  const initial = readStored()
  const token = ref(initial.token)
  const email = ref(initial.email)
  const ready = ref(false)
  const busy = ref(false)
  const error = ref('')

  const signedIn = computed(() => Boolean(token.value))
  const user = computed<AuthUser | null>(() =>
    token.value ? { id: '', email: email.value, scope: 'app' } : null
  )

  /** 不带本机 Token，只带云端会话 Bearer。 */
  function client() {
    return new HttpResolverApi({
      baseUrl: CLOUD_BASE_URL,
      ...(token.value ? { token: token.value } : {})
    })
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: token.value, email: email.value }))
    } catch {
      /* 隐私模式下只保留本次会话 */
    }
  }

  function clearAuth() {
    token.value = ''
    email.value = ''
    persist()
  }

  /** 向云端确认 Bearer 会话；只有明确的 401 才清掉本地会话。 */
  async function refresh(): Promise<boolean> {
    if (!token.value) return false
    try {
      const me = await client().me()
      email.value = me.email
      persist()
      return true
    } catch (cause) {
      if (cause instanceof ResolverError && cause.code === 'UNAUTHORIZED') clearAuth()
      return false
    }
  }

  async function init(): Promise<void> {
    if (ready.value) return
    ready.value = true
    if (!token.value) return
    await refresh()
  }

  async function login(input: { email: string; password: string }): Promise<boolean> {
    busy.value = true
    error.value = ''
    try {
      const session = await client().login({ ...input, client: 'app' })
      token.value = session.token ?? ''
      email.value = session.user.email
      if (!token.value) throw new Error('云端没有返回会话 Token')
      persist()
      return true
    } catch (cause) {
      error.value = messageOf(cause)
      return false
    } finally {
      busy.value = false
    }
  }

  async function register(input: {
    email: string
    password: string
    inviteCode: string
  }): Promise<boolean> {
    busy.value = true
    error.value = ''
    try {
      const session = await client().register({ ...input, client: 'app' })
      token.value = session.token ?? ''
      email.value = session.user.email
      if (!token.value) throw new Error('云端没有返回会话 Token')
      persist()
      return true
    } catch (cause) {
      error.value = messageOf(cause)
      return false
    } finally {
      busy.value = false
    }
  }

  async function logout(): Promise<void> {
    busy.value = true
    try {
      if (token.value) await client().logout()
    } catch {
      /* 会话已失效时也清掉本地状态 */
    } finally {
      clearAuth()
      busy.value = false
    }
  }

  function clearError() {
    error.value = ''
  }

  return {
    token,
    email,
    ready,
    busy,
    error,
    signedIn,
    user,
    client,
    init,
    refresh,
    login,
    register,
    logout,
    clearError
  }
})
