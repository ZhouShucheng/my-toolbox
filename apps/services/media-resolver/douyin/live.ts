import type { LiveUnavailableReason } from '../src/platform.ts'
import type { MediaHost } from '../src/host.ts'
import { fetchThirdPartyMotion } from '../src/third-party.ts'
import type { DouyinItem } from './share.ts'
import { isDouyinMediaHost } from './url.ts'

const DETAIL_HOST = 'www.douyin.com'
const SALT = 'A96D855A08C0A9707F8BEF0D9A527E4E'
const UA_DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export interface LiveVideo {
  source: string
  label: string
  allowedHost?: string
  durationMs?: number
}

export interface LiveResult {
  detected: boolean
  videos: LiveVideo[]
  provider?: 'local' | 'third-party'
  reason?: LiveUnavailableReason
}

interface PlayAddr {
  uri?: string
  url_list?: string[]
}

interface WebImage {
  uri?: string
  url_list?: string[]
  video?: {
    play_addr?: PlayAddr
    video_play_addr?: PlayAddr
    video_download_addr?: PlayAddr
    duration?: number
  }
  video_play_addr?: PlayAddr
  video_download_addr?: PlayAddr
  live_photo_type?: unknown
  clip_type?: unknown
}

/** URL 模板里的 tplv-dy-lqen-new 普通图文也会用，只有详情字段能确认是实况 */
export function isLivePhotoDetailImage(image: WebImage): boolean {
  return Boolean(
    image.video || image.live_photo_type !== undefined || image.clip_type !== undefined
  )
}

interface WebCover {
  width?: number
  height?: number
  uri?: string
  url_list?: string[]
}

interface WebDetail {
  status_code?: number
  filter_detail?: string
  aweme_detail?: {
    aweme_id?: string | number
    images?: WebImage[]
    image_post_info?: { images?: WebImage[]; image_list?: WebImage[] }
    video?: {
      origin_cover?: WebCover
      cover_original_scale?: WebCover
      cover?: WebCover
      dynamic_cover?: WebCover
    }
  }
}

function cookieEntries(cookie: string): Map<string, string> {
  const entries = new Map<string, string>()
  for (const part of cookie.split(';')) {
    const index = part.indexOf('=')
    if (index < 0) continue
    const key = part.slice(0, index).trim().toLowerCase()
    const value = part.slice(index + 1).trim()
    if (key && value) entries.set(key, value)
  }
  return entries
}

function decodeQueryPart(value: string) {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '))
  } catch {
    return value
  }
}

function encodeQueryValue(value: string) {
  return encodeURIComponent(value)
    .replace(/%21/g, '!')
    .replace(/%2A/g, '*')
    .replace(/%27/g, "'")
    .replace(/%28/g, '(')
    .replace(/%29/g, ')')
}

// 与官方 Web SDK 一致：规范化 query，补 uifid/timestamp 后按固定明文算 MD5。
export function signWebDetailUrl(
  base: string,
  query: string,
  uifid: string,
  timestamp: number,
  host: MediaHost
) {
  const parts = query
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const index = pair.indexOf('=')
      const key = decodeQueryPart(index < 0 ? pair : pair.slice(0, index))
      const value = decodeQueryPart(index < 0 ? '' : pair.slice(index + 1))
      return `${key}=${encodeQueryValue(value)}`
    })

  let canonical = parts.join('&')
  if (!parts.some((part) => part.split('=', 1)[0] === 'uifid') && uifid) {
    canonical = `${canonical}&uifid=${encodeQueryValue(uifid)}`
  }

  const signedQuery = `${canonical}&timestamp=${timestamp}`
  const plain = `${uifid}_${timestamp}_${SALT}_${signedQuery}`
  const signature = host.hash('md5', plain)
  return `${base}?${signedQuery}&x-secsdk-web-signature=${signature}`
}

function liveSourceFromImage(image: WebImage): string | null {
  const candidates: PlayAddr[] = [
    image.video?.play_addr ?? {},
    image.video?.video_play_addr ?? {},
    image.video?.video_download_addr ?? {},
    image.video_play_addr ?? {},
    image.video_download_addr ?? {}
  ]

  for (const addr of candidates) {
    const uri = addr.uri ?? addr.url_list?.[0]
    if (!uri) continue
    if (/^https?:\/\//i.test(uri)) {
      try {
        if (isDouyinMediaHost(new URL(uri).hostname)) return uri
      } catch {
        continue
      }
      continue
    }
    return `https://aweme.snssdk.com/aweme/v1/play/?video_id=${encodeURIComponent(uri)}&ratio=1080p&line=0`
  }

  return null
}

function extractWebImages(detail: WebDetail | undefined): WebImage[] {
  if (!detail) return []
  return (
    detail.aweme_detail?.images ??
    detail.aweme_detail?.image_post_info?.images ??
    detail.aweme_detail?.image_post_info?.image_list ??
    []
  )
}

