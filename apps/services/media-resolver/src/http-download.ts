import { createWriteStream } from 'node:fs'
import { open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { finished } from 'node:stream/promises'
import { config } from './config.ts'
import { AppError } from './errors.ts'
import { log } from './logger.ts'
import type { ProgressFn } from './platform.ts'

const UNIT = 1024 * 1024
const MAX_SEGMENTS = 64
const PROGRESS_INTERVAL_MS = 120
const CHECKPOINT_INTERVAL_MS = 1000

export type MediaExpectation = 'video' | 'audio' | 'image' | 'media'

export interface HttpRequestOptions {
  headers: Record<string, string>
  signal: AbortSignal
  range?: string
}

export type HttpRequest = (url: string, options: HttpRequestOptions) => Promise<Response>

export interface DownloadHttpOptions {
  url: string
  filePath: string
  headers: Record<string, string>
  signal: AbortSignal
  onProgress: ProgressFn
  request: HttpRequest
  expected?: MediaExpectation
  connections?: number
  maxBytes?: number
  /** 出错时给用户看的动作说明，例如「视频下载失败」 */
  label?: string
}

export interface DownloadHttpResult {
  size: number
  resumed: boolean
}

export interface Segment {
  /** 请求区间起点 */
  start: number
  /** 请求区间终点（不含） */
  end: number
  /** 下一次写入的绝对位置 */
  offset: number
}

interface Resource {
  url: string
  total: number
  etag: string
  lastModified: string
}

export interface Checkpoint extends Resource {
  segments: Segment[]
}

class RangeUnavailable extends Error {}
class RangeMismatch extends Error {}

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })
}

function labelOf(options: DownloadHttpOptions) {
  return options.label ?? '媒体'
}

export function classifyHttpStatus(status: number, label = '媒体'): AppError | null {
  if (status === 401 || status === 403 || status === 404 || status === 410) {
    return new AppError('URL_EXPIRED', `${label}链接已过期，请重新解析`, 422)
  }
  if (status === 429) {
    return new AppError('RATE_LIMITED', '平台暂时限流，请稍后重试', 429)
  }
  if (status === 408 || status === 504) {
    return new AppError('TIMEOUT', '平台响应超时，请稍后重试', 504)
  }
  if (status >= 500) {
    return new AppError('DOWNLOAD_FAILED', `${label}下载失败，平台返回 ${status}`, 502)
  }
  if (status >= 400) {
    return new AppError('DOWNLOAD_FAILED', `${label}下载失败，平台返回 ${status}`, 422)
  }
  return null
}

export function checkMediaResponse(
  response: Response,
  expected: MediaExpectation = 'media',
  label = '媒体'
) {
  const statusError = classifyHttpStatus(response.status, label)
  if (statusError) throw statusError

  const type = (response.headers.get('content-type') ?? '').toLowerCase()
  if (type.startsWith('text/')) {
    throw new AppError('URL_EXPIRED', `${label}链接已过期，请重新解析`, 422)
  }
  if (expected === 'video' && !type.startsWith('video/')) {
    throw new AppError('DOWNLOAD_FAILED', `${label}返回的不是视频文件`)
  }
  if (expected === 'image' && !type.startsWith('image/')) {
    throw new AppError('DOWNLOAD_FAILED', `${label}返回的不是图片文件`)
  }
  if (expected === 'audio' && !type.startsWith('audio/')) {
    throw new AppError('DOWNLOAD_FAILED', `${label}返回的不是音频文件`)
  }
}

/** 解析 Content-Range 或 Content-Length，返回总字节数 */
export function totalFromResponse(response: Response): number {
  const contentRange = response.headers.get('content-range') ?? ''
  const match = /bytes\s+\d+-\d+\/(\d+)/i.exec(contentRange)
  if (match) {
    const total = Number(match[1])
    if (Number.isFinite(total) && total >= 0) return total
  }
  const length = Number(response.headers.get('content-length') ?? 0)
  return Number.isFinite(length) && length > 0 ? length : 0
}

/** 解析 Content-Range 的起点与总长度 */
export function parseContentRange(
  value: string | null
): { start: number; end: number; total: number } | null {
  if (!value) return null
  const match = /bytes\s+(\d+)-(\d+)\/(\d+)/i.exec(value)
  if (!match) return null
  const start = Number(match[1])
  const end = Number(match[2])
  const total = Number(match[3])
  if (![start, end, total].every((item) => Number.isSafeInteger(item) && item >= 0)) return null
  if (end < start || total <= end) return null
  return { start, end, total }
}

