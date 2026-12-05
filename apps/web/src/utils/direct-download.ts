import { zipSync } from 'fflate'
import type { DirectItem } from './media'

/** 超过这个大小的视频不放入内存，改为新标签打开由浏览器保存 */
export const DIRECT_FETCH_MAX_BYTES = 64 * 1024 * 1024

export function canFetchDirect(item: DirectItem): boolean {
  if (!item.fetchUrl) return false
  return !item.size || item.size <= DIRECT_FETCH_MAX_BYTES
}

/** 跨域链接不能伪造 Referer；抖音 CDN 甚至拒绝本站 Referer，必须 noreferrer */
export function openDirectUrl(url: string) {
  const link = document.createElement('a')
  link.href = url
  link.target = '_blank'
  link.rel = 'noreferrer noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

export interface FetchProgress {
  loaded: number
  total: number
}

export async function fetchDirectBlob(
  url: string,
  totalHint: number | undefined,
  onProgress: (progress: FetchProgress) => void,
  signal?: AbortSignal
): Promise<Blob> {
  const response = await fetch(url, {
    referrerPolicy: 'no-referrer',
    credentials: 'omit',
    signal
  })
  if (!response.ok) {
    throw new Error(`平台返回 ${response.status}`)
  }

  const headerLength = Number(response.headers.get('content-length') ?? 0)
  const total = headerLength > 0 ? headerLength : (totalHint ?? 0)
  const type = response.headers.get('content-type') ?? 'application/octet-stream'

  if (!response.body) {
    const blob = await response.blob()
    onProgress({ loaded: blob.size, total: blob.size })
    return blob
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      loaded += value.byteLength
      onProgress({ loaded, total })
    }
  }
  return new Blob(chunks, { type })
}

export function saveBlob(blob: Blob, fileName: string) {
  const href = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = href
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(href), 10_000)
}

function safePart(value: string): string {
  return value.replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').trim()
}

function uniqueName(name: string, used: Set<string>): string {
  if (!used.has(name)) {
    used.add(name)
    return name
  }
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  let counter = 2
  let candidate = `${base}_${counter}${ext}`
  while (used.has(candidate)) {
    counter += 1
    candidate = `${base}_${counter}${ext}`
  }
  used.add(candidate)
  return candidate
}

export async function saveDirectImagesZip(
  items: DirectItem[],
  archiveBase: string | null | undefined,
  selected: boolean,
  onProgress: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<void> {
  const entries: Record<string, Uint8Array> = {}
  const used = new Set<string>()
  let done = 0

  for (const item of items) {
    if (!item.fetchUrl) throw new Error('图片没有可用的跨域地址')
    const blob = await fetchDirectBlob(item.fetchUrl, item.size, () => {}, signal)
    const name = uniqueName(safePart(item.fileName) || `图片_${done + 1}.jpg`, used)
    entries[name] = new Uint8Array(await blob.arrayBuffer())
    done += 1
    onProgress(done, items.length)
  }

  const zip = zipSync(entries, { level: 0 })
  const base = safePart(archiveBase || '图片') || '图片'
  saveBlob(new Blob([zip], { type: 'application/zip' }), `${base}${selected ? '_选中' : ''}.zip`)
}