export async function fetchWebDetail(
  id: string,
  cookie: string,
  uifid: string,
  signal: AbortSignal,
  host: MediaHost
) {
  const cookies = cookieEntries(cookie)
  const msToken = cookies.get('mstoken')
  const timestamp = Math.floor(host.now() / 1000)
  const params: Record<string, string> = {
    aweme_id: id,
    aid: '6383',
    channel: 'channel_pc_web',
    device_platform: 'webapp',
    version_code: '170400',
    update_version_code: '170400',
    cookie_gen_time: String(timestamp)
  }
  if (msToken) params.msToken = msToken

  const query = Object.entries(params)
    .map(([key, value]) => `${key}=${encodeQueryValue(value)}`)
    .join('&')
  const url = signWebDetailUrl(
    `https://${DETAIL_HOST}/aweme/v1/web/aweme/detail/`,
    query,
    uifid,
    timestamp,
    host
  )

  const response = await host.request(url, {
    headers: {
      'user-agent': UA_DESKTOP,
      accept: 'application/json, text/plain, */*',
      cookie,
      uifid,
      referer: `https://www.douyin.com/note/${id}`
    },
    signal
  })

  const text = await response.text()
  if (!response.ok) {
    return { detail: undefined as WebDetail | undefined, reason: 'CREDENTIAL_INVALID' as const }
  }

  let payload: WebDetail
  try {
    payload = JSON.parse(text) as WebDetail
  } catch {
    return { detail: undefined, reason: 'MOTION_NOT_FOUND' as const }
  }

  if (payload.status_code !== 0) {
    return { detail: payload, reason: 'CREDENTIAL_INVALID' as const }
  }
  if (/captcha|verify/i.test(payload.filter_detail ?? '')) {
    return { detail: payload, reason: 'CAPTCHA_REQUIRED' as const }
  }

  return { detail: payload, reason: undefined }
}

export interface OriginCover {
  url: string
  width: number
  height: number
}

/**
 * 从 Web 详情接口找平台原始封面：优先分辨率高、长宽比与视频一致的字段。
 * 详情接口常见 origin_cover 只有 360 宽、cover 是方形裁切，这类都不适合当封面，直接跳过。
 */
export async function getDouyinOriginCover(
  id: string,
  videoWidth: number | undefined,
  videoHeight: number | undefined,
  signal: AbortSignal,
  host: MediaHost
): Promise<OriginCover | null> {
  const credential = host.getCredential('douyin')
  if (!credential) return null
  const uifid = cookieEntries(credential.cookie).get('uifid') ?? ''
  if (!uifid) return null

  let detail: WebDetail | undefined
  try {
    const result = await fetchWebDetail(id, credential.cookie, uifid, signal, host)
    if (result.reason) return null
    detail = result.detail
  } catch (error) {
    if (signal.aborted) throw error
    return null
  }

  const video = detail?.aweme_detail?.video
  if (!video) return null

  const ratio = videoWidth && videoHeight ? videoWidth / videoHeight : 0
  const covers = [video.origin_cover, video.cover_original_scale, video.cover, video.dynamic_cover]
  let best: OriginCover | null = null

  for (const cover of covers) {
    const width = cover?.width ?? 0
    const height = cover?.height ?? 0
    if (Math.max(width, height) < 720 || Math.min(width, height) < 360) continue
    if (ratio && Math.abs(width / height - ratio) > 0.08) continue

    const url = (cover?.url_list ?? []).find((candidate) => {
      try {
        return isDouyinMediaHost(new URL(candidate).hostname)
      } catch {
        return false
      }
    })
    if (!url) continue
    if (!best || width * height > best.width * best.height) best = { url, width, height }
  }

  return best
}

async function fetchLocalDouyinLive(
  item: DouyinItem,
  id: string,
  signal: AbortSignal,
  host: MediaHost
): Promise<LiveResult> {
  if (!item.images?.length) return { detected: false, videos: [] }

  const credential = host.getCredential('douyin')
  if (!credential) return { detected: false, videos: [] }

  const cookies = cookieEntries(credential.cookie)
  const uifid = cookies.get('uifid') ?? ''
  if (!uifid) return { detected: false, videos: [] }

  let detail: WebDetail | undefined
  try {
    const result = await fetchWebDetail(id, credential.cookie, uifid, signal, host)
    detail = result.detail
  } catch (error) {
    if (signal.aborted) throw error
    return { detected: false, videos: [] }
  }
  if (!detail) return { detected: false, videos: [] }

  const images = extractWebImages(detail)
  if (!images.some(isLivePhotoDetailImage)) return { detected: false, videos: [] }

  const seen = new Set<string>()
  const videos: LiveVideo[] = []
  for (const image of images) {
    const source = liveSourceFromImage(image)
    if (!source || seen.has(source)) continue
    seen.add(source)
    videos.push({
      source,
      label: `实况动图 ${videos.length + 1}`,
      durationMs: image.video?.duration
    })
  }

  if (videos.length === 0) return { detected: true, videos: [], reason: 'MOTION_NOT_FOUND' }
  return { detected: true, videos }
}

export async function getDouyinLive(
  item: DouyinItem,
  id: string,
  input: string,
  signal: AbortSignal,
  host: MediaHost
): Promise<LiveResult> {
  const local = await fetchLocalDouyinLive(item, id, signal, host)
  if (!local.detected || local.videos.length > 0) return local

  const motion = await fetchThirdPartyMotion(
    input,
    'douyin',
    (hostname, providerHost) => isDouyinMediaHost(hostname) || hostname === providerHost,
    signal,
    host
  )
  if (!motion) return local

  return {
    detected: true,
    videos: [{ source: motion.source, label: '实况动图（第三方）', allowedHost: motion.host }],
    provider: 'third-party'
  }
}

export function buildLiveMediaSource(video: LiveVideo, index: number, fileNameBase: string) {
  return {
    index,
    kind: 'video' as const,
    label: video.label,
    fileNameBase,
    source: video.source,
    allowedHost: video.allowedHost
  }
}
