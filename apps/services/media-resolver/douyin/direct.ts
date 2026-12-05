import { config } from '../src/config.ts'
import { mapLimit, probeDirectUrl } from '../src/direct.ts'
import type { ResolvedMedia } from '../src/platform.ts'
import { ratioUrl, ratiosForMaxHeight } from './download.ts'
import { isDouyinMediaHost } from './url.ts'

const RATIO_HEIGHTS: Record<string, number> = {
  '1080p': 1080,
  '720p': 720,
  '540p': 540
}

/**
 * 抖音播放地址必须先由服务端跟到最终 CDN：
 * 播放接口的 302 没有 CORS，浏览器无法直接 fetch；最终 CDN 带 ACAO *，
 * 但它拒绝任何 Referer，前端要用 referrerPolicy: 'no-referrer'。
 */
export async function enrichDouyinDirect(
  resolved: ResolvedMedia,
  maxHeight: number | undefined,
  signal: AbortSignal
): Promise<void> {
  const video = resolved.items.find((item) => item.kind === 'video')
  if (video && !/^https?:\/\//i.test(video.source)) {
    let chosenHeight = 0
    for (const ratio of ratiosForMaxHeight(maxHeight)) {
      const playUrl = ratioUrl(video.source, ratio)
      const probe = await probeDirectUrl(playUrl, {
        signal,
        headers: { 'user-agent': config.userAgent },
        allowHost: isDouyinMediaHost
      })
      if (!probe.ok || !probe.contentType?.startsWith('video/')) continue

      video.label = ratio
      video.direct = {
        openUrl: playUrl,
        ...(probe.fetchable ? { fetchUrl: probe.finalUrl } : {}),
        ...(probe.size ? { size: probe.size } : {})
      }
      chosenHeight = RATIO_HEIGHTS[ratio] ?? 0
      break
    }
    if (chosenHeight > 0 && maxHeight && chosenHeight < maxHeight) {
      resolved.qualityFallback = true
    }
  }

  const images = resolved.items.filter((item) => item.kind === 'image')
  const probes = await mapLimit(images, 4, (item) =>
    probeDirectUrl(item.source, {
      signal,
      headers: { 'user-agent': config.userAgent },
      allowHost: isDouyinMediaHost
    })
  )
  images.forEach((item, index) => {
    const probe = probes[index]
    if (!probe?.ok) return
    item.direct = {
      openUrl: item.source,
      ...(probe.fetchable ? { fetchUrl: probe.finalUrl } : {}),
      ...(probe.size ? { size: probe.size } : {})
    }
  })

  for (const audio of resolved.items) {
    if (audio.kind === 'audio' && !audio.direct) {
      audio.direct = { reason: 'AUDIO_REQUIRES_FFMPEG' }
    }
  }
}
