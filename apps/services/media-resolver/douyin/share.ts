import { EXTRACTED_AUDIO_LABEL } from '../src/audio.ts'
import type { MediaSource, ResolvedMedia } from '../src/platform.ts'
import { safeBaseName, type AwemeKind } from './url.ts'

interface DouyinImage {
  url_list?: string[]
  width?: number
  height?: number
  video?: DouyinImageVideo
  video_play_addr?: DouyinPlayAddr
  video_download_addr?: DouyinPlayAddr
}

interface DouyinPlayAddr {
  uri?: string
  url_list?: string[]
}

interface DouyinImageVideo {
  play_addr?: DouyinPlayAddr
  video_play_addr?: DouyinPlayAddr
  video_download_addr?: DouyinPlayAddr
}

interface DouyinVideo {
  play_addr?: { uri?: string }
  cover?: { url_list?: string[] }
  duration?: number
  width?: number
  height?: number
}

export interface DouyinItem {
  aweme_id?: string
  desc?: string
  create_time?: number
  aweme_type?: number
  author?: { nickname?: string }
  video?: DouyinVideo
  images?: DouyinImage[]
}

interface RouterData {
  loaderData?: Record<string, { videoInfoRes?: { item_list?: DouyinItem[] } }>
}

function sliceJsonObject(source: string, start: number) {
  let depth = 0
  let inString = false
  let escaped = false

  for (let index = start; index < source.length; index += 1) {
    const char = source[index]

    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }

    if (char === '"') {
      inString = true
      continue
    }
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return source.slice(start, index + 1)
    }
  }

  return ''
}

export function extractRouterData(html: string): RouterData | null {
  const marker = html.indexOf('_ROUTER_DATA')
  if (marker < 0) return null
  const brace = html.indexOf('{', marker)
  if (brace < 0) return null

  const json = sliceJsonObject(html, brace)
  if (!json) return null

  try {
    return JSON.parse(json) as RouterData
  } catch {
    return null
  }
}

export function readShareItem(html: string, expectedKind: AwemeKind): DouyinItem | null {
  const data = extractRouterData(html)
  if (!data?.loaderData) return null

  const preferred = `${expectedKind === 'unknown' ? 'video' : expectedKind}_(id)/page`
  const keys = [preferred, ...Object.keys(data.loaderData).filter((key) => key !== preferred)]

  for (const key of keys) {
    if (!key.endsWith('_(id)/page')) continue
    const items = data.loaderData[key]?.videoInfoRes?.item_list
    const item = items?.[0]
    if (item) return item
  }

  return null
}

export function toResolvedMedia(
  item: DouyinItem,
  fallbackId: string,
  maxHeight?: number
): ResolvedMedia {
  const author = item.author?.nickname?.trim()
  const desc = item.desc?.trim() ?? ''
  const title = desc || (author ? `${author}的抖音作品` : `抖音作品 ${fallbackId}`)
  const fallbackName = `douyin_${fallbackId}`
  const baseName = safeBaseName(title, fallbackName)

  const images = (item.images ?? [])
    .filter((image) => (image.url_list ?? []).length > 0)
    .slice(0, 40)
  const uri = item.video?.play_addr?.uri
  const cover = item.video?.cover?.url_list?.[0] ?? images[0]?.url_list?.[0]
  const publishedAt = item.create_time && item.create_time > 0 ? item.create_time * 1000 : undefined

  const items: MediaSource[] = []

  if (images.length > 0) {
    images.forEach((image, index) => {
      const url = image.url_list?.[0]
      if (!url) return
      items.push({
        index,
        kind: 'image',
        label: image.width && image.height ? `${image.width}×${image.height}` : `图片 ${index + 1}`,
        fileNameBase: `${baseName}_${index + 1}`,
        source: url
      })
    })

    return {
      platform: 'douyin',
      kind: 'images',
      title,
      desc,
      author,
      cover,
      publishedAt,
      items
    }
  }

  if (!uri) {
    return {
      platform: 'douyin',
      kind: 'video',
      title,
      desc,
      author,
      cover,
      publishedAt,
      items: []
    }
  }

  items.push({
    index: 0,
    kind: 'video',
    label: '待下载',
    fileNameBase: baseName,
    source: uri,
    maxHeight
  })
  items.push({
    index: 1,
    kind: 'audio',
    label: EXTRACTED_AUDIO_LABEL,
    fileNameBase: `${baseName}_音频`,
    source: uri,
    extractFromBase: baseName,
    maxHeight
  })

  return {
    platform: 'douyin',
    kind: 'video',
    title,
    desc,
    author,
    cover,
    durationMs: item.video?.duration,
    publishedAt,
    items
  }
}
