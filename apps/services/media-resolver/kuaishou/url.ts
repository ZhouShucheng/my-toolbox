import { AppError } from '../src/errors.ts'
import type { MediaHost } from '../src/host.ts'

export const KUAISHOU_HOSTS = new Set([
  'kuaishou.com',
  'www.kuaishou.com',
  'v.kuaishou.com',
  'video.kuaishou.com',
  'm.kuaishou.com',
  'gifshow.com',
  'www.gifshow.com',
  'm.gifshow.com',
  'chenzhongtech.com',
  'www.chenzhongtech.com',
  'm.chenzhongtech.com',
  'v.m.chenzhongtech.com'
])

const SCHEME_RE = /https?:\/\/[^\s"'<>，。！？；：、（）()【】《》]+/gi
const BARE_RE =
  /(?<![a-z0-9.-])((?:[a-z0-9-]+\.)*(?:kuaishou\.com|gifshow\.com|chenzhongtech\.com)(?::\d+)?\/[^\s"'<>，。！？；：、（）()【】《》]*)/i
const TRAILING_RE = /[),.;!?，。！？；：、」』】》）]+$/
const PHOTO_ID_RE = /^(?:3x[a-z0-9]{6,}|\d{10,})$/i

// 本机网络对部分 *.a.yximgs.com 节点会直接重置连接，下载时按这个顺序换节点。
// 路径在快手 CDN 之间是同一份对象，换 host 不影响内容。
const PREFERRED_IMAGE_HOSTS = [
  'p6.a.yximgs.com',
  'p17.a.yximgs.com',
  'p24.a.yximgs.com',
  'p3.a.yximgs.com'
]

export function isKuaishouHost(hostname: string) {
  return KUAISHOU_HOSTS.has(hostname.toLowerCase())
}

export function isKuaishouMediaHost(hostname: string) {
  const host = hostname.toLowerCase()
  return (
    (host.endsWith('.a.yximgs.com') && host.length > '.a.yximgs.com'.length) ||
    (host.endsWith('.a.kwimgs.com') && host.length > '.a.kwimgs.com'.length) ||
    (host.endsWith('.kwaicdn.com') && host.length > '.kwaicdn.com'.length)
  )
}

export function extractUrl(text: string): string | null {
  const source = text ?? ''

  for (const match of source.matchAll(SCHEME_RE)) {
    const candidate = match[0].replace(TRAILING_RE, '')
    try {
      const parsed = new URL(candidate)
      if (isKuaishouHost(parsed.hostname)) return parsed.toString()
    } catch {
      // 不是合法 URL，继续尝试下一个候选
    }
  }

  const bare = BARE_RE.exec(source)
  if (bare?.[1]) {
    try {
      const parsed = new URL(`https://${bare[1].replace(TRAILING_RE, '')}`)
      if (isKuaishouHost(parsed.hostname)) return parsed.toString()
    } catch {
      return null
    }
  }

  return null
}

function isPhotoId(value: string | undefined): value is string {
  return typeof value === 'string' && PHOTO_ID_RE.test(value)
}

export function parsePhotoId(url: URL): string | null {
  const segments = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]?.toLowerCase() ?? ''

    if (segment === 'short-video' || segment === 'long-video') {
      const candidate = segments[index + 1]
      if (isPhotoId(candidate)) return candidate
    }

    if (segment === 'fw' && segments[index + 1]?.toLowerCase() === 'photo') {
      const candidate = segments[index + 2]
      if (isPhotoId(candidate)) return candidate
    }

    if (segment === 'photo') {
      const candidate = segments.at(-1)
      if (candidate !== segment && isPhotoId(candidate)) return candidate
    }
  }

  for (const key of ['photoId', 'photo_id']) {
    const value = url.searchParams.get(key) ?? ''
    if (isPhotoId(value)) return value
  }

  return null
}

export async function expandShortLink(
  url: URL,
  signal: AbortSignal,
  host: MediaHost
): Promise<URL> {
  let current = url

  for (let hop = 0; hop < 6; hop += 1) {
    if (parsePhotoId(current)) return current

    let response
    try {
      response = await host.request(current.toString(), {
        redirect: 'manual',
        headers: { 'user-agent': host.userAgent, accept: '*/*' },
        signal
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw new AppError('SHORTLINK_FAILED', '短链展开失败，请稍后重试')
    }
    await response.discard()

    const location = response.headers.get('location')
    if (!location) return current

    let next: URL
    try {
      next = new URL(location, current)
    } catch {
      throw new AppError('SHORTLINK_FAILED', '短链跳转地址不合法')
    }
    if (!isKuaishouHost(next.hostname)) {
      throw new AppError('SHORTLINK_FAILED', '短链跳转到了非快手域名')
    }
    current = next
  }

  throw new AppError('SHORTLINK_FAILED', '短链跳转次数过多')
}

export function safeBaseName(input: string, fallback: string) {
  const cleaned = (input ?? '')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/#+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  return cleaned || fallback
}

function hostOf(value: string): URL | null {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

export function imageUrlCandidates(source: string): string[] {
  const parsed = hostOf(source)
  if (!parsed || !isKuaishouMediaHost(parsed.hostname)) return []

  if (!parsed.hostname.endsWith('.a.yximgs.com')) return [parsed.toString()]

  const hosts = [...PREFERRED_IMAGE_HOSTS]
  if (!hosts.includes(parsed.hostname.toLowerCase())) hosts.push(parsed.hostname.toLowerCase())

  return hosts.map((host) => {
    const next = new URL(parsed)
    next.hostname = host
    return next.toString()
  })
}

export function preferredImageUrl(source: string): string | null {
  return imageUrlCandidates(source)[0] ?? null
}
