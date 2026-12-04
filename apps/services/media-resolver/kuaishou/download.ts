import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { config } from '../src/config.ts'
import { AppError } from '../src/errors.ts'
import { checkMediaResponse, downloadHttp, streamToFile } from '../src/http-download.ts'
import type { ProgressFn } from '../src/platform.ts'
import { imageUrlCandidates, isKuaishouMediaHost } from './url.ts'

export interface DownloadOutcome {
  fileName: string
  size: number
  label?: string
}

const BASE_HEADERS = {
  'user-agent': config.userAgent,
  'accept-encoding': 'identity',
  referer: 'https://www.kuaishou.com/',
  accept: '*/*'
}

async function fetchMedia(
  source: string,
  signal: AbortSignal,
  allowedHost?: string,
  range?: string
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
      headers: range ? { ...BASE_HEADERS, range } : BASE_HEADERS,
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

function requestKuaishou(allowedHost?: string) {
  return (
    url: string,
    init: { headers: Record<string, string>; signal: AbortSignal; range?: string }
  ) => fetchMedia(url, init.signal, allowedHost, init.range)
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
  const fileName = `${fileNameBase}.mp4`
  try {
    const result = await downloadHttp({
      url: source,
      filePath: join(dir, fileName),
      headers: BASE_HEADERS,
      onProgress,
      signal,
      request: requestKuaishou(allowedHost),
      expected: 'video',
      label: '视频'
    })
    return { fileName, size: result.size }
  } catch (error) {
    if (signal.aborted) throw error
    if (error instanceof AppError) throw error
    throw new AppError('DOWNLOAD_FAILED', '视频下载失败，链接可能已过期')
  }
}

export async function downloadKuaishouAudio(
  sources: string[],
  dir: string,
  fileNameBase: string,
  onProgress: ProgressFn,
  signal: AbortSignal
): Promise<DownloadOutcome> {
  let lastMessage = '音频下载失败'
  const fileName = `${fileNameBase}.m4a`

  for (const source of sources) {
    try {
      const result = await downloadHttp({
        url: source,
        filePath: join(dir, fileName),
        headers: BASE_HEADERS,
        onProgress,
        signal,
        request: requestKuaishou(),
        expected: 'audio',
        label: '音频'
      })
      return { fileName, size: result.size }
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
    let fileName = ''
    try {
      const response = await fetchMedia(candidate, signal)
      checkMediaResponse(response, 'image', '图片')
      const type = response.headers.get('content-type') ?? ''
      fileName = `${fileNameBase}.${imageExtension(type, candidate)}`
      const size = await streamToFile(response, join(dir, fileName), onProgress, signal)
      return { fileName, size }
    } catch (error) {
      if (signal.aborted) throw error
      if (fileName) await rm(join(dir, fileName), { force: true }).catch(() => undefined)
      if (error instanceof AppError && error.code === 'TOO_LARGE') throw error
      lastMessage = error instanceof Error ? error.message : lastMessage
    }
  }

  throw new AppError('DOWNLOAD_FAILED', lastMessage)
}