export function planSegments(total: number, connections: number): Segment[] {
  if (!Number.isFinite(total) || total <= 0) return []
  const workers = Math.max(1, Math.min(8, Math.trunc(connections)))
  if (workers <= 1) return [{ start: 0, end: total, offset: 0 }]

  const target = Math.min(MAX_SEGMENTS, workers * 4)
  const rawSize = Math.ceil(total / target / UNIT) * UNIT
  const size = Math.max(UNIT, rawSize)
  const count = Math.ceil(total / size)
  const segments: Segment[] = []
  for (let index = 0; index < count; index += 1) {
    const start = index * size
    const end = Math.min(total, start + size)
    segments.push({ start, end, offset: start })
  }
  return segments
}

function validSegments(segments: unknown, total: number): segments is Segment[] {
  if (!Array.isArray(segments) || segments.length === 0 || segments.length > MAX_SEGMENTS) {
    return false
  }
  let expectedStart = 0
  for (const segment of segments) {
    if (!segment || typeof segment !== 'object') return false
    const { start, end, offset } = segment as Segment
    if (![start, end, offset].every((item) => Number.isSafeInteger(item))) return false
    if (start !== expectedStart || end <= start || end > total) return false
    if (offset < start || offset > end) return false
    expectedStart = end
  }
  return expectedStart === total
}

export function canResume(value: unknown, resource: Resource, fileSize: number): Checkpoint | null {
  if (!value || typeof value !== 'object') return null
  const checkpoint = value as Checkpoint
  if (
    checkpoint.url !== resource.url ||
    checkpoint.total !== resource.total ||
    checkpoint.etag !== resource.etag ||
    checkpoint.lastModified !== resource.lastModified
  ) {
    return null
  }
  if (!validSegments(checkpoint.segments, resource.total)) return null
  if (!Number.isSafeInteger(fileSize) || fileSize < 0 || fileSize > resource.total) return null
  // 没有预分配文件，未开始的段 offset 会大于当前文件大小；
  // 只有已经写过数据的段才必须落在文件大小以内。
  for (const segment of checkpoint.segments) {
    if (segment.offset > segment.start && segment.offset > fileSize) return null
  }
  return checkpoint
}

function ensureAcceptEncoding(headers: Record<string, string>) {
  return { ...headers, 'accept-encoding': 'identity' }
}

function makeRequestSignal(signal: AbortSignal, controller: AbortController) {
  const timeout = AbortSignal.timeout(config.downloadTimeoutMs)
  return { signal: AbortSignal.any([signal, controller.signal, timeout]), timeout }
}

function isRetryableStatus(status: number) {
  return status === 408 || status === 429 || status >= 500
}

function retryAfterMs(response: Response) {
  const raw = response.headers.get('retry-after')
  if (!raw) return 0
  const seconds = Number(raw)
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(30_000, seconds * 1000)
  const date = Date.parse(raw)
  if (Number.isFinite(date)) return Math.max(0, Math.min(30_000, date - Date.now()))
  return 0
}

function isAbort(error: unknown, signal: AbortSignal) {
  return signal.aborted || (error as Error)?.name === 'AbortError'
}

function asDownloadError(error: unknown, signal: AbortSignal, label: string): unknown {
  if (error instanceof RangeUnavailable) return error
  if (isAbort(error, signal)) return error
  const code = (error as NodeJS.ErrnoException)?.code
  if (code === 'ENOSPC') {
    return new AppError('DISK_FULL', '磁盘空间不足，已停止下载', 507)
  }
  if (error instanceof AppError) return error
  if ((error as Error)?.name === 'TimeoutError') {
    return new AppError('TIMEOUT', '下载超时，请稍后重试', 504)
  }
  return new AppError('DOWNLOAD_FAILED', `${label}下载失败，请重新解析`, 502)
}

function createProgress(onProgress: ProgressFn, total: number, initial = 0) {
  let loaded = initial
  let lastAt = 0
  const report = (force = false) => {
    const now = Date.now()
    if (!force && now - lastAt < PROGRESS_INTERVAL_MS) return
    lastAt = now
    onProgress(loaded, total > 0 ? total : undefined)
  }
  return {
    add(bytes: number) {
      loaded += bytes
      report()
    },
    set(value: number) {
      loaded = value
      report()
    },
    flush() {
      report(true)
    },
    get loaded() {
      return loaded
    }
  }
}

