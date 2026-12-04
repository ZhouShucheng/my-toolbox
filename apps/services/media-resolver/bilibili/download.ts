import { execFile } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { finished } from 'node:stream/promises'
import { promisify } from 'node:util'
import { config } from '../src/config.ts'
import { AppError } from '../src/errors.ts'
import type { MediaSource, ProgressFn } from '../src/platform.ts'
import { isBilibiliImageHost, isBilibiliVideoHost } from './url.ts'

const execFileAsync = promisify(execFile)

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const HEADERS = {
  'user-agent': UA,
  referer: 'https://www.bilibili.com/',
  accept: '*/*'
}

export interface DownloadOutcome {
  fileName: string
  size: number
}

async function fetchAllowed(
  source: string,
  signal: AbortSignal,
  isAllowed: (hostname: string) => boolean,
  allowedHost?: string
): Promise<Response> {
  let current: URL
  try {
    current = new URL(source)
  } catch {
    throw new AppError('DOWNLOAD_FAILED', '媒体地址不合法')
  }

  for (let hop = 0; hop < 5; hop += 1) {
    if (!isAllowed(current.hostname) && current.hostname !== allowedHost) {
      throw new AppError('DOWNLOAD_FAILED', '媒体域名不在白名单')
    }

    let response: Response
    try {
      response = await fetch(current, { headers: HEADERS, redirect: 'manual', signal })
    } catch (error) {
      if (signal.aborted) throw error
      throw new AppError('DOWNLOAD_FAILED', '媒体下载失败')
    }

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

async function streamToFile(
  response: Response,
  filePath: string,
  onProgress: ProgressFn,
  signal: AbortSignal
) {
  if (!response.body) throw new AppError('DOWNLOAD_FAILED', '响应没有内容')
  const type = response.headers.get('content-type') ?? ''
  if (!response.ok || type.startsWith('text/')) {
    await response.body.cancel().catch(() => undefined)
    throw new AppError('DOWNLOAD_FAILED', '媒体下载失败或链接已过期')
  }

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
      loaded += chunk.length
      if (loaded > config.maxFileBytes) {
        throw new AppError('TOO_LARGE', '文件超过大小上限', 413)
      }
      onProgress(loaded, total)
      if (!output.write(chunk)) {
        await new Promise<void>((resolve) => output.once('drain', resolve))
      }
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

async function downloadTo(
  source: string,
  filePath: string,
  onProgress: ProgressFn,
  signal: AbortSignal,
  allowedHost?: string
) {
  const response = await fetchAllowed(source, signal, isBilibiliVideoHost, allowedHost)
  return streamToFile(response, filePath, onProgress, signal)
}

/** B 站主地址可能指向不可达的边缘节点，失败时依次尝试官方下发的备用地址 */
async function downloadFirstAvailable(
  sources: string[],
  filePath: string,
  onProgress: ProgressFn,
  signal: AbortSignal,
  allowedHost?: string
) {
  let lastError: unknown
  for (const source of sources) {
    try {
      return await downloadTo(source, filePath, onProgress, signal, allowedHost)
    } catch (error) {
      if (signal.aborted) throw error
      lastError = error
      await rm(filePath, { force: true }).catch(() => undefined)
    }
  }
  throw lastError ?? new AppError('DOWNLOAD_FAILED', '没有可用的媒体地址')
}

async function muxDash(
  videoName: string,
  audioName: string,
  outputName: string,
  dir: string,
  signal: AbortSignal
) {
  try {
    await execFileAsync(
      'ffmpeg',
      ['-y', '-i', videoName, '-i', audioName, '-c', 'copy', '-movflags', '+faststart', outputName],
      { cwd: dir, timeout: 10 * 60_000, signal }
    )
  } catch (error) {
    if (signal.aborted) throw error
    throw new AppError('DOWNLOAD_FAILED', '音视频合流失败')
  }
}

async function concatParts(
  partNames: string[],
  outputName: string,
  dir: string,
  signal: AbortSignal
) {
  const listName = 'concat.txt'
  await writeFile(join(dir, listName), `${partNames.map((name) => `file '${name}'`).join('\n')}\n`)
  try {
    await execFileAsync(
      'ffmpeg',
      ['-y', '-f', 'concat', '-safe', '0', '-i', listName, '-c', 'copy', outputName],
      { cwd: dir, timeout: 10 * 60_000, signal }
    )
  } catch (error) {
    if (signal.aborted) throw error
    throw new AppError('DOWNLOAD_FAILED', '视频分段拼接失败')
  }
}

export async function downloadBilibiliVideo(
  item: MediaSource,
  dir: string,
  onProgress: ProgressFn,
  signal: AbortSignal
): Promise<DownloadOutcome> {
  const fileName = `${item.fileNameBase}.mp4`

  if (item.segmentSources && item.segmentSources.length > 1) {
    const parts: string[] = []
    try {
      for (const [index, source] of item.segmentSources.entries()) {
        const partName = `part-${index + 1}.mp4`
        await downloadTo(source, join(dir, partName), onProgress, signal, item.allowedHost)
        parts.push(partName)
      }
      await concatParts(parts, fileName, dir, signal)
    } finally {
      await Promise.all(parts.map((name) => rm(join(dir, name), { force: true })))
    }
    return { fileName, size: (await stat(join(dir, fileName))).size }
  }

  if (item.audioSource) {
    const videoName = 'dash-video.m4s'
    const audioName = 'dash-audio.m4s'
    try {
      await downloadFirstAvailable(
        [item.source, ...(item.fallbackSources ?? [])],
        join(dir, videoName),
        onProgress,
        signal,
        item.allowedHost
      )
      await downloadFirstAvailable(
        [item.audioSource, ...(item.audioFallbackSources ?? [])],
        join(dir, audioName),
        onProgress,
        signal,
        item.allowedHost
      )
      await muxDash(videoName, audioName, fileName, dir, signal)
    } finally {
      await rm(join(dir, videoName), { force: true }).catch(() => undefined)
      await rm(join(dir, audioName), { force: true }).catch(() => undefined)
    }
    return { fileName, size: (await stat(join(dir, fileName))).size }
  }

  const size = await downloadFirstAvailable(
    [item.source, ...(item.fallbackSources ?? [])],
    join(dir, fileName),
    onProgress,
    signal,
    item.allowedHost
  )
  return { fileName, size }
}

/** DASH 音频流本身是 aac，按字节复制保存为 .m4a */
export async function downloadBilibiliAudio(
  item: MediaSource,
  dir: string,
  onProgress: ProgressFn,
  signal: AbortSignal
): Promise<DownloadOutcome> {
  const fileName = `${item.fileNameBase}.m4a`
  const outputPath = join(dir, fileName)
  let lastError: unknown

  for (const source of [item.source, ...(item.fallbackSources ?? [])]) {
    try {
      const response = await fetchAllowed(source, signal, isBilibiliVideoHost, item.allowedHost)
      const size = await streamToFile(response, outputPath, onProgress, signal)
      return { fileName, size }
    } catch (error) {
      if (signal.aborted) throw error
      lastError = error
      await rm(outputPath, { force: true }).catch(() => undefined)
    }
  }
  throw lastError ?? new AppError('DOWNLOAD_FAILED', '音频下载失败')
}

export async function downloadBilibiliImage(
  source: string,
  dir: string,
  fileNameBase: string,
  onProgress: ProgressFn,
  signal: AbortSignal,
  allowedHost?: string
): Promise<DownloadOutcome> {
  const response = await fetchAllowed(source, signal, isBilibiliImageHost, allowedHost)
  const type = response.headers.get('content-type') ?? ''
  const rawExtension = (() => {
    if (type.includes('png')) return 'png'
    if (type.includes('webp')) return 'webp'
    if (type.includes('gif')) return 'gif'
    return 'jpg'
  })()
  const fileName = `${fileNameBase}.${rawExtension}`
  const size = await streamToFile(response, join(dir, fileName), onProgress, signal)
  return { fileName, size }
}

export { fetchAllowed, streamToFile }
