import type { MediaSource } from './platform.ts'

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
