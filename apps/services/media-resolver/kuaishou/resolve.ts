import { appendLiveMedia, DIRECT_AUDIO_LABEL } from '../src/audio.ts'
import { config } from '../src/config.ts'
import { buildCoverCandidates } from '../src/cover.ts'
import { AppError } from '../src/errors.ts'
import type { LiveInfo, ResolvedMedia, ResolveOptions } from '../src/platform.ts'
import { enrichKuaishouDirect } from './direct.ts'
import { getKuaishouLive, getKuaishouOriginCover } from './live.ts'
import { liveAudioUrl, readPhoto, toResolvedMedia, type KuaishouPhotoNode } from './share.ts'
import {
  expandShortLink,
  extractUrl,
  isKuaishouMediaHost,
  parsePhotoId,
  safeBaseName
} from './url.ts'

const SHARE_HOSTS = ['v.m.chenzhongtech.com', 'm.gifshow.com']

// 必须用 Accept: */*；带 text/html 时快手会返回 200 但 INIT_STATE 是空对象。
const PAGE_HEADERS = {
  'user-agent': config.userAgent,
  accept: '*/*',
  'accept-language': 'zh-CN,zh;q=0.9',
  referer: 'https://www.kuaishou.com/'
}

async function fetchPhotoFromHost(
  host: string,
  id: string,
  signal: AbortSignal
): Promise<KuaishouPhotoNode | null> {
  const response = await fetch(`https://${host}/fw/photo/${encodeURIComponent(id)}`, {
    headers: PAGE_HEADERS,
    signal
  })

  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined)
    return null
  }

  return readPhoto(await response.text())
}

async function fetchPhoto(id: string, signal: AbortSignal): Promise<KuaishouPhotoNode | null> {
  for (const host of SHARE_HOSTS) {
    try {
      const photo = await fetchPhotoFromHost(host, id, signal)
      if (photo) return photo
    } catch (error) {
      if (signal.aborted) throw error
    }
  }

  return null
}

async function withLive(
  photo: KuaishouPhotoNode,
  id: string,
  input: string,
  signal: AbortSignal,
  options: ResolveOptions
): Promise<ResolvedMedia> {
  const resolved = toResolvedMedia(photo, id, options.maxHeight)
  if (!options.direct) {
    const live = await getKuaishouLive(photo, id, input, signal)
    if (live.detected) {
      const info: LiveInfo = {
        detected: true,
        motionAvailable: live.videos.length > 0,
        provider: live.videos.length > 0 ? (live.provider ?? 'local') : undefined,
        reason: live.reason
      }
      resolved.live = info

      if (live.videos.length > 0 && resolved.items.length > 0) {
        const motionMs = appendLiveMedia(resolved.items, live.videos, `kuaishou_${id}`)
        if (motionMs > 0) resolved.durationMs = motionMs
        resolved.kind = 'live'
      } else {
        // 动图轨拿不到时，快手通常仍给实况音频，直接按字节下载
        const audio = liveAudioUrl(photo)
        if (audio && resolved.items.length > 0) {
          resolved.items.push({
            index: resolved.items.length,
            kind: 'audio',
            label: DIRECT_AUDIO_LABEL,
            fileNameBase: `kuaishou_${id}_音频`,
            source: audio,
            audioDirect: true
          })
        }
      }
    }
  }

  const origin = options.direct || options.plan ? null : await getKuaishouOriginCover(id, signal)
  const coverBase = `${safeBaseName(resolved.title, `kuaishou_${id}`)}_封面`
  resolved.coverCandidates = buildCoverCandidates(resolved, coverBase, isKuaishouMediaHost, {
    origins: [resolved.cover, origin].filter((url): url is string => Boolean(url))
  })

  if (options.direct || options.plan) await enrichKuaishouDirect(resolved, signal)

  return resolved
}

export async function resolveKuaishou(
  input: string,
  signal: AbortSignal,
  options: ResolveOptions = {}
): Promise<ResolvedMedia> {
  const extracted = extractUrl(input)
  if (!extracted) throw new AppError('INVALID_URL', '没有找到快手链接', 400)

  let target = new URL(extracted)
  if (!parsePhotoId(target)) {
    target = await expandShortLink(target, signal)
  }

  const id = parsePhotoId(target)
  if (!id) throw new AppError('INVALID_URL', '链接里没有快手作品 ID', 400)

  const photo = await fetchPhoto(id, signal)
  if (!photo) throw new AppError('RESOLVE_FAILED', '作品不存在、已删除，或暂时无法解析', 422)

  return withLive(photo, id, input, signal, options)
}
