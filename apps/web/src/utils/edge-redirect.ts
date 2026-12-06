/** 抖音播放接口的域名；这些地址的第一跳 302 没有 CORS，需要边缘函数代跟。 */
const EDGE_PLAY_HOSTS = new Set([
  'aweme.snssdk.com',
  'api.amemv.com',
  'api3-normal-c-lf.amemv.com',
  'api-hl.amemv.com'
])

const ENDPOINT = '/api/edge-redirect'

export interface EdgeRedirectResult {
  url: string
  size?: number
}

export function canResolveEdge(playUrl: string | undefined): boolean {
  if (!playUrl) return false
  try {
    return EDGE_PLAY_HOSTS.has(new URL(playUrl).hostname.toLowerCase())
  } catch {
    return false
  }
}

/**
 * 云端解析没有给出 fetchUrl 时，让同源的 Pages 边缘函数跟一次 302，
 * 只拿最终 CDN 地址；媒体字节仍由浏览器直连 CDN。本地开发没有这个函数，会返回 null。
 */
export async function resolveEdgeDirectUrl(
  playUrl: string,
  signal?: AbortSignal
): Promise<EdgeRedirectResult | null> {
  try {
    const response = await fetch(`${ENDPOINT}?url=${encodeURIComponent(playUrl)}`, {
      signal,
      headers: { accept: 'application/json' }
    })
    if (!response.ok) return null
    const data = (await response.json()) as { ok?: boolean; url?: string; size?: number }
    if (!data.ok || typeof data.url !== 'string') return null
    return typeof data.size === 'number' ? { url: data.url, size: data.size } : { url: data.url }
  } catch {
    return null
  }
}
