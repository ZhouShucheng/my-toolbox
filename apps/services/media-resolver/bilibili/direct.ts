import { config } from '../src/config.ts'
import { mapLimit, probeDirectUrl, type DirectProbe } from '../src/direct.ts'
import type { ResolvedMedia } from '../src/platform.ts'
import { fetchProgressiveHtml5, type ProgressiveResult } from './api.ts'
import { isBilibiliImageHost, isBilibiliVideoHost } from './url.ts'

export const BILIBILI_DIRECT_NOTICE = 'B 站 1080P 及以上需要完整版软件合流下载'

export interface BilibiliDirectStream {
  url: string
  quality: number
  probe: DirectProbe
}

async function probeSegment(
  segment: ProgressiveResult,
  signal: AbortSignal
): Promise<DirectProbe | null> {
  const primary = segment.segments[0]
  if (!primary) return null
  const candidates = [primary.url, ...primary.backups]
  let fallback: DirectProbe | null = null
  for (const candidate of candidates) {
    const probe = await probeDirectUrl(candidate, {
      signal,
      headers: { 'user-agent': config.userAgent },
      allowHost: isBilibiliVideoHost
    })
    if (!probe.ok) continue
    if (probe.fetchable) return { ...probe, finalUrl: candidate }
    fallback ??= { ...probe, finalUrl: candidate }
  }
  return fallback
}

/**
 * html5 播放接口会在多个 CDN 节点间轮换，只有部分节点带 CORS。
 * 重试几次拿一个能 fetch 的地址；拿不到就返回第一个可打开的地址。
 */
export async function resolveBilibiliDirectStream(
  bvid: string,
  cid: number,
  maxHeight: number | undefined,
  signal: AbortSignal
): Promise<BilibiliDirectStream | null> {
  const qn = maxHeight && maxHeight <= 480 ? 32 : 64
  let navigable: BilibiliDirectStream | null = null

  for (let attempt = 0; attempt < 4; attempt += 1) {
    let progressive: ProgressiveResult
    try {
      progressive = await fetchProgressiveHtml5(bvid, cid, signal, qn)
    } catch (error) {
      if (signal.aborted) throw error
      continue
    }
    const probe = await probeSegment(progressive, signal)
    if (!probe) continue
    const stream: BilibiliDirectStream = {
      url: probe.finalUrl,
      quality: progressive.quality,
      probe
    }
    if (probe.fetchable) return stream
    navigable ??= stream
  }

  return navigable
}

export async function enrichBilibiliDirectImages(
  resolved: ResolvedMedia,
  signal: AbortSignal
): Promise<void> {
  const images = resolved.items.filter((item) => item.kind === 'image')
  const probes = await mapLimit(images, 4, (item) =>
    probeDirectUrl(item.source, {
      signal,
      headers: { 'user-agent': config.userAgent },
      allowHost: isBilibiliImageHost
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
}
