import { config } from './config.ts'
import {
  dateTimeParts,
  MAX_FILE_BASE_BYTES,
  renderFileNameBase,
  truncateUtf8,
  type FileNameFields,
  type FileNameTemplates
} from './filename.ts'
import { kindLabel, platformLabel, resolutionOf } from './labels.ts'
import type {
  DirectInfo,
  DirectReason,
  LiveInfo,
  MediaKind,
  MediaSource,
  ResolvedMedia
} from './platform.ts'

export interface PublicDirectItem {
  index: number
  kind: MediaKind
  label: string
  fileName: string
  size?: number
  /** 新标签打开 / 播放器地址 */
  url?: string
  /** 允许跨域 fetch 的地址，可保存为文件 */
  fetchUrl?: string
  reason?: DirectReason
}

export interface PublicDirectResult {
  platform: string
  kind: 'video' | 'images' | 'live'
  title: string
  desc?: string
  author?: string
  cover?: string
  durationMs?: number
  publishedAt?: number
  live?: LiveInfo
  qualityFallback?: boolean
  archiveBase?: string | null
  notices: string[]
  items: PublicDirectItem[]
}

export interface DirectProbe {
  ok: boolean
  fetchable: boolean
  finalUrl: string
  size?: number
  contentType?: string
}

interface ProbeOptions {
  signal: AbortSignal
  headers?: Record<string, string>
  allowHost?: (hostname: string) => boolean
  maxHops?: number
}

/** 从 Range 响应里取出文件总大小 */
export function parseTotalSize(headers: Headers): number | undefined {
  const range = headers.get('content-range')
  const match = range ? /\/(\d+)\s*$/.exec(range) : null
  if (match) return Number(match[1])
  const length = headers.get('content-length')
  if (length && /^\d+$/.test(length)) return Number(length)
  return undefined
}

/**
 * 服务端只发一个 1 字节请求，确认直链可用、大小和浏览器能否跨域读取。
 * 不跟随任意域名：传入 allowHost 时逐跳校验。
 */
export async function probeDirectUrl(start: string, options: ProbeOptions): Promise<DirectProbe> {
  let current = start
  const maxHops = options.maxHops ?? 5

  for (let hop = 0; hop < maxHops; hop += 1) {
    let url: URL
    try {
      url = new URL(current)
    } catch {
      return { ok: false, fetchable: false, finalUrl: current }
    }
    if (options.allowHost && !options.allowHost(url.hostname)) {
      return { ok: false, fetchable: false, finalUrl: current }
    }

    let response: Response
    try {
      response = await fetch(url, {
        method: 'GET',
        redirect: 'manual',
        signal: options.signal,
        headers: {
          accept: '*/*',
          ...options.headers,
          origin: config.directProbeOrigin,
          range: 'bytes=0-0'
        }
      })
    } catch {
      return { ok: false, fetchable: false, finalUrl: current }
    }

    const location = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel().catch(() => undefined)
      let next: URL
      try {
        next = new URL(location, url)
      } catch {
        return { ok: false, fetchable: false, finalUrl: current }
      }
      if (options.allowHost && !options.allowHost(next.hostname)) {
        return { ok: false, fetchable: false, finalUrl: current }
      }
      current = next.toString()
      continue
    }

    const size = parseTotalSize(response.headers)
    const fetchable = response.headers.get('access-control-allow-origin') === '*'
    const contentType = response.headers.get('content-type') ?? undefined
    await response.body?.cancel().catch(() => undefined)
    return { ok: response.ok, fetchable, finalUrl: current, size, contentType }
  }

  return { ok: false, fetchable: false, finalUrl: current }
}