async function removePart(partPath: string) {
  await rm(partPath, { force: true }).catch(() => undefined)
  await rm(`${partPath}.json`, { force: true }).catch(() => undefined)
}

async function writeCheckpoint(path: string, checkpoint: Checkpoint) {
  const temp = `${path}.${process.pid}.tmp`
  await writeFile(temp, `${JSON.stringify(checkpoint)}\n`).catch(() => undefined)
  await rename(temp, path).catch(() => undefined)
}

async function streamResponse(
  response: Response,
  partPath: string,
  options: DownloadHttpOptions,
  total: number,
  progress: ReturnType<typeof createProgress>
): Promise<number> {
  if (!response.body) throw new AppError('DOWNLOAD_FAILED', `${labelOf(options)}响应没有内容`)
  if (total > options.maxBytes!) {
    await response.body.cancel().catch(() => undefined)
    throw new AppError('TOO_LARGE', '文件超过大小上限', 413)
  }

  const output = createWriteStream(partPath)
  try {
    for await (const chunk of response.body) {
      if (options.signal.aborted) throw new DOMException('aborted', 'AbortError')
      progress.add(chunk.byteLength)
      if (progress.loaded > options.maxBytes!) {
        throw new AppError('TOO_LARGE', '文件超过大小上限', 413)
      }
      if (!output.write(chunk)) {
        await new Promise<void>((resolve) => output.once('drain', () => resolve()))
      }
    }
    output.end()
    await finished(output)
    progress.flush()
    return progress.loaded
  } catch (error) {
    output.destroy()
    throw error
  }
}

async function singleStream(
  options: DownloadHttpOptions,
  partPath: string,
  initial?: Response
): Promise<DownloadHttpResult> {
  let response = initial
  if (!response) {
    const { signal } = makeRequestSignal(options.signal, new AbortController())
    response = await options.request(options.url, {
      headers: options.headers,
      signal
    })
  }
  try {
    checkMediaResponse(response, options.expected, labelOf(options))
  } catch (error) {
    await response.body?.cancel().catch(() => undefined)
    throw error
  }
  const total = totalFromResponse(response)
  const progress = createProgress(options.onProgress, total)
  try {
    const size = await streamResponse(response, partPath, options, total, progress)
    await rename(partPath, options.filePath)
    await rm(`${partPath}.json`, { force: true }).catch(() => undefined)
    return { size, resumed: false }
  } catch (error) {
    await removePart(partPath)
    throw asDownloadError(error, options.signal, labelOf(options))
  }
}

