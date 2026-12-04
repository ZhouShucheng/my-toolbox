import { createWriteStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { finished } from 'node:stream/promises'
import { config } from '../src/config.ts'
import { AppError } from '../src/errors.ts'
import type { ProgressFn } from '../src/platform.ts'
import { isDouyinMediaHost } from './url.ts'

const VIDEO_RATIOS = ['1080p', '720p', '540p'] as const

const RATIO_HEIGHTS: Record<string, number> = {
  '1080p': 1080,
  '720p': 720,
  '540p': 540
}

function ratioHeight(ratio: string): number {
  return RATIO_HEIGHTS[ratio] ?? 0
}

function ratioUrl(uri: string, ratio: string): string {
  return `https://aweme.snssdk.com/aweme/v1/play/?video_id=${encodeURIComponent(uri)}&ratio=${ratio}&line=0`
}

export interface DouyinQualityPlan {
  ratios: readonly string[]
  availableMaxHeight?: number
  tooLow: boolean
}

/** 根据探测到的可用档位和上限决定下载档位；全部高于上限时返回 tooLow */
export function planDouyinQuality(
  available: readonly string[],
  maxHeight?: number
): DouyinQualityPlan {
  if (!maxHeight || maxHeight <= 0) return { ratios: available, tooLow: false }
  const highest = available[0]
  const lowest = available[available.length - 1]
  if (!highest || !lowest) return { ratios: [], tooLow: false }

  const availableMaxHeight = ratioHeight(highest)
  if (ratioHeight(lowest) > maxHeight) {
    return { ratios: [], availableMaxHeight, tooLow: true }
  }
  return {
    ratios: available.filter((ratio) => ratioHeight(ratio) <= maxHeight),
    availableMaxHeight,
    tooLow: false
  }
}

export function ratiosForMaxHeight(maxHeight?: number): readonly string[] {
  if (!maxHeight || maxHeight >= 1080) return VIDEO_RATIOS
  if (maxHeight >= 720) return VIDEO_RATIOS.slice(1)
  return VIDEO_RATIOS.slice(2)
}

export interface DownloadOutcome {
  fileName: string
  size: number
  label?: string
  availableMaxHeight?: number
}

const BASE_HEADERS = {
  'user-agent': config.userAgent,
  referer: 'https://www.douyin.com/',
  accept: '*/*'
}

async function streamToFile(
  response: Response,
  filePath: string,
  onProgress: ProgressFn,
  signal: AbortSignal
) {
  if (!response.body) throw new AppError('DOWNLOAD_FAILED', '响应没有内容')
  const total = Number(response.headers.get('content-length') ?? 0) || undefined
  if (total && total > config.maxFileBytes) {
    await response.body.cancel().catch(() => undefined)
    throw new AppError('TOO_LARGE', '文件超过大小上限', 413)
  }

  const output = createWriteStream(filePath)
  let loaded = 0
  try {
    for await (const chunk of response.body) {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError')
      loaded += chunk.byteLength
      if (loaded > config.maxFileBytes) {
        throw new AppError('TOO_LARGE', '文件超过大小上限', 413)
      }
      if (!output.write(chunk)) {
        await new Promise<void>((resolve) => output.once('drain', () => resolve()))
      }
      onProgress(loaded, total)
    }
    output.end()
    await finished(output)
    return loaded
  } catch (error) {
    output.destroy()
    await rm(filePath, { force: true }).catch(() => undefined)
    throw error
  }
}

export async function downloadDouyinVideo(
  uri: string,
  dir: string,
  fileNameBase: string,
  onProgress: ProgressFn,
  signal: AbortSignal,
  allowedHost?: string,
  maxHeight?: number
): Promise<DownloadOutcome> {
  if (/^https?:\/\//i.test(uri)) {
    try {
      const parsed = new URL(uri)
      if (!isDouyinMediaHost(parsed.hostname) && parsed.hostname !== allowedHost) {
        throw new AppError('DOWNLOAD_FAILED', '媒体域名不在白名单')
      }
      const response = await fetch(parsed, { headers: BASE_HEADERS, signal })
      const type = response.headers.get('content-type') ?? ''
      if (!response.ok || !type.startsWith('video/')) {
        await response.body?.cancel().catch(() => undefined)
        throw new AppError('DOWNLOAD_FAILED', '实况动图下载失败，链接可能已过期')
      }
      const fileName = `${fileNameBase}.mp4`
      const size = await streamToFile(response, join(dir, fileName), onProgress, signal)
      return { fileName, size, label: '实况动图' }
    } catch (error) {
      if (signal.aborted) throw error
      if (error instanceof AppError) throw error
      throw new AppError('DOWNLOAD_FAILED', '实况动图下载失败，链接可能已过期')
    }
  }

  let lastMessage = '视频下载失败'
  let availableMaxHeight: number | undefined
  let ratios: readonly string[] = VIDEO_RATIOS

  if (maxHeight && maxHeight > 0) {
    const available: string[] = []
    for (const ratio of VIDEO_RATIOS) {
      if (await probeRatio(uri, ratio, signal)) available.push(ratio)
    }
    if (available.length === 0) throw new AppError('DOWNLOAD_FAILED', lastMessage)

    const plan = planDouyinQuality(available, maxHeight)
    if (plan.tooLow) {
      throw new AppError(
        'QUALITY_NOT_AVAILABLE',
        '没有这个低档位的画质，请选择更高档画质或默认',
        422
      )
    }
    availableMaxHeight = plan.availableMaxHeight
    ratios = plan.ratios
  }

  for (const ratio of ratios) {
    const url = ratioUrl(uri, ratio)
    try {
      const response = await fetch(url, { headers: BASE_HEADERS, signal })
      const type = response.headers.get('content-type') ?? ''
      if (!response.ok || !type.startsWith('video/')) {
        await response.body?.cancel().catch(() => undefined)
        lastMessage = `${ratio} 清晰度不可用`
        continue
      }
      const fileName = `${fileNameBase}_${ratio}.mp4`
      const size = await streamToFile(response, join(dir, fileName), onProgress, signal)
      return { fileName, size, label: ratio, availableMaxHeight }
    } catch (error) {
      if (signal.aborted) throw error
      lastMessage = error instanceof Error ? error.message : lastMessage
    }
  }

  throw new AppError('DOWNLOAD_FAILED', lastMessage)
}

async function probeRatio(uri: string, ratio: string, signal: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch(ratioUrl(uri, ratio), { headers: BASE_HEADERS, signal })
    const type = response.headers.get('content-type') ?? ''
    const ok = response.ok && type.startsWith('video/')
    await response.body?.cancel().catch(() => undefined)
    return ok
  } catch (error) {
    if (signal.aborted) throw error
    return false
  }
}

