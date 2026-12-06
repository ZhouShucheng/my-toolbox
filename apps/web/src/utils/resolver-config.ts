import { DEFAULT_BASE_URL, normalizeBaseUrl } from '@my-toolbox/media-core/media'

/**
 * 构建时可以用 VITE_RESOLVER_BASE_URL 指定默认解析服务地址；
 * 没有配置时仍然回落到本机 127.0.0.1:8787。
 */
const buildBaseUrl = normalizeBaseUrl(import.meta.env.VITE_RESOLVER_BASE_URL ?? '')
export const FALLBACK_BASE_URL = buildBaseUrl ?? DEFAULT_BASE_URL

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** 判断地址是否指向本机，用于决定要不要显示启动命令。 */
export function isLocalServiceUrl(value: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(value).hostname)
  } catch {
    return false
  }
}
