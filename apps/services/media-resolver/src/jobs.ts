import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { AppError } from './errors.ts'
import { config, paths } from './config.ts'
import { log } from './logger.ts'
import type {
  CoverSourceKind,
  LiveInfo,
  MediaKind,
  PlatformAdapter,
  ResolvedMedia
} from './platform.ts'

const execFileAsync = promisify(execFile)

export type JobStatus = 'queued' | 'resolving' | 'downloading' | 'ready' | 'failed' | 'canceled'
export type MediaState = 'pending' | 'downloading' | 'ready' | 'failed'

export interface JobMedia {
  index: number
  kind: MediaKind
  label: string
  fileName: string
  size: number
  state: MediaState
}

export interface JobCover {
  fileName: string
  size: number
  state: 'ready' | 'failed'
  source: CoverSourceKind | null
  width: number | null
  height: number | null
}

export interface QualityNotice {
  code: 'HIGHER_CAP_FALLBACK'
  maxHeight: number
}

export interface JobRecord {
  id: string
  input: string
  adapter: PlatformAdapter
  maxHeight?: number
  qualityNotice: QualityNotice | null
  status: JobStatus
  progress: number
  createdAt: number
  updatedAt: number
  error: { code: string; message: string } | null
  resolved: ResolvedMedia | null
  media: JobMedia[]
  cover: JobCover | null
  fileToken: string
  dir: string
  controller: AbortController
}

export interface PublicJob {
  id: string
  status: JobStatus
  progress: number
  createdAt: number
  updatedAt: number
  error: { code: string; message: string } | null
  result: null | {
    platform: string
    kind: 'video' | 'images' | 'live'
    title: string
    desc?: string
    author?: string
    cover?: string
    durationMs?: number
    live?: LiveInfo
    qualityNotice: QualityNotice | null
    media: Array<{
      index: number
      kind: MediaKind
      label: string
      fileName: string
      size: number
      state: MediaState
      url: string | null
    }>
    coverDownload: null | {
      fileName: string
      size: number
      state: 'ready' | 'failed'
      source: CoverSourceKind | null
      width: number | null
      height: number | null
      url: string | null
    }
  }
}

const jobs = new Map<string, JobRecord>()
const queue: string[] = []
let running = false
let sweeper: ReturnType<typeof setInterval> | null = null

export function createJob(input: string, adapter: PlatformAdapter, maxHeight?: number) {
  const id = `job_${randomBytes(8).toString('hex')}`
  const now = Date.now()
  const job: JobRecord = {
    id,
    input,
    adapter,
    maxHeight,
    qualityNotice: null,
    status: 'queued',
    progress: 0,
    createdAt: now,
    updatedAt: now,
    error: null,
    resolved: null,
    media: [],
    cover: null,
    fileToken: randomBytes(16).toString('base64url'),
    dir: join(paths.tmp, id),
    controller: new AbortController()
  }
  jobs.set(id, job)
  void mkdir(job.dir, { recursive: true })
  return job
}

export function getJob(id: string) {
  return jobs.get(id) ?? null
}

export function queueLength() {
  return queue.length
}

export function enqueue(job: JobRecord) {
  queue.push(job.id)
  void pump()
}

export function cancelJob(id: string) {
  const job = jobs.get(id)
  if (!job) return false
  job.controller.abort()
  if (job.status === 'queued') {
    job.status = 'canceled'
    job.updatedAt = Date.now()
  }
  return true
}

export async function removeJob(id: string) {
  const job = jobs.get(id)
  if (!job) return
  cancelJob(id)
  jobs.delete(id)
  await rm(job.dir, { recursive: true, force: true }).catch(() => undefined)
}

export function shutdownJobs() {
  for (const job of jobs.values()) job.controller.abort()
  if (sweeper) clearInterval(sweeper)
}

export async function cleanupTmpOnStartup() {
  const entries = await readdir(paths.tmp).catch(() => [] as string[])
  for (const entry of entries) {
    await rm(join(paths.tmp, entry), { recursive: true, force: true }).catch(() => undefined)
  }
  if (entries.length > 0) log.info(`已清理 ${entries.length} 个上次遗留的临时目录`)
}

