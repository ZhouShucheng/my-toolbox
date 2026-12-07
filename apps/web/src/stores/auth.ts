import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { HttpResolverApi, type AuthUser } from '@my-toolbox/media-core'
import { useResolverStore } from './resolver'

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请稍后重试'
}

/** Web 端账号：Cookie 会话，经同源代理访问解析服务。 */
export const useAuthStore = defineStore('auth', () => {
  const resolver = useResolverStore()
  const user = ref<AuthUser | null>(null)
  const authEnabled = ref<boolean | null>(null)
  const busy = ref(false)
  const error = ref('')
  const ready = ref(false)

  const signedIn = computed(() => Boolean(user.value))
  const api = () => new HttpResolverApi({ baseUrl: resolver.baseUrl, token: resolver.token })

  function clearError() {
    error.value = ''
  }

  async function init() {
    if (ready.value) return
    try {
      const config = await api().config()
      authEnabled.value = Boolean(config.authEnabled)
    } catch {
      authEnabled.value = null
    }
    if (authEnabled.value) {
      try {
        user.value = await api().me()
      } catch {
        user.value = null
      }
    }
    ready.value = true
  }

  /** 重新向服务端确认会话，避免页面停留期间 Cookie 失效或冷启动导致的状态滞后。 */
  async function refresh(): Promise<boolean> {
    if (!ready.value) await init()
    if (authEnabled.value === false) return false
    try {
      user.value = await api().me()
      authEnabled.value = true
      return true
    } catch {
      user.value = null
      return false
    }
  }

  async function login(email: string, password: string): Promise<boolean> {
    busy.value = true
    error.value = ''
    try {
      const session = await api().login({ email, password })
      user.value = session.user
      return true
    } catch (cause) {
      error.value = messageOf(cause)
      return false
    } finally {
      busy.value = false
    }
  }

  async function register(email: string, password: string, inviteCode: string): Promise<boolean> {
    busy.value = true
    error.value = ''
    try {
      const session = await api().register({ email, password, inviteCode })
      user.value = session.user
      return true
    } catch (cause) {
      error.value = messageOf(cause)
      return false
    } finally {
      busy.value = false
    }
  }

  async function logout() {
    busy.value = true
    try {
      await api().logout()
    } catch {
      /* 会话已失效时也清掉本地状态 */
    } finally {
      user.value = null
      busy.value = false
    }
  }

  // 换了服务地址就重新探测账号能力，避免停在旧服务的结果上
  watch(
    () => resolver.baseUrl,
    () => {
      ready.value = false
      user.value = null
      authEnabled.value = null
      void init()
    }
  )

  return {
    user,
    authEnabled,
    busy,
    error,
    ready,
    signedIn,
    init,
    refresh,
    login,
    register,
    logout,
    clearError,
    client: api
  }
})
