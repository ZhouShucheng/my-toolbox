import type { MediaHost } from '../src/host.ts'
import type { LiveUnavailableReason } from '../src/platform.ts'
import { fetchThirdPartyMotion } from '../src/third-party.ts'
import { pickVideo, type KuaishouPhotoNode } from './share.ts'
import { isKuaishouMediaHost } from './url.ts'

const GRAPHQL_URL = 'https://www.kuaishou.com/graphql'
const UA_DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const QUERY = `query visionVideoDetail($photoId: String, $type: String, $page: String, $webPageArea: String) {
  visionVideoDetail(photoId: $photoId, type: $type, page: $page, webPageArea: $webPageArea) {
    status
    type
    author { id name headerUrl }
    photo {
      id
      duration
      caption
      coverUrl
      photoUrl
      manifest {
        adaptationSet {
          representation {
            url
            backupUrl
            height
            width
            qualityType
            codecs
            hidden
          }
        }
      }
    }
  }
}`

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

interface GraphQLResponse {
  data?: {
    visionVideoDetail?: {
      status?: number
      type?: string | null
      photo?: KuaishouPhotoNode | null
    }
  }
  result?: number
  errors?: unknown[]
}

export function isKuaishouLivePhoto(photo: KuaishouPhotoNode): boolean {
  return Boolean(photo.ext_params?.single) && photo.photoType === 'SINGLE_PICTURE'
}

function captchaCode(response: GraphQLResponse): boolean {
  return response.result === 2001 || response.result === 400002 || response.result === 2
}

/**
 * 用用户 Cookie 换一个带新签名的 GraphQL 封面地址，作为分享页封面的备用候选。
 */
export async function getKuaishouOriginCover(
  id: string,
  signal: AbortSignal,
  host: MediaHost
): Promise<string | null> {
  const credential = host.getCredential('kuaishou')
  if (!credential) return null

  let response
  try {
    response = await host.request(GRAPHQL_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': UA_DESKTOP,
        accept: 'application/json',
        cookie: credential.cookie,
        referer: `https://www.kuaishou.com/short-video/${id}`,
        origin: 'https://www.kuaishou.com'
      },
      body: JSON.stringify({
        operationName: 'visionVideoDetail',
        variables: { photoId: id, type: '', page: 'detail', webPageArea: '' },
        query: QUERY
      }),
      signal
    })
  } catch (error) {
    if (signal.aborted) throw error
    return null
  }

  if (!response.ok) {
    await response.discard()
    return null
  }

  let payload: GraphQLResponse
  try {
    payload = (await response.json()) as GraphQLResponse
  } catch {
    return null
  }
  if (captchaCode(payload)) return null

  const cover = payload.data?.visionVideoDetail?.photo?.coverUrl
  if (!cover) return null
  try {
    return isKuaishouMediaHost(new URL(cover).hostname) ? cover : null
  } catch {
    return null
  }
}

async function fetchLocalKuaishouLive(
  photo: KuaishouPhotoNode,
  id: string,
  signal: AbortSignal,
  host: MediaHost
): Promise<LiveResult> {
  const detected = isKuaishouLivePhoto(photo)
  if (!detected) return { detected: false, videos: [] }

  const credential = host.getCredential('kuaishou')
  if (!credential) return { detected, videos: [], reason: 'NO_CREDENTIAL' }

  let response
  try {
    response = await host.request(GRAPHQL_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': UA_DESKTOP,
        accept: 'application/json',
        cookie: credential.cookie,
        referer: `https://www.kuaishou.com/short-video/${id}`,
        origin: 'https://www.kuaishou.com'
      },
      body: JSON.stringify({
        operationName: 'visionVideoDetail',
        variables: { photoId: id, type: '', page: 'detail', webPageArea: '' },
        query: QUERY
      }),
      signal
    })
  } catch (error) {
    if (signal.aborted) throw error
    return { detected, videos: [], reason: 'MOTION_NOT_FOUND' }
  }

  if (!response.ok) {
    const authFailure = response.status === 401 || response.status === 403
    await response.discard()
    return { detected, videos: [], reason: authFailure ? 'CREDENTIAL_INVALID' : 'MOTION_NOT_FOUND' }
  }

  let payload: GraphQLResponse
  try {
    payload = (await response.json()) as GraphQLResponse
  } catch {
    return { detected, videos: [], reason: 'MOTION_NOT_FOUND' }
  }

  if (captchaCode(payload)) return { detected, videos: [], reason: 'CAPTCHA_REQUIRED' }

  const detail = payload.data?.visionVideoDetail?.photo
  if (!detail) return { detected, videos: [], reason: 'MOTION_NOT_FOUND' }

  const video = pickVideo(detail)
  if (!video) return { detected, videos: [], reason: 'MOTION_NOT_FOUND' }

  return {
    detected,
    videos: [{ source: video.url, label: '实况动图 1', durationMs: detail.duration ?? undefined }]
  }
}

export async function getKuaishouLive(
  photo: KuaishouPhotoNode,
  id: string,
  input: string,
  signal: AbortSignal,
  host: MediaHost
): Promise<LiveResult> {
  const local = await fetchLocalKuaishouLive(photo, id, signal, host)
  if (!local.detected || local.videos.length > 0) return local

  const motion = await fetchThirdPartyMotion(
    input,
    'kuaishou',
    (hostname, providerHost) => isKuaishouMediaHost(hostname) || hostname === providerHost,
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
