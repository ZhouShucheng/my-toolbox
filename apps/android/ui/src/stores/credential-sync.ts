import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { HttpResolverApi, ResolverError } from '@my-toolbox/media-core'
import { useAuthStore } from './auth'
import { useResolverStore } from './resolver'

const PLATFORMS = ['douyin', 'kuaishou', 'bilibili'] as const
type Platform = (typeof PLATFORMS)[number]

const SETTINGS_KEY = 'toolbox:credential-sync'
const VAULT_KEY = 'toolbox:credential-vault'

const PLATFORM_LABELS: Record<Platform, string> = {
  douyin: '抖音',
  kuaishou: '快手',
  bilibili: 'B 站'
}

interface StoredSettings {
  enabled: boolean
  rev: number
  lastSyncAt: number
}

function readSettings(): StoredSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return { enabled: false, rev: 0, lastSyncAt: 0 }
    const parsed = JSON.parse(raw) as Partial<StoredSettings>
    return {
      enabled: parsed.enabled === true,
      rev: typeof parsed.rev === 'number' && parsed.rev > 0 ? Math.trunc(parsed.rev) : 0,
      lastSyncAt:
        typeof parsed.lastSyncAt === 'number' && parsed.lastSyncAt > 0
          ? Math.trunc(parsed.lastSyncAt)
          : 0
    }
  } catch {
    return { enabled: false, rev: 0, lastSyncAt: 0 }
  }
}

