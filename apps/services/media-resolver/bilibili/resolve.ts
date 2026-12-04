import { DIRECT_AUDIO_LABEL, EXTRACTED_AUDIO_LABEL } from '../src/audio.ts'
import { buildCoverCandidates } from '../src/cover.ts'
import { getCredential } from '../src/credentials.ts'
import { AppError } from '../src/errors.ts'
import type { MediaSource, ResolvedMedia, ResolveOptions } from '../src/platform.ts'
import {
  fetchDash,
  fetchDynamic,
  fetchProgressive,
  fetchView,
  type DashStream,
  type DynamicImage,
  type DynamicMajor
} from './api.ts'
import {
  expandShortLink,
  extractUrl,
  isBilibiliImageHost,
  normalizeMediaUrl,
  parseTarget,
  safeBaseName,
  type BilibiliTarget
} from './url.ts'

function dimensionLabel(item: { width?: number; height?: number } | undefined) {
  if (!item?.width || !item.height) return null
  return `${item.width}×${item.height}`
}

// 下载完成前用请求档位做占位，完成后 jobs.ts 会用 ffprobe 的实测分辨率覆盖
function qualityLabel(qn: number) {
  const labels: Record<number, string> = {
    16: '360p',
    32: '480p',
    64: '720p',
    74: '720p60',
    80: '1080p',
    112: '1080p+',
    116: '1080p60',
    120: '4K'
  }
  return labels[qn] ?? `清晰度 ${qn}`
}

export function pickDashVideo(streams: DashStream[], maxHeight?: number): DashStream | null {
  const usable = streams.filter((stream) => stream.baseUrl && stream.width > 0 && stream.height > 0)
  if (usable.length === 0) return null

  // 竖屏视频的 height 是长边，画质档位按短边（min）判断
  const shortSide = (stream: DashStream) => Math.min(stream.width, stream.height)
  let pool = usable
  if (maxHeight && maxHeight > 0) {
    const capped = usable.filter((stream) => shortSide(stream) <= maxHeight)
    if (capped.length > 0) {
      pool = capped
    } else {
      const minHeight = Math.min(...usable.map(shortSide))
      pool = usable.filter((stream) => shortSide(stream) === minHeight)
    }
  }

  const maxArea = Math.max(...pool.map((stream) => stream.width * stream.height))
  return (
    pool
      .filter((stream) => stream.width * stream.height === maxArea)
      .sort(
        (left, right) =>
          (left.codecid === 7 ? 0 : 1) - (right.codecid === 7 ? 0 : 1) ||
          right.bandwidth - left.bandwidth
      )[0] ?? null
  )
}

function dashQn(maxHeight?: number) {
  if (!maxHeight || maxHeight >= 2160) return 120
  if (maxHeight >= 1080) return 116
  return 74
}

function progressiveQn(maxHeight?: number) {
  return maxHeight && maxHeight <= 720 ? 64 : 80
}

export function pickDashAudio(streams: DashStream[]): DashStream | null {
  return (
    streams
      .filter((stream) => stream.baseUrl)
      .sort((left, right) => right.bandwidth - left.bandwidth)[0] ?? null
  )
}

export function collectDynamicImages(major: DynamicMajor | undefined): DynamicImage[] {
  const all = [...(major?.draw?.items ?? []), ...(major?.opus?.pics ?? [])]
  const seen = new Set<string>()
  const images: DynamicImage[] = []
  for (const image of all) {
    const url = (image.url ?? image.src)?.trim()
    if (!url) continue
    try {
      if (!isBilibiliImageHost(new URL(url).hostname)) continue
    } catch {
      continue
    }
    if (seen.has(url)) continue
    seen.add(url)
    images.push({ url, width: image.width, height: image.height })
  }
  return images
}