export function startSweeper() {
  if (sweeper) return
  sweeper = setInterval(() => {
    void sweep()
  }, 60_000)
  sweeper.unref()
}

async function sweep() {
  const now = Date.now()
  for (const job of jobs.values()) {
    if (['queued', 'resolving', 'downloading'].includes(job.status)) continue
    if (now - job.updatedAt > config.jobTtlMs) await removeJob(job.id)
  }
}

async function pump() {
  if (running) return
  running = true
  try {
    while (queue.length > 0) {
      const id = queue.shift()
      if (!id) continue
      const job = jobs.get(id)
      if (!job || job.status === 'canceled') continue
      await runJob(job)
    }
  } finally {
    running = false
  }
}

async function extractFrame(videoPath: string, outputPath: string, signal: AbortSignal) {
  await execFileAsync(
    'ffmpeg',
    ['-y', '-ss', '0.5', '-i', videoPath, '-frames:v', '1', '-q:v', '2', outputPath],
    { timeout: 30_000, signal }
  )
}

async function readMediaSize(filePath: string): Promise<{ width: number; height: number } | null> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height',
        '-of',
        'csv=p=0',
        filePath
      ],
      { timeout: 15_000 }
    )
    const [rawWidth, rawHeight] = String(stdout)
      .trim()
      .split(/[,\s]+/)
    const width = Number(rawWidth)
    const height = Number(rawHeight)
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
      return null
    return { width, height }
  } catch {
    return null
  }
}

