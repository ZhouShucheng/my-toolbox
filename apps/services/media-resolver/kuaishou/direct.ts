import { mapLimit, probeDirectUrl, type DirectProbe } from '../src/direct.ts'
import type { MediaHost } from '../src/host.ts'
import type { MediaSource, ResolvedMedia } from '../src/platform.ts'
import { isKuaishouMediaHost } from './url.ts'

const CORS_IMAGE_HOSTS = ['p3.a.yximgs.com', 'p2.a.yximgs.com', 'p1.a.yximgs.com']

function corsImageCandidates(source: string): string[] {
  let url: URL
  try {
    url = new URL(source)
  } catch {
    return [source]
  }
  if (!/^p\d+\.a\.yximgs\.com$/i.test(url.hostname)) return [source]
  return [
    source,
    ...CORS_IMAGE_HOSTS.map((host) => {
      const next = new URL(url.toString())
      next.hostname = host
      return next.toString()
    })
  ]
}

async function probeImage(
  item: MediaSource,
  signal: AbortSignal,
  host: MediaHost
): Promise<DirectProbe | null> {
  for (const candidate of corsImageCandidates(item.source)) {
    const probe = await probeDirectUrl(
      candidate,
      {
        signal,
        headers: { 'user-agent': host.userAgent },
        allowHost: isKuaishouMediaHost
      },
      host
    )
    if (probe.ok && probe.fetchable) return { ...probe, finalUrl: candidate }
  }
  const fallback = await probeDirectUrl(
    item.source,
    {
      signal,
      headers: { 'user-agent': host.userAgent },
      allowHost: isKuaishouMediaHost
    },
    host
  )
  return fallback.ok ? { ...fallback, finalUrl: item.source } : null
}

export async function enrichKuaishouDirect(
  resolved: ResolvedMedia,
  signal: AbortSignal,
  host: MediaHost
): Promise<void> {
  for (const item of resolved.items) {
    if (item.kind !== 'video' && item.kind !== 'audio') continue
    const probe = await probeDirectUrl(
      item.source,
      {
        signal,
        headers: { 'user-agent': host.userAgent },
        allowHost: isKuaishouMediaHost
      },
      host
    )
    if (!probe.ok) continue
    item.direct = {
      openUrl: item.source,
      ...(probe.fetchable ? { fetchUrl: probe.finalUrl } : {}),
      ...(probe.size ? { size: probe.size } : {})
    }
  }

  const images = resolved.items.filter((item) => item.kind === 'image')
  const probes = await mapLimit(images, 3, (item) => probeImage(item, signal, host))
  images.forEach((item, index) => {
    const probe = probes[index]
    if (!probe) return
    item.direct = {
      openUrl: item.source,
      ...(probe.fetchable ? { fetchUrl: probe.finalUrl } : {}),
      ...(probe.size ? { size: probe.size } : {})
    }
  })
}
