import { execFile } from 'node:child_process'
import { readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { config } from './config.ts'
import { AppError } from './errors.ts'
import type { DownloadResult, MediaSource } from './platform.ts'

const execFileAsync = promisify(execFile)

export const DIRECT_AUDIO_LABEL = '音频（AAC）'
export const EXTRACTED_AUDIO_LABEL = '音频（AAC_抽轨）'

export interface LiveMotionSource {
  source: string
  label: string
  allowedHost?: string
  durationMs?: number
}

/** 实况动图追加为 video + 音频条目，返回动图总时长（毫秒） */
export function appendLiveMedia(
  items: MediaSource[],
  motions: LiveMotionSource[],
  fileNamePrefix: string
): number {
  let motionMs = 0
  motions.forEach((video, index) => {
    const base = `${fileNamePrefix}_live${index + 1}`
    motionMs += video.durationMs ?? 0
    items.push({
      index: items.length,
      kind: 'video',
      label: video.label,
      fileNameBase: base,
      source: video.source,
      allowedHost: video.allowedHost
    })
    items.push({
      index: items.length,
      kind: 'audio',
      label: EXTRACTED_AUDIO_LABEL,
      fileNameBase: `${base}_音频`,
      source: video.source,
      extractFromBase: base
    })
  })
  return motionMs
}

/** 找同任务里已下载好的视频（jobs.ts 会把它重命名为 <前缀>_宽×高.mp4） */
export async function findLocalVideo(dir: string, base: string): Promise<string | null> {
  const names = await readdir(dir).catch(() => [])
  const matches = names.filter((name) => name.startsWith(base) && name.endsWith('.mp4'))
  if (matches.length === 0) return null

  const candidates = await Promise.all(
    matches.map(async (name) => ({
      name,
      mtime: (await stat(join(dir, name)).catch(() => null))?.mtimeMs ?? 0
    }))
  )
  candidates.sort((left, right) => right.mtime - left.mtime)
  return join(dir, candidates[0].name)
}

/** 无损抽轨：只换容器、不重新编码 */
export async function extractAudioFromVideo(
  videoPath: string,
  outputPath: string,
  signal: AbortSignal
): Promise<number> {
  try {
    const probe = await execFileAsync(
      config.ffprobePath,
      [
        '-v',
        'error',
        '-select_streams',
        'a:0',
        '-show_entries',
        'stream=codec_name',
        '-of',
        'csv=p=0',
        videoPath
      ],
      { timeout: 15_000, signal }
    )
    if (!probe.stdout.trim()) throw new AppError('NO_MEDIA', '视频没有音轨', 422)

    await execFileAsync(
      config.ffmpegPath,
      ['-y', '-i', videoPath, '-vn', '-c:a', 'copy', '-movflags', '+faststart', outputPath],
      { timeout: config.downloadTimeoutMs, signal }
    )
    return (await stat(outputPath)).size
  } catch (error) {
    if (signal.aborted) throw error
    await rm(outputPath, { force: true }).catch(() => undefined)
    if (error instanceof AppError) throw error
    throw new AppError('FFMPEG_FAILED', '音频抽取失败')
  }
}

/**
 * 音频项走抽轨：优先复用已下载的视频；没有时按需下载一次到临时文件。
 * downloadVideo 由平台适配器提供，负责把视频源字节写到 dir/<临时前缀>*.mp4。
 */
export async function downloadExtractedAudio(
  item: MediaSource,
  dir: string,
  signal: AbortSignal,
  downloadVideo: (videoSource: string, tempBase: string, signal: AbortSignal) => Promise<void>
): Promise<DownloadResult> {
  const fileName = `${item.fileNameBase}.m4a`
  const outputPath = join(dir, fileName)

  let sourcePath = item.extractFromBase ? await findLocalVideo(dir, item.extractFromBase) : null
  let tempBase: string | null = null
  if (!sourcePath) {
    tempBase = `audio-source-${item.index}-${Date.now()}`
    await downloadVideo(item.extractVideoSource ?? item.source, tempBase, signal)
    sourcePath = await findLocalVideo(dir, tempBase)
  }

  try {
    if (!sourcePath) throw new AppError('DOWNLOAD_FAILED', '没有可抽取音频的视频')
    const size = await extractAudioFromVideo(sourcePath, outputPath, signal)
    return { fileName, size, label: EXTRACTED_AUDIO_LABEL }
  } finally {
    if (tempBase) {
      const names = await readdir(dir).catch(() => [])
      await Promise.all(
        names
          .filter((name) => name.startsWith(tempBase))
          .map((name) => rm(join(dir, name), { force: true }).catch(() => undefined))
      )
    }
  }
}