export async function downloadDouyinImage(
  url: string,
  dir: string,
  fileNameBase: string,
  onProgress: ProgressFn,
  signal: AbortSignal
): Promise<DownloadOutcome> {
  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let fileName = ''
    try {
      const response = await fetch(url, { headers: BASE_HEADERS, signal })
      const type = response.headers.get('content-type') ?? ''
      if (!response.ok || !type.startsWith('image/')) {
        await response.body?.cancel().catch(() => undefined)
        throw new AppError('DOWNLOAD_FAILED', '图片下载失败或链接已过期')
      }

      const extension = type.includes('png')
        ? 'png'
        : type.includes('webp')
          ? 'webp'
          : type.includes('gif')
            ? 'gif'
            : 'jpg'
      fileName = `${fileNameBase}.${extension}`
      const size = await streamToFile(response, join(dir, fileName), onProgress, signal)
      return { fileName, size }
    } catch (error) {
      if (signal.aborted) throw error
      lastError = error
      if (fileName) await rm(join(dir, fileName), { force: true }).catch(() => undefined)
      if (error instanceof AppError && error.code === 'TOO_LARGE') throw error
    }
  }

  throw lastError instanceof AppError
    ? lastError
    : new AppError('DOWNLOAD_FAILED', '图片下载失败或链接已过期')
}
