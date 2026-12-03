import { config } from '../src/config.ts'
import { getCredential } from '../src/credentials.ts'
import type { LiveUnavailableReason } from '../src/platform.ts'
import { fetchThirdPartyMotion } from '../src/third-party.ts'
import { pickVideo, type KuaishouPhotoNode } from './share.ts'
import { isKuaishouMediaHost } from './url.ts'

const GRAPHQL_URL = 'https://www.kuaishou.com/graphql'
const QUERY = `query visionVideoDetail($photoId: String, $type: String, $page: String, $webPageArea: String) {
  visionVideoDetail(photoId: $photoId, type: $type, page: $page, webPageArea: $webPageArea) {
    status
    type
    author { id name headerUrl }
    photo {
      id
      caption
      coverUrl
      photoUrl
      mainMvUrls { url }
      manifest { adaptationSet { representation { url backupUrl } } }
      atlas { cdn cdnList list }
    }
  }
}`

export interface LiveVideo {
  source: string
  label: string
  allowedHost?: string
}

export interface LiveResult {
  detected: boolean
  videos: LiveVideo[]
  provider?: 'local' | 'third-party'
  reason?: LiveUnavailableReason
}

interface GraphQLResponse {
  data?: { visionVideoDetail?: { photo?: KuaishouPhotoNode } }
  result?: number
  errors?: unknown[]
}

export function isKuaishouLivePhoto(photo: KuaishouPhotoNode): boolean {
  return Boolean(photo.ext_params?.single) && photo.photoType === 'SINGLE_PICTURE'
}

function captchaCode(response: GraphQLResponse): boolean {
  return response.result === 2001 || response.result === 400002 || response.result === 2
}

async function fetchLocalKuaishouLive(
  photo: KuaishouPhotoNode,
  id: string,
  signal: AbortSignal
): Promise<LiveResult> {
  const detected = isKuaishouLivePhoto(photo)
  if (!detected) return { detected: false, videos: [] }

  const credential = getCredential('kuaishou')
  if (!credential) return { detected, videos: [], reason: 'NO_CREDENTIAL' }

  let response: Response
  try {
    response = await fetch(GRAPHQL_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': config.userAgent,
        accept: 'application/json',
        cookie: credential.cookie,
        referer: `https://www.kuaishou.com/short-video/${id}`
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
    return { detected, videos: [], reason: 'CREDENTIAL_INVALID' }
  }

  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined)
    return { detected, videos: [], reason: 'CREDENTIAL_INVALID' }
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
    videos: [{ source: video.url, label: '实况动图 1' }]
  }
}

export async function getKuaishouLive(
  photo: KuaishouPhotoNode,
  id: string,
  input: string,
  signal: AbortSignal
): Promise<LiveResult> {
  const local = await fetchLocalKuaishouLive(photo, id, signal)
  if (!local.detected || local.videos.length > 0) return local

  const motion = await fetchThirdPartyMotion(
    input,
    'kuaishou',
    (host, providerHost) => isKuaishouMediaHost(host) || host === providerHost,
    signal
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
