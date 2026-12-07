import { appendLiveMedia } from '../src/audio.ts'
import { buildCoverCandidates } from '../src/cover.ts'
import { AppError } from '../src/errors.ts'
import type { MediaHost } from '../src/host.ts'
import type { LiveInfo, ResolvedMedia, ResolveOptions } from '../src/platform.ts'
import { enrichDouyinDirect } from './direct.ts'
import { getDouyinLive, getDouyinOriginCover } from './live.ts'
import { getTtwid, refreshTtwid } from './session.ts'
import { readShareItem, toResolvedMedia, type DouyinItem } from './share.ts'
import {
  expandShortLink,
  extractUrl,
  isDouyinMediaHost,
  parseAwemeTarget,
  safeBaseName,
  type AwemeKind
} from './url.ts'

const SHARE_BASE = 'https://m.douyin.com/share'

async function fetchShareHtml(
  kind: AwemeKind,
  id: string,
  ttwid: string,
  signal: AbortSignal,
  host: MediaHost
): Promise<string> {
  const response = await host.request(`${SHARE_BASE}/${kind}/${id}`, {
    headers: {
      'user-agent': host.userAgent,
      cookie: `ttwid=${ttwid}`,
      referer: 'https://www.douyin.com/',
      accept: 'text/html,application/xhtml+xml'
    },
    signal
  })

  if (response.status === 404) return ''
  if (!response.ok) {
    await response.discard()
    throw new AppError('RESOLVE_FAILED', `分享页返回 ${response.status}`)
  }
  return response.text()
}

async function tryKinds(
  kinds: AwemeKind[],
  id: string,
  ttwid: string,
  signal: AbortSignal,
  host: MediaHost
): Promise<DouyinItem | null> {
  for (const kind of kinds) {
    const html = await fetchShareHtml(kind, id, ttwid, signal, host)
    const item = readShareItem(html, kind)
    if (item) return item
  }
  return null
}

async function withLive(
  item: DouyinItem,
  id: string,
  input: string,
  signal: AbortSignal,
  options: ResolveOptions,
  host: MediaHost
): Promise<ResolvedMedia> {
  const resolved = toResolvedMedia(item, id, options.maxHeight)

  if (!options.direct) {
    const live = await getDouyinLive(item, id, input, signal, host)
    if (live.detected) {
      const info: LiveInfo = {
        detected: true,
        motionAvailable: live.videos.length > 0,
        provider: live.videos.length > 0 ? (live.provider ?? 'local') : undefined,
        reason: live.reason
      }
      resolved.live = info

      if (live.videos.length > 0 && resolved.items.length > 0) {
        const motionMs = appendLiveMedia(resolved.items, live.videos, `douyin_${id}`)
        if (motionMs > 0) resolved.durationMs = motionMs
        resolved.kind = 'live'
      }
    }
  }

  const origin =
    options.direct || options.plan
      ? null
      : await getDouyinOriginCover(id, item.video?.width, item.video?.height, signal, host)
  const coverBase = `${safeBaseName(resolved.title, `douyin_${id}`)}_封面`
  resolved.coverCandidates = buildCoverCandidates(resolved, coverBase, isDouyinMediaHost, {
    origins: origin ? [origin.url] : [],
    thumb: resolved.cover
  })

  if (options.direct || options.plan) {
    await enrichDouyinDirect(resolved, options.maxHeight, signal, host)
  }

  return resolved
}

export async function resolveDouyin(
  input: string,
  signal: AbortSignal,
  options: ResolveOptions,
  host: MediaHost
): Promise<ResolvedMedia> {
  const extracted = extractUrl(input)
  if (!extracted) throw new AppError('INVALID_URL', '没有找到抖音链接', 400)

  const expanded = await expandShortLink(new URL(extracted), signal, host)
  const target = parseAwemeTarget(expanded)
  if (!target) throw new AppError('INVALID_URL', '链接里没有作品 ID', 400)

  const kinds = [
    ...new Set<AwemeKind>([
      target.kind === 'unknown' ? 'video' : target.kind,
      'video',
      'note',
      'slides'
    ])
  ]

  const ttwid = await getTtwid(signal, host)
  const item = await tryKinds(kinds, target.id, ttwid, signal, host)
  if (item) return withLive(item, target.id, input, signal, options, host)

  const refreshed = await refreshTtwid(signal, host)
  const retried = await tryKinds(kinds, target.id, refreshed, signal, host)
  if (retried) return withLive(retried, target.id, input, signal, options, host)

  throw new AppError('RESOLVE_FAILED', '作品不存在、已删除，或暂时无法解析', 422)
}
