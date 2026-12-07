import { AppError } from '../src/errors.ts'
import type { MediaHost } from '../src/host.ts'

const SHARE_HOSTS = new Set(['b23.tv', 'bili2233.cn'])
const SHARE_URL_PATTERN = /https?:\/\/(?:[a-z0-9-]+\.)*(?:b23\.tv|bili2233\.cn|bilibili\.com)\//i
const WEB_HOSTS = new Set([
  'bilibili.com',
  'www.bilibili.com',
  'm.bilibili.com',
  't.bilibili.com',
  'space.bilibili.com'
])

// B 站官方 playurl 会在这几类 CDN 之间轮换，且 .bilivideo.com 可能 302 到 .v.smtcdns.com
const VIDEO_SUFFIXES = [
  '.bilivideo.com',
  '.bilivideo.cn',
  '.akamaized.net',
  '.v.smtcdns.com',
  '.edge.mountaintoys.cn'
]
const IMAGE_SUFFIXES = ['.hdslb.com']

export type BilibiliTarget =
  { kind: 'video'; bvid?: string; aid?: number; page: number } | { kind: 'dynamic'; id: string }

export function isShareHost(hostname: string) {
  return SHARE_HOSTS.has(hostname.toLowerCase())
}

export function isBilibiliHost(hostname: string) {
  const host = hostname.toLowerCase()
  return SHARE_HOSTS.has(host) || WEB_HOSTS.has(host) || host.endsWith('.bilibili.com')
}

export function isBilibiliVideoHost(hostname: string) {
  const host = hostname.toLowerCase()
  return VIDEO_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length)
}

export function isBilibiliImageHost(hostname: string) {
  const host = hostname.toLowerCase()
  return IMAGE_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length)
}

function hostOf(url: string) {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

export function matchBilibiliInput(input: string): boolean {
  return SHARE_URL_PATTERN.test(input)
}

export function extractUrl(text: string): string | null {
  const matches = text.match(/https?:\/\/[^\s"'<>]+/gi) ?? []
  for (const match of matches) {
    const parsed = hostOf(match)
    if (parsed && isBilibiliHost(parsed.hostname)) return parsed.toString()
  }
  return null
}

export async function expandShortLink(
  url: URL,
  signal: AbortSignal,
  host: MediaHost
): Promise<URL> {
  let current = url
  for (let hop = 0; hop < 5; hop += 1) {
    if (!isBilibiliHost(current.hostname)) {
      throw new AppError('SHORTLINK_FAILED', '短链跳到了非 B 站域名', 502)
    }
    if (!isShareHost(current.hostname)) return current

    let response
    try {
      response = await host.request(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'user-agent': host.userAgent,
          accept: 'text/html,application/xhtml+xml',
          referer: 'https://www.bilibili.com/'
        },
        signal
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw new AppError('SHORTLINK_FAILED', '短链展开失败', 502)
    }

    const location = response.headers.get('location')
    await response.discard()
    if (!location) throw new AppError('SHORTLINK_FAILED', '短链没有跳转地址', 502)

    let next: URL
    try {
      next = new URL(location, current)
    } catch {
      throw new AppError('SHORTLINK_FAILED', '短链跳转地址不合法', 502)
    }
    if (!isBilibiliHost(next.hostname)) {
      throw new AppError('SHORTLINK_FAILED', '短链跳到了非 B 站域名', 502)
    }
    current = next
  }

  throw new AppError('SHORTLINK_FAILED', '短链跳转次数过多', 502)
}

function pageFromQuery(url: URL) {
  const page = Number(url.searchParams.get('p') ?? '1')
  return Number.isInteger(page) && page > 0 ? page : 1
}

export function parseTarget(url: URL): BilibiliTarget | null {
  const host = url.hostname.toLowerCase()

  if (host === 't.bilibili.com') {
    const match = /^\/(\d{5,})/.exec(url.pathname)
    return match ? { kind: 'dynamic', id: match[1] } : null
  }

  if (!host.endsWith('bilibili.com')) return null

  const opus = /^\/opus\/(\d{5,})/.exec(url.pathname)
  if (opus) return { kind: 'dynamic', id: opus[1] }

  const bv = /^\/video\/(BV[0-9A-Za-z]+)/i.exec(url.pathname)
  if (bv) return { kind: 'video', bvid: bv[1], page: pageFromQuery(url) }

  const av = /^\/video\/av(\d+)/i.exec(url.pathname)
  if (av) return { kind: 'video', aid: Number(av[1]), page: pageFromQuery(url) }

  return null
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

export function normalizeMediaUrl(url: string) {
  return url.replace(/^http:\/\//i, 'https://')
}
