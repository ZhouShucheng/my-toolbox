import { createWriteStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { finished } from 'node:stream/promises'
import { config } from '../src/config.ts'
import { AppError } from '../src/errors.ts'
import type { ProgressFn } from '../src/platform.ts'
import { imageUrlCandidates, isKuaishouMediaHost } from './url.ts'

export interface DownloadOutcome {
  fileName: string
  size: number
  label?: string
}

const BASE_HEADERS = {
  'user-agent': config.userAgent,
  referer: 'https://www.kuaishou.com/',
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

async function fetchMedia(
  source: string,
  signal: AbortSignal,
  allowedHost?: string
): Promise<Response> {
  let current: URL
  try {
    current = new URL(source)
  } catch {
    throw new AppError('DOWNLOAD_FAILED', '媒体地址不合法')
  }

  for (let hop = 0; hop < 4; hop += 1) {
    if (!isKuaishouMediaHost(current.hostname) && current.hostname !== allowedHost) {
      throw new AppError('DOWNLOAD_FAILED', '媒体域名不在白名单')
    }

    const response = await fetch(current, {
      headers: BASE_HEADERS,
      redirect: 'manual',
      signal
    })

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      await response.body?.cancel().catch(() => undefined)
      if (!location) throw new AppError('DOWNLOAD_FAILED', '媒体跳转缺少地址')

      try {
        current = new URL(location, current)
      } catch {
        throw new AppError('DOWNLOAD_FAILED', '媒体跳转地址不合法')
      }
      continue
    }

    return response
  }

  throw new AppError('DOWNLOAD_FAILED', '媒体跳转次数过多')
}

function imageExtension(contentType: string, source: string) {
  if (contentType.includes('png')) return 'png'
  if (contentType.includes('webp')) return 'webp'
  if (contentType.includes('gif')) return 'gif'
  if (contentType.includes('avif')) return 'avif'
  if (contentType.includes('jpeg') || contentType.includes('jpg')) return 'jpg'
  const match = /\.([a-z0-9]{2,5})(?:\?|$)/i.exec(new URL(source).pathname)
  return match?.[1]?.toLowerCase() ?? 'jpg'
}

export async function downloadKuaishouVideo(
  source: string,
  dir: string,
  fileNameBase: string,
  onProgress: ProgressFn,
  signal: AbortSignal,
  allowedHost?: string
): Promise<DownloadOutcome> {
  let response: Response
  try {
    response = await fetchMedia(source, signal, allowedHost)
  } catch (error) {
    if (signal.aborted) throw error
    if (error instanceof AppError) throw error
    throw new AppError('DOWNLOAD_FAILED', '视频下载失败，链接可能已过期')
  }

  const type = response.headers.get('content-type') ?? ''
  if (!response.ok || !type.startsWith('video/')) {
    await response.body?.cancel().catch(() => undefined)
    throw new AppError('DOWNLOAD_FAILED', '视频下载失败，链接可能已过期')
  }

  const fileName = `${fileNameBase}.mp4`
  const size = await streamToFile(response, join(dir, fileName), onProgress, signal)
  return { fileName, size }
}

export async function downloadKuaishouAudio(
  sources: string[],
  dir: string,
  fileNameBase: string,
  onProgress: ProgressFn,
  signal: AbortSignal
): Promise<DownloadOutcome> {
  let lastMessage = '音频下载失败'

  for (const source of sources) {
    try {
      const response = await fetchMedia(source, signal)
      const type = response.headers.get('content-type') ?? ''
      if (!response.ok || !type.startsWith('audio/')) {
        await response.body?.cancel().catch(() => undefined)
        lastMessage = '音频下载失败或链接已过期'
        continue
      }
      const fileName = `${fileNameBase}.m4a`
      const size = await streamToFile(response, join(dir, fileName), onProgress, signal)
      return { fileName, size }
    } catch (error) {
      if (signal.aborted) throw error
      if (error instanceof AppError && error.code === 'TOO_LARGE') throw error
      lastMessage = error instanceof Error ? error.message : lastMessage
    }
  }

  throw new AppError('DOWNLOAD_FAILED', lastMessage)
}

export async function downloadKuaishouImage(
  source: string,
  dir: string,
  fileNameBase: string,
  onProgress: ProgressFn,
  signal: AbortSignal
): Promise<DownloadOutcome> {
  const candidates = imageUrlCandidates(source)
  if (candidates.length === 0) {
    throw new AppError('DOWNLOAD_FAILED', '图片地址不在白名单')
  }

  let lastMessage = '图片下载失败'

  for (const candidate of candidates) {
    try {
      const response = await fetchMedia(candidate, signal)
      const type = response.headers.get('content-type') ?? ''
      if (!response.ok || !type.startsWith('image/')) {
        await response.body?.cancel().catch(() => undefined)
        lastMessage = '图片下载失败或链接已过期'
        continue
      }

      const fileName = `${fileNameBase}.${imageExtension(type, candidate)}`
      const size = await streamToFile(response, join(dir, fileName), onProgress, signal)
      return { fileName, size }
    } catch (error) {
      if (signal.aborted) throw error
      if (error instanceof AppError && error.code === 'TOO_LARGE') throw error
      lastMessage = error instanceof Error ? error.message : lastMessage
    }
  }

  throw new AppError('DOWNLOAD_FAILED', lastMessage)
}
