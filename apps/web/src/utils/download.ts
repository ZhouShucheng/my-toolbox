import { zipSync } from 'fflate'
import type { JobResult, MediaItem } from './media'

/** 顶部「下载」按钮的默认目标：图文=全部图片，视频=视频，实况=动图视频 */
export function pickDefaultDownloadItems(result: JobResult | null): MediaItem[] {
  if (!result) return []
  const ready = (item: MediaItem) => Boolean(item.url)
  if (result.kind === 'images') {
    return result.media.filter((item) => item.kind === 'image' && ready(item))
  }
  if (result.kind === 'video' || result.kind === 'live') {
    return result.media.filter((item) => item.kind === 'video' && ready(item))
  }
  return []
}

export function zipFileName(title: string, selected = false) {
  const base =
    (title || '解析结果')
      .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40) || '解析结果'
  return `${base}_${selected ? '选中图片' : '图片'}.zip`
}

/** 图片本身已压缩，ZIP 使用 store 模式，避免二次压缩消耗 CPU */
export async function buildImagesZip(
  items: MediaItem[],
  toHref: (item: MediaItem) => string,
  fetchImpl: typeof fetch = fetch
): Promise<Blob> {
  const entries: Record<string, Uint8Array> = {}

  for (const [index, item] of items.entries()) {
    const response = await fetchImpl(toHref(item))
    if (!response.ok) throw new Error(`图片读取失败：${item.fileName}`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    let name = item.fileName || `image-${index + 1}`
    if (entries[name]) name = `${index + 1}_${name}`
    entries[name] = bytes
  }

  return new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' })
}
