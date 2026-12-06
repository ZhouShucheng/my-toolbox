/**
 * 云端账号与同步服务地址。App 的媒体解析走本机 127.0.0.1:18787，
 * 只有登录和 Cookie 同步需要访问云端；构建时可用 VITE_CLOUD_BASE_URL 覆盖。
 */
const FALLBACK = 'https://my-toolbox-resolver.onrender.com'

export function normalizeCloudBaseUrl(value: string | undefined | null): string | null {
  const raw = value?.trim() ?? ''
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.toString().replace(/\/+$/, '')
  } catch {
    return null
  }
}

export const CLOUD_BASE_URL = normalizeCloudBaseUrl(import.meta.env.VITE_CLOUD_BASE_URL) ?? FALLBACK