function readVault(): Partial<Record<Platform, string>> {
  try {
    const raw = localStorage.getItem(VAULT_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const vault: Partial<Record<Platform, string>> = {}
    for (const platform of PLATFORMS) {
      const value = parsed[platform]
      if (typeof value === 'string' && value.trim()) vault[platform] = value
    }
    return vault
  } catch {
    return {}
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '同步失败，请稍后重试'
}

/**
 * 平台 Cookie 同步（仅 App）。本机解析仍然使用内置服务，
 * 这里只负责把凭据加密上传到账号，并在换设备时取回、写入本机服务。
 */
export const useCredentialSyncStore = defineStore('credential-sync', () => {
  const auth = useAuthStore()
  const resolver = useResolverStore()

  const initial = readSettings()
  const enabled = ref(initial.enabled)
  const rev = ref(initial.rev)
  const lastSyncAt = ref(initial.lastSyncAt)
  const vault = ref<Partial<Record<Platform, string>>>(readVault())
  const status = ref<'off' | 'idle' | 'syncing' | 'synced' | 'error'>(
    initial.enabled ? 'idle' : 'off'
  )
  const error = ref('')
  const initialized = ref(false)

  const syncing = computed(() => status.value === 'syncing')
  const vaultCount = computed(() => Object.keys(vault.value).length)
  const active = computed(() => enabled.value && auth.signedIn)

  const statusText = computed(() => {
    switch (status.value) {
      case 'syncing':
        return '正在同步 Cookie…'
      case 'synced':
        return lastSyncAt.value ? `已同步 · ${syncTimeLabel(lastSyncAt.value)}` : '已同步'
      case 'error':
        return '同步失败'
      case 'idle':
        return enabled.value ? '登录后自动同步' : 'Cookie 同步已关闭'
      default:
        return 'Cookie 同步已关闭'
    }
  })

  function syncTimeLabel(timestamp: number): string {
    const date = new Date(timestamp)
    const pad = (value: number) => String(value).padStart(2, '0')
    return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`
  }

  function persistSettings() {
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ enabled: enabled.value, rev: rev.value, lastSyncAt: lastSyncAt.value })
      )
    } catch {
      /* 隐私模式下只保留本次会话 */
    }
  }

  function persistVault() {
    try {
      localStorage.setItem(VAULT_KEY, JSON.stringify(vault.value))
    } catch {
      /* 忽略容量不足 */
    }
  }

  function localClient() {
    return new HttpResolverApi({ baseUrl: resolver.baseUrl, token: resolver.token })
  }

  function fail(cause: unknown) {
    error.value = messageOf(cause)
    status.value = 'error'
  }

  function touched(updatedAt?: number) {
    lastSyncAt.value = updatedAt && updatedAt > 0 ? updatedAt : Date.now()
    persistSettings()
    error.value = ''
    status.value = 'synced'
  }

  /** 把云端凭据写进本机解析服务，解析时立即生效。 */
  async function applyToLocal(data: Record<string, string>): Promise<void> {
    if (!resolver.configured) return
    const local = localClient()
    for (const platform of PLATFORMS) {
      const cookie = data[platform]
      if (!cookie) continue
      try {
        await local.saveCredential(platform, cookie)
      } catch {
        throw new Error(`云端凭据已取回，但写入本机${PLATFORM_LABELS[platform]}凭据失败`)
      }
    }
  }

  /** 上传本机记住的 Cookie；同名平台以本机为准，其他平台保留云端值。 */
  async function pushVault(): Promise<void> {
    if (!auth.signedIn) return
    const local = vault.value
    if (Object.keys(local).length === 0) return
    status.value = 'syncing'
    error.value = ''
    const cloud = auth.client()
    try {
      const remote = await cloud.syncCredentials()
      const data: Record<string, string> = { ...(remote.data ?? {}), ...local }
      const result = await cloud.saveCredentials({ baseRev: remote.rev, data })
      rev.value = result.rev
      touched(result.updatedAt)
    } catch (cause) {
      if (cause instanceof ResolverError && cause.code === 'SYNC_CONFLICT') {
        // 另一台设备刚写过：重读一次再合并
        try {
          const remote = await cloud.syncCredentials()
          const data: Record<string, string> = { ...(remote.data ?? {}), ...local }
          const result = await cloud.saveCredentials({ baseRev: remote.rev, data })
          rev.value = result.rev
          touched(result.updatedAt)
          return
        } catch (nested) {
          fail(nested)
          return
        }
      }
      fail(cause)
    }
  }

  /** 从云端取回并写入本机；云端值覆盖本机同名平台。 */
  async function pull(): Promise<void> {
    if (!auth.signedIn) return
    status.value = 'syncing'
    error.value = ''
    try {
      const remote = await auth.client().syncCredentials()
      const data = remote.data ?? {}
      const merged: Partial<Record<Platform, string>> = { ...vault.value }
      for (const platform of PLATFORMS) {
        const cookie = data[platform]
        if (cookie) merged[platform] = cookie
      }
      vault.value = merged
      persistVault()
      await applyToLocal(data)
      rev.value = remote.rev
      touched(remote.updatedAt)
    } catch (cause) {
      fail(cause)
    }
  }

  async function syncNow(): Promise<void> {
    if (!enabled.value || !auth.signedIn) return
    status.value = 'syncing'
    await pushVault()
    if (error.value) return
    await pull()
  }

  async function enable(): Promise<boolean> {
    if (!auth.signedIn) {
      error.value = '请先登录账号'
      return false
    }
    enabled.value = true
    persistSettings()
    status.value = 'syncing'
    error.value = ''
    await pushVault()
    if (error.value) {
      enabled.value = false
      persistSettings()
      status.value = 'off'
      return false
    }
    await pull()
    return !error.value
  }

  function disable(): void {
    enabled.value = false
    persistSettings()
    error.value = ''
    status.value = 'off'
  }

  /** 删除云端副本；会同时关闭同步，避免下一台设备又看到旧数据。 */
  async function deleteCloudCopy(): Promise<boolean> {
    status.value = 'syncing'
    error.value = ''
    try {
      await auth.client().clearCredentials()
      rev.value = 0
      lastSyncAt.value = 0
      enabled.value = false
      persistSettings()
      status.value = 'off'
      return true
    } catch (cause) {
      fail(cause)
      return false
    }
  }

  /** 用户输入或更新某个平台 Cookie 时记住明文，供后续上传。 */
  function remember(platform: Platform, cookie: string) {
    const value = cookie.trim()
    if (!value) return
    vault.value = { ...vault.value, [platform]: value }
    persistVault()
  }

  /** 本机删除某个平台凭据时同步删除云端同名字段。 */
  async function forget(platform: Platform): Promise<void> {
    if (vault.value[platform]) {
      const next = { ...vault.value }
      delete next[platform]
      vault.value = next
      persistVault()
    }
    if (!enabled.value || !auth.signedIn) return
    status.value = 'syncing'
    error.value = ''
    try {
      const remote = await auth.client().syncCredentials()
      const data: Record<string, string> = { ...(remote.data ?? {}) }
      delete data[platform]
      if (Object.keys(data).length === 0) {
        await auth.client().clearCredentials()
        rev.value = 0
        touched()
        return
      }
      const result = await auth.client().saveCredentials({ baseRev: remote.rev, data })
      rev.value = result.rev
      touched(result.updatedAt)
    } catch (cause) {
      fail(cause)
    }
  }

  async function init(): Promise<void> {
    if (initialized.value) return
    initialized.value = true
    await auth.init()
    if (!enabled.value) {
      status.value = 'off'
      return
    }
    if (!auth.signedIn) {
      status.value = 'idle'
      return
    }
    // 启动时后台对齐，不阻塞解析
    void syncNow()
  }

  watch(
    () => auth.signedIn,
    (signed) => {
      if (!signed) {
        status.value = enabled.value ? 'idle' : 'off'
        error.value = ''
        return
      }
      if (initialized.value && enabled.value) void syncNow()
    }
  )

  return {
    enabled,
    rev,
    lastSyncAt,
    vault,
    vaultCount,
    status,
    statusText,
    error,
    syncing,
    active,
    init,
    enable,
    disable,
    syncNow,
    pull,
    pushVault,
    deleteCloudCopy,
    remember,
    forget
  }
})