async function chunkedDownload(
  options: DownloadHttpOptions,
  partPath: string,
  total: number,
  resource: Resource
): Promise<DownloadHttpResult> {
  const checkpointPath = `${partPath}.json`
  const connections = Math.max(1, options.connections ?? config.downloadConnections)
  const retries = config.downloadRetries
  const controller = new AbortController()
  const progress = createProgress(options.onProgress, total)

  const existing = await stat(partPath).then(
    (info) => info.size,
    () => 0
  )
  let checkpoint: Checkpoint | null = null
  try {
    const raw = JSON.parse(await readFile(checkpointPath, 'utf8')) as unknown
    checkpoint = canResume(raw, resource, existing)
  } catch {
    checkpoint = null
  }

  if (!checkpoint && existing > 0) await removePart(partPath)
  const handle = await open(partPath, checkpoint ? 'r+' : 'w+')
  const segments = checkpoint ? checkpoint.segments : planSegments(total, connections)
  const resumed = Boolean(checkpoint)
  log.info(
    `分块下载：${labelOf(options)} ${Math.ceil(total / 1024 / 1024)} MB，${segments.length} 段，${connections} 连接${resumed ? '，从检查点继续' : ''}`
  )
  const loadedStart = segments.reduce((sum, segment) => sum + (segment.offset - segment.start), 0)
  progress.set(loadedStart)

  let failure: unknown = null
  let gateUntil = 0
  let limit = connections
  let running = 0
  let checkpointAt = Date.now()
  let checkpointWriting: Promise<void> = Promise.resolve()

  const saveCheckpoint = (force = false) => {
    const now = Date.now()
    if (!force && now - checkpointAt < CHECKPOINT_INTERVAL_MS) return
    checkpointAt = now
    const snapshot: Checkpoint = {
      ...resource,
      segments: segments.map((segment) => ({ ...segment }))
    }
    checkpointWriting = checkpointWriting
      .then(() => writeCheckpoint(checkpointPath, snapshot))
      .catch(() => undefined)
  }

  const fail = (error: unknown) => {
    if (!failure) {
      failure = asDownloadError(error, options.signal, labelOf(options))
      controller.abort()
    }
  }

  const waitForSlot = async () => {
    while (!failure && running >= limit) {
      if (gateUntil > Date.now()) {
        await sleep(Math.min(500, gateUntil - Date.now()))
      } else {
        await sleep(25)
      }
    }
    if (failure) throw failure
    running += 1
  }

  const requestSegment = async (segment: Segment) => {
    let attempt = 0
    while (!failure) {
      if (gateUntil > Date.now()) {
        await sleep(Math.min(500, gateUntil - Date.now()))
        continue
      }
      const remaining = segment.end - segment.offset
      if (remaining <= 0) return
      const { signal, timeout } = makeRequestSignal(options.signal, controller)
      let response: Response
      try {
        response = await options.request(options.url, {
          headers: options.headers,
          signal,
          range: `bytes=${segment.offset}-${segment.end - 1}`
        })
      } catch (error) {
        if (isAbort(error, options.signal) || controller.signal.aborted) throw error
        attempt += 1
        if (attempt > retries) {
          if (timeout.aborted) throw new AppError('TIMEOUT', '下载超时，请稍后重试', 504)
          throw new AppError('DOWNLOAD_FAILED', `${labelOf(options)}下载中断，请重新解析`, 502)
        }
        await sleep(300 * attempt)
        continue
      }

      if (response.status === 200) {
        await response.body?.cancel().catch(() => undefined)
        throw new RangeUnavailable()
      }
      if (response.status !== 206) {
        const statusError = classifyHttpStatus(response.status, labelOf(options))
        await response.body?.cancel().catch(() => undefined)
        if (statusError && isRetryableStatus(response.status) && attempt < retries) {
          gateUntil = Math.max(
            gateUntil,
            Date.now() + (retryAfterMs(response) || 500 * (attempt + 1))
          )
          if (response.status === 429) limit = Math.max(1, Math.floor(limit / 2))
          attempt += 1
          continue
        }
        throw statusError ?? new AppError('DOWNLOAD_FAILED', `${labelOf(options)}下载失败`)
      }

      checkMediaResponse(response, options.expected, labelOf(options))
      const range = parseContentRange(response.headers.get('content-range'))
      if (!range || range.start !== segment.offset || range.total !== total) {
        await response.body?.cancel().catch(() => undefined)
        throw new RangeMismatch('服务器返回的分段范围与请求不符')
      }

      try {
        if (!response.body) throw new AppError('DOWNLOAD_FAILED', '响应没有内容')
        for await (const chunk of response.body) {
          if (failure || options.signal.aborted) throw new DOMException('aborted', 'AbortError')
          let written = 0
          while (written < chunk.byteLength) {
            const { bytesWritten } = await handle.write(
              chunk,
              written,
              chunk.byteLength - written,
              segment.offset
            )
            written += bytesWritten
            segment.offset += bytesWritten
            progress.add(bytesWritten)
            if (progress.loaded > options.maxBytes!) {
              throw new AppError('TOO_LARGE', '文件超过大小上限', 413)
            }
          }
          saveCheckpoint()
        }
        if (segment.offset < segment.end) {
          attempt += 1
          if (attempt > retries) {
            throw new AppError('DOWNLOAD_FAILED', `${labelOf(options)}下载不完整，请重新解析`, 502)
          }
          await sleep(300 * attempt)
          continue
        }
        return
      } catch (error) {
        if (isAbort(error, options.signal) || controller.signal.aborted) throw error
        attempt += 1
        if (attempt > retries) throw error
        await sleep(300 * attempt)
      }
    }
  }

  const queue = segments.filter((segment) => segment.offset < segment.end)
  const workers = Array.from({ length: Math.min(connections, Math.max(1, queue.length)) }, () =>
    (async () => {
      while (!failure) {
        const segment = queue.shift()
        if (!segment) return
        try {
          await waitForSlot()
          try {
            await requestSegment(segment)
          } finally {
            running -= 1
          }
        } catch (error) {
          fail(error)
          return
        }
      }
    })()
  )

  try {
    await Promise.all(workers)
    saveCheckpoint(true)
    await checkpointWriting
    if (failure) throw failure
    await handle.truncate(total)
    await handle.close()
    await rename(partPath, options.filePath)
    await rm(checkpointPath, { force: true }).catch(() => undefined)
    progress.flush()
    return { size: total, resumed }
  } catch (error) {
    await handle.close().catch(() => undefined)
    if (error instanceof RangeUnavailable) {
      await removePart(partPath)
      return singleStream(options, partPath)
    }
    if (isAbort(error, options.signal)) {
      await removePart(partPath)
      throw error
    }
    // 保留 .part 与检查点，任务 TTL 内还能重试；取消 / 删除任务时会清理整个目录
    saveCheckpoint(true)
    await checkpointWriting
    throw asDownloadError(error, options.signal, labelOf(options))
  }
}