async function runJob(job: JobRecord) {
  const signal = job.controller.signal
  try {
    job.status = 'resolving'
    job.updatedAt = Date.now()

    const resolved = await job.adapter.resolve(job.input, signal, {
      maxHeight: job.maxHeight
    })
    if (resolved.items.length === 0) throw new AppError('NO_MEDIA', '没有找到可下载的内容', 422)

    job.resolved = resolved
    if (resolved.qualityFallback && job.maxHeight) {
      job.qualityNotice = { code: 'HIGHER_CAP_FALLBACK', maxHeight: job.maxHeight }
    }
    job.media = resolved.items.map((item) => ({
      index: item.index,
      kind: item.kind,
      label: item.label,
      fileName: item.fileNameBase,
      size: 0,
      state: 'pending'
    }))
    job.status = 'downloading'
    job.progress = 0
    job.updatedAt = Date.now()

    const totalItems = resolved.items.length
    let finished = 0

    for (const item of resolved.items) {
      throwIfAborted(signal)
      const media = job.media.find((entry) => entry.index === item.index)
      if (!media) continue
      media.state = 'downloading'

      const result = await job.adapter.download(
        item,
        job.dir,
        (loaded, total) => {
          media.size = loaded
          if (total && total > 0) {
            const current = Math.min(0.99, loaded / total)
            job.progress = Math.min(99, Math.round(((finished + current) / totalItems) * 100))
          }
          job.updatedAt = Date.now()
        },
        signal
      )

      media.state = 'ready'
      media.fileName = result.fileName
      media.size = result.size
      if (result.label) media.label = result.label
      if (
        media.kind === 'video' &&
        !job.qualityNotice &&
        job.maxHeight &&
        result.availableMaxHeight &&
        result.availableMaxHeight < job.maxHeight
      ) {
        job.qualityNotice = { code: 'HIGHER_CAP_FALLBACK', maxHeight: job.maxHeight }
      }
      if (media.kind === 'video') {
        const size = await readMediaSize(join(job.dir, result.fileName))
        if (size) {
          media.label = `${size.width}×${size.height}`
          const dot = result.fileName.lastIndexOf('.')
          const base = dot > 0 ? result.fileName.slice(0, dot) : result.fileName
          const extension = dot > 0 ? result.fileName.slice(dot) : ''
          const renamed = `${base.replace(/_\d+p$/i, '')}_${size.width}×${size.height}${extension}`
          if (renamed !== result.fileName) {
            await rename(join(job.dir, result.fileName), join(job.dir, renamed))
            media.fileName = renamed
          }
        }
      }
      finished += 1
      job.progress = Math.min(99, Math.round((finished / totalItems) * 100))
      job.updatedAt = Date.now()
    }

    const candidates = resolved.coverCandidates ?? []
    for (const candidate of candidates) {
      throwIfAborted(signal)
      try {
        if (candidate.kind === 'frame') {
          const video = job.media.find((media) => media.kind === 'video' && media.state === 'ready')
          if (!video) continue
          const fileName = `${candidate.fileNameBase}.jpg`
          await extractFrame(join(job.dir, video.fileName), join(job.dir, fileName), signal)
          const size = await readMediaSize(join(job.dir, fileName))
          job.cover = {
            fileName,
            size: (await stat(join(job.dir, fileName))).size,
            state: 'ready',
            source: 'frame',
            width: size?.width ?? null,
            height: size?.height ?? null
          }
          break
        }

        if (!candidate.source) continue
        const cover = await job.adapter.download(
          {
            index: -1,
            kind: 'image',
            label: '封面',
            fileNameBase: candidate.fileNameBase,
            source: candidate.source
          },
          job.dir,
          () => {},
          signal
        )
        const measured = await readMediaSize(join(job.dir, cover.fileName))
        job.cover = {
          fileName: cover.fileName,
          size: cover.size,
          state: 'ready',
          source: candidate.kind,
          width: measured?.width ?? null,
          height: measured?.height ?? null
        }
        break
      } catch (error) {
        if (signal.aborted) throw error
      }
    }
    if (candidates.length > 0 && !job.cover) {
      job.cover = {
        fileName: '',
        size: 0,
        state: 'failed',
        source: null,
        width: null,
        height: null
      }
    }

    job.status = 'ready'
    job.progress = 100
    job.updatedAt = Date.now()
    log.info(`任务 ${job.id} 完成：${job.resolved.title.slice(0, 40)}`)
  } catch (error) {
    if (signal.aborted) {
      job.status = 'canceled'
      job.error = { code: 'CANCELED', message: '任务已取消' }
    } else {
      const appError =
        error instanceof AppError
          ? error
          : (error as Error)?.name === 'TimeoutError'
            ? new AppError('TIMEOUT', '平台响应超时', 504)
            : new AppError('INTERNAL', '解析失败，请稍后重试')
      job.status = 'failed'
      job.error = { code: appError.code, message: appError.message }
      log.warn(`任务 ${job.id} 失败：${appError.code} ${appError.message}`)
    }
    job.updatedAt = Date.now()
  }
}

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException('aborted', 'AbortError')
}

export function toPublicJob(job: JobRecord): PublicJob {
  return {
    id: job.id,
    status: job.status,
    progress: job.progress,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    error: job.error,
    result: job.resolved
      ? {
          platform: job.resolved.platform,
          kind: job.resolved.kind,
          title: job.resolved.title,
          desc: job.resolved.desc,
          author: job.resolved.author,
          cover: job.resolved.cover,
          durationMs: job.resolved.durationMs,
          live: job.resolved.live,
          qualityNotice: job.qualityNotice,
          media: job.media.map((media) => ({
            index: media.index,
            kind: media.kind,
            label: media.label,
            fileName: media.fileName,
            size: media.size,
            state: media.state,
            url:
              job.status === 'ready' && media.state === 'ready'
                ? `/api/jobs/${job.id}/file?index=${media.index}&token=${job.fileToken}`
                : null
          })),
          coverDownload: job.cover
            ? {
                fileName: job.cover.fileName,
                size: job.cover.size,
                state: job.cover.state,
                source: job.cover.source,
                width: job.cover.width,
                height: job.cover.height,
                url:
                  job.status === 'ready' && job.cover.state === 'ready'
                    ? `/api/jobs/${job.id}/cover?token=${job.fileToken}`
                    : null
              }
            : null
        }
      : null
  }
}

export function findMedia(job: JobRecord, index: number, fileName: string) {
  return job.media.find((media) => media.index === index && media.fileName === fileName) ?? null
}