async function resolveVideo(
  target: Extract<BilibiliTarget, { kind: 'video' }>,
  dynamicText: string | undefined,
  signal: AbortSignal,
  maxHeight?: number
): Promise<ResolvedMedia> {
  const view = await fetchView(target, signal)
  const pages = view.pages ?? []
  if (pages.length > 0 && target.page > pages.length) {
    throw new AppError('INVALID_URL', '视频没有这个分 P', 400)
  }
  const page = pages[target.page - 1] ?? pages[0]
  const cid = page?.cid
  if (!cid) throw new AppError('RESOLVE_FAILED', '没有找到视频分 P', 422)

  const title = view.title?.trim() || `B 站视频 ${view.bvid}`
  const desc = dynamicText ?? view.desc?.trim()
  const author = view.owner?.name?.trim() || undefined
  const cover = view.pic ? normalizeMediaUrl(view.pic) : undefined
  const baseName = safeBaseName(title, `bilibili_${view.bvid}`)

  let item: MediaSource | null = null
  let audioItem: MediaSource | null = null
  const credential = getCredential('bilibili')
  if (credential) {
    try {
      const dash = await fetchDash(view.bvid, cid, signal, credential.cookie, dashQn(maxHeight))
      const video = pickDashVideo(dash.video, maxHeight)
      const audio = pickDashAudio(dash.audio)
      if (video && audio) {
        item = {
          index: 0,
          kind: 'video',
          label: `${video.width}×${video.height}`,
          fileNameBase: baseName,
          source: normalizeMediaUrl(video.baseUrl),
          ...(video.backupUrls.length
            ? { fallbackSources: video.backupUrls.map(normalizeMediaUrl) }
            : {}),
          audioSource: normalizeMediaUrl(audio.baseUrl),
          ...(audio.backupUrls.length
            ? { audioFallbackSources: audio.backupUrls.map(normalizeMediaUrl) }
            : {})
        }
        audioItem = {
          index: 1,
          kind: 'audio',
          label: DIRECT_AUDIO_LABEL,
          fileNameBase: `${baseName}_音频`,
          source: normalizeMediaUrl(audio.baseUrl),
          ...(audio.backupUrls.length
            ? { fallbackSources: audio.backupUrls.map(normalizeMediaUrl) }
            : {}),
          audioDirect: true
        }
      }
    } catch (error) {
      if (signal.aborted) throw error
    }
  }

  if (!item) {
    const progressive = await fetchProgressive(view.bvid, cid, signal, progressiveQn(maxHeight))
    const primary = progressive.segments[0]
    item = {
      index: 0,
      kind: 'video',
      label: qualityLabel(progressive.quality),
      fileNameBase: baseName,
      source: normalizeMediaUrl(primary.url),
      ...(primary.backups.length
        ? { fallbackSources: primary.backups.map(normalizeMediaUrl) }
        : {}),
      ...(progressive.segments.length > 1
        ? { segmentSources: progressive.segments.map((segment) => normalizeMediaUrl(segment.url)) }
        : {})
    }
    audioItem = {
      index: 1,
      kind: 'audio',
      label: EXTRACTED_AUDIO_LABEL,
      fileNameBase: `${baseName}_音频`,
      source: normalizeMediaUrl(primary.url),
      extractFromBase: baseName
    }
  }

  const resolved: ResolvedMedia = {
    platform: 'bilibili',
    kind: 'video',
    title,
    desc: desc || undefined,
    author,
    cover,
    durationMs: view.duration > 0 ? view.duration * 1000 : undefined,
    items: audioItem ? [item, audioItem] : [item]
  }

  resolved.coverCandidates = buildCoverCandidates(
    resolved,
    `${baseName}_封面`,
    isBilibiliImageHost,
    cover ? { origins: [cover], thumb: cover } : {}
  )

  return resolved
}

async function resolveDynamic(
  id: string,
  signal: AbortSignal,
  maxHeight?: number
): Promise<ResolvedMedia> {
  const detail = await fetchDynamic(id, signal)
  const outerText = detail.modules?.module_dynamic?.desc?.text?.trim() ?? ''
  const author = detail.modules?.module_author?.name?.trim() || undefined
  const item = detail.type === 'DYNAMIC_TYPE_FORWARD' && detail.orig ? detail.orig : detail
  const major = item.modules?.module_dynamic?.major

  if (major?.archive?.bvid) {
    return resolveVideo(
      { kind: 'video', bvid: major.archive.bvid, page: 1 },
      outerText || undefined,
      signal,
      maxHeight
    )
  }

  const images = collectDynamicImages(major)
  if (images.length === 0) {
    throw new AppError('NO_MEDIA', '这条动态没有可下载的媒体', 422)
  }

  const title = outerText
    ? outerText.slice(0, 60)
    : author
      ? `${author}的 B 站动态`
      : `B 站动态 ${id}`
  const baseName = safeBaseName(title, `bilibili_${id}`)

  const items: MediaSource[] = []
  images.slice(0, 40).forEach((image, index) => {
    const source = (image.url ?? image.src) ? normalizeMediaUrl(image.url ?? image.src ?? '') : ''
    if (!source) return
    items.push({
      index,
      kind: 'image',
      label: dimensionLabel(image) ?? `图片 ${index + 1}`,
      fileNameBase: `${baseName}_${index + 1}`,
      source
    })
  })

  return {
    platform: 'bilibili',
    kind: 'images',
    title,
    desc: outerText || undefined,
    author,
    cover: items[0]?.source,
    items
  }
}

export async function resolveBilibili(
  input: string,
  signal: AbortSignal,
  options: ResolveOptions = {}
): Promise<ResolvedMedia> {
  const extracted = extractUrl(input)
  if (!extracted) throw new AppError('UNSUPPORTED_PLATFORM', '没有找到 B 站链接', 400)

  const expanded = await expandShortLink(new URL(extracted), signal)
  const target = parseTarget(expanded)
  if (!target) throw new AppError('INVALID_URL', '链接里没有视频或动态 ID', 400)

  if (target.kind === 'dynamic') return resolveDynamic(target.id, signal, options.maxHeight)
  return resolveVideo(target, undefined, signal, options.maxHeight)
}