/**
 * 平台无关的媒体下载入口：
 * - 支持 Range 且文件足够大时走分块并发，写入 .part 并保存检查点
 * - 不支持 Range / 小文件 / 关闭并发时退回单流
 * - 只做字节复制，不转码
 */
export async function downloadHttp(options: DownloadHttpOptions): Promise<DownloadHttpResult> {
  if (!options.url) throw new AppError('DOWNLOAD_FAILED', '媒体地址为空')
  if (!options.filePath) throw new AppError('DOWNLOAD_FAILED', '缺少保存路径')

  options.maxBytes = options.maxBytes ?? config.maxFileBytes
  options.headers = ensureAcceptEncoding(options.headers)
  options.connections = options.connections ?? config.downloadConnections
  const partPath = `${options.filePath}.part`

  let probe: Response
  try {
    const { signal } = makeRequestSignal(options.signal, new AbortController())
    probe = await options.request(options.url, {
      headers: options.headers,
      signal,
      range: 'bytes=0-0'
    })
  } catch (error) {
    throw asDownloadError(error, options.signal, labelOf(options))
  }

  if (probe.status === 200) {
    try {
      checkMediaResponse(probe, options.expected, labelOf(options))
    } catch (error) {
      await probe.body?.cancel().catch(() => undefined)
      throw error
    }
    const total = totalFromResponse(probe)
    if (total > options.maxBytes) {
      await probe.body?.cancel().catch(() => undefined)
      throw new AppError('TOO_LARGE', '文件超过大小上限', 413)
    }
    return singleStream(options, partPath, probe)
  }

  if (probe.status !== 206) {
    const statusError = classifyHttpStatus(probe.status, labelOf(options))
    await probe.body?.cancel().catch(() => undefined)
    throw statusError ?? new AppError('DOWNLOAD_FAILED', `${labelOf(options)}下载失败`)
  }

  await probe.body?.cancel().catch(() => undefined)
  checkMediaResponse(probe, options.expected, labelOf(options))
  const total = totalFromResponse(probe)
  const contentRange = parseContentRange(probe.headers.get('content-range'))
  if (!total || !contentRange) {
    return singleStream(options, partPath)
  }
  if (total > options.maxBytes) {
    throw new AppError('TOO_LARGE', '文件超过大小上限', 413)
  }
  const connections = options.connections ?? config.downloadConnections
  if (
    connections <= 1 ||
    total < config.downloadChunkMinBytes ||
    planSegments(total, connections).length <= 1
  ) {
    return singleStream(options, partPath)
  }
  return chunkedDownload(options, partPath, total, {
    url: options.url,
    total,
    etag: probe.headers.get('etag') ?? '',
    lastModified: probe.headers.get('last-modified') ?? ''
  })
}

/** 给 Range 请求之外的普通下载用：直接拿 Response 写文件 */
export async function streamToFile(
  response: Response,
  filePath: string,
  onProgress: ProgressFn,
  signal: AbortSignal,
  maxBytes = config.maxFileBytes
): Promise<number> {
  if (!response.body) throw new AppError('DOWNLOAD_FAILED', '响应没有内容')
  const total = totalFromResponse(response)
  if (total > maxBytes) {
    await response.body.cancel().catch(() => undefined)
    throw new AppError('TOO_LARGE', '文件超过大小上限', 413)
  }
  const partPath = `${filePath}.part`
  const progress = createProgress(onProgress, total)
  try {
    const size = await streamResponse(
      response,
      partPath,
      {
        url: filePath,
        filePath,
        headers: {},
        signal,
        onProgress,
        request: async () => response,
        maxBytes
      },
      total,
      progress
    )
    await rename(partPath, filePath)
    return size
  } catch (error) {
    await removePart(partPath)
    throw asDownloadError(error, signal, '媒体')
  }
}
