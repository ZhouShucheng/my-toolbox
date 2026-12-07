import { mapLimit, probeDirectUrl } from '../src/direct.ts'
import type { MediaHost } from '../src/host.ts'
import type { ResolvedMedia } from '../src/platform.ts'
import { ratioUrl, ratiosForMaxHeight } from './format.ts'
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
  signal: AbortSignal,
  host: MediaHost
): Promise<void> {
  const video = resolved.items.find((item) => item.kind === 'video')
  if (video && !/^https?:\/\//i.test(video.source)) {
    let chosenHeight = 0
    let fallbackPlayUrl = ''
    let fallbackRatio = ''
    let redirected: { ratio: string; playUrl: string; cdnUrl: string } | null = null
    for (const ratio of ratiosForMaxHeight(maxHeight)) {
      const playUrl = ratioUrl(video.source, ratio)
      fallbackPlayUrl ||= playUrl
      fallbackRatio ||= ratio
      const probe = await probeDirectUrl(
        playUrl,
        {
          signal,
          headers: { 'user-agent': host.userAgent },
          allowHost: isDouyinMediaHost
        },
        host
      )
      if (!probe.ok || !probe.contentType?.startsWith('video/')) {
        // 机房 IP 可能跟完了 302、却连不上 CDN 或拿不到大小；记下 CDN 地址，
        // 让设备用自己的网络直接 fetch，比强制「打开」少一步。
        if (!redirected && probe.finalUrl !== playUrl) {
          redirected = { ratio, playUrl, cdnUrl: probe.finalUrl }
        }
        continue
      }

      video.label = ratio
      video.direct = {
        openUrl: playUrl,
        ...(probe.fetchable ? { fetchUrl: probe.finalUrl } : {}),
        ...(probe.size ? { size: probe.size } : {})
      }
      chosenHeight = RATIO_HEIGHTS[ratio] ?? 0
      break
    }
    // 云端机房 IP 可能无法探测抖音 CDN；仍把地址交给客户端，
    // 由设备网络直接下载或跟随 302，避免整条计划没有可用地址。
    if (!video.direct && fallbackPlayUrl) {
      if (redirected) {
        video.label = redirected.ratio
        video.direct = { openUrl: redirected.playUrl, fetchUrl: redirected.cdnUrl }
      } else {
        video.label = fallbackRatio
        video.direct = { openUrl: fallbackPlayUrl }
      }
    }
    if (chosenHeight > 0 && maxHeight && chosenHeight < maxHeight) {
      resolved.qualityFallback = true
    }
  }

  const images = resolved.items.filter((item) => item.kind === 'image')
  const probes = await mapLimit(images, 4, (item) =>
    probeDirectUrl(
      item.source,
      {
        signal,
        headers: { 'user-agent': host.userAgent },
        allowHost: isDouyinMediaHost
      },
      host
    )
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
