import type { MediaHost } from './host.ts'

export type ThirdPartyPlatform = 'douyin' | 'kuaishou'

export function hostOf(value: string): string | null {
  try {
    return new URL(value).hostname.toLowerCase()
  } catch {
    return null
  }
}

function collectUrls(
  value: unknown,
  key = '',
  depth = 0,
  out: Array<{ url: string; key: string }>
) {
  if (depth > 10 || value === null || value === undefined) return

  if (typeof value === 'string') {
    if (/^https?:\/\//i.test(value)) out.push({ url: value, key })
    return
  }
  if (typeof value !== 'object') return

  if (Array.isArray(value)) {
    value.slice(0, 50).forEach((item) => collectUrls(item, key, depth + 1, out))
    return
  }

  for (const [childKey, child] of Object.entries(value)) {
    collectUrls(child, childKey, depth + 1, out)
  }
}

function pickVideoUrl(out: Array<{ url: string; key: string }>): string | null {
  const scored = out.map((entry) => {
    const key = entry.key.toLowerCase()
    let score = 0
    if (/video|play|download|media/.test(key)) score += 3
    if (/\.mp4\b|\.m3u8\b|kwaicdn|snssdk|douyinstatic|kwimgs|yximgs/i.test(entry.url)) score += 2
    if (/image|cover|avatar|pic|jpg|jpeg|webp|png/i.test(`${key} ${entry.url}`)) score -= 2
    return { ...entry, score }
  })
  scored.sort((a, b) => b.score - a.score)
  return scored[0]?.url ?? null
}

export function extractThirdPartyVideoUrl(payload: unknown): string | null {
  const candidates: Array<{ url: string; key: string }> = []
  collectUrls(payload, '', 0, candidates)
  return pickVideoUrl(candidates)
}

export interface ThirdPartyMotion {
  source: string
  host: string
}

export async function fetchThirdPartyMotion(
  input: string,
  platform: ThirdPartyPlatform,
  isAllowed: (host: string, providerHost: string) => boolean,
  signal: AbortSignal,
  host: MediaHost
): Promise<ThirdPartyMotion | null> {
  const settings = host.getThirdParty()
  if (!settings?.enabled) return null

  const providerHost = hostOf(settings.baseUrl)
  if (!providerHost) return null

  let response
  try {
    response = await host.request(settings.baseUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        authorization: `Bearer ${settings.apiKey}`
      },
      body: JSON.stringify({ url: input, platform }),
      signal,
      timeoutMs: 8_000
    })
  } catch (error) {
    if (signal.aborted) throw error
    return null
  }

  if (!response.ok) {
    await response.discard()
    return null
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return null
  }

  const source = extractThirdPartyVideoUrl(payload)
  if (!source) return null

  const sourceHost = hostOf(source)
  if (!sourceHost) return null
  if (!isAllowed(sourceHost, providerHost)) return null

  return { source, host: sourceHost }
}