/** 并发受限的 map，避免一次探测几十张图片把手机拖慢 */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await fn(items[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

function imageExtension(url?: string): string {
  const match = /\.(jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.exec(url ?? '')
  if (!match) return '.jpg'
  return `.${match[1].toLowerCase().replace('jpeg', 'jpg')}`
}

function extensionFor(media: MediaSource, direct: DirectInfo | undefined): string {
  if (media.kind === 'image')
    return imageExtension(direct?.fetchUrl ?? direct?.openUrl ?? media.source)
  if (media.kind === 'audio') return '.m4a'
  return '.mp4'
}

function openUrlOf(media: MediaSource): string | undefined {
  if (media.direct?.openUrl) return media.direct.openUrl
  if (media.kind === 'image' && /^https?:\/\//i.test(media.source)) return media.source
  return undefined
}

function fetchUrlOf(media: MediaSource): string | undefined {
  return media.direct?.fetchUrl
}

function reasonOf(media: MediaSource): DirectReason | undefined {
  return media.direct?.reason
}

interface NamingContext {
  now: ReturnType<typeof dateTimeParts>
  published: ReturnType<typeof dateTimeParts> | null
  platform: string
  kind: string
  title: string
  author?: string
}

function namingFields(
  context: NamingContext,
  media: MediaSource,
  index: number | undefined
): FileNameFields {
  return {
    title: context.title,
    author: context.author,
    platform: context.platform,
    kind: context.kind,
    index,
    label: media.label,
    resolution: resolutionOf(media.label),
    date: context.now.date,
    time: context.now.time,
    pubdate: context.published?.date,
    pubtime: context.published?.time
  }
}

function fileNameFor(
  templates: FileNameTemplates,
  context: NamingContext,
  media: MediaSource,
  index: number | undefined,
  extension: string
): string {
  const template =
    media.kind === 'image'
      ? templates.images
      : context.kind === '实况'
        ? templates.live
        : templates.video
  const base = renderFileNameBase(template, namingFields(context, media, index))
  const cleaned = truncateUtf8(base || media.fileNameBase, MAX_FILE_BASE_BYTES - extension.length)
  return `${cleaned || media.fileNameBase}${extension}`
}

export function toPublicDirectResult(
  resolved: ResolvedMedia,
  templates: FileNameTemplates
): PublicDirectResult {
  const context: NamingContext = {
    now: dateTimeParts(Date.now()),
    published: resolved.publishedAt ? dateTimeParts(resolved.publishedAt) : null,
    platform: platformLabel(resolved.platform),
    kind: kindLabel(resolved.kind),
    title: resolved.title,
    author: resolved.author
  }

  const items: PublicDirectItem[] = []
  let imageIndex = 0
  let videoIndex = 0
  let lastVideoBase = ''

  for (const media of resolved.items) {
    const isImage = media.kind === 'image'
    if (isImage) imageIndex += 1
    else videoIndex += 1

    const extension = extensionFor(media, media.direct)
    let fileName = fileNameFor(
      templates,
      context,
      media,
      isImage ? imageIndex : videoIndex,
      extension
    )
    if (media.kind === 'audio') {
      const base = lastVideoBase || fileName.replace(extension, '')
      fileName = `${truncateUtf8(`${base}_音频`, MAX_FILE_BASE_BYTES - extension.length)}${extension}`
    } else if (media.kind !== 'image') {
      lastVideoBase = fileName.replace(extension, '')
    }

    const item: PublicDirectItem = {
      index: media.index,
      kind: media.kind,
      label: media.label,
      fileName,
      ...(media.direct?.size ? { size: media.direct.size } : {}),
      ...(openUrlOf(media) ? { url: openUrlOf(media) } : {}),
      ...(fetchUrlOf(media) ? { fetchUrl: fetchUrlOf(media) } : {}),
      ...(reasonOf(media) ? { reason: reasonOf(media) } : {})
    }
    items.push(item)
  }

  const firstItem = resolved.items[0]
  const archiveBase =
    resolved.kind === 'images' && firstItem
      ? renderFileNameBase(templates.images, namingFields(context, firstItem, undefined)) || null
      : null

  return {
    platform: resolved.platform,
    kind: resolved.kind,
    title: resolved.title,
    ...(resolved.desc ? { desc: resolved.desc } : {}),
    ...(resolved.author ? { author: resolved.author } : {}),
    ...(resolved.cover ? { cover: resolved.cover } : {}),
    ...(resolved.durationMs ? { durationMs: resolved.durationMs } : {}),
    ...(resolved.publishedAt ? { publishedAt: resolved.publishedAt } : {}),
    ...(resolved.live ? { live: resolved.live } : {}),
    ...(resolved.qualityFallback ? { qualityFallback: true } : {}),
    archiveBase,
    notices: resolved.directNotices ?? [],
    items
  }
}
