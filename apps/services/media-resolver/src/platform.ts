export type MediaKind = 'video' | 'image'

export type LiveUnavailableReason =
  'NO_CREDENTIAL' | 'CREDENTIAL_INVALID' | 'CAPTCHA_REQUIRED' | 'MOTION_NOT_FOUND'

export interface LiveInfo {
  detected: boolean
  motionAvailable: boolean
  provider?: 'local' | 'third-party'
  reason?: LiveUnavailableReason
}

export interface MediaSource {
  index: number
  kind: MediaKind
  label: string
  fileNameBase: string
  source: string
  allowedHost?: string
}

export interface CoverSource {
  source: string
  fileNameBase: string
}

export interface ResolvedMedia {
  platform: string
  kind: 'video' | 'images' | 'live'
  title: string
  desc?: string
  author?: string
  cover?: string
  coverSource?: CoverSource
  durationMs?: number
  live?: LiveInfo
  items: MediaSource[]
}

export interface DownloadResult {
  fileName: string
  size: number
  label?: string
}

export type ProgressFn = (loaded: number, total?: number) => void

export interface PlatformAdapter {
  id: string
  hosts: string[]
  match(input: string): boolean
  resolve(input: string, signal: AbortSignal): Promise<ResolvedMedia>
  download(
    item: MediaSource,
    dir: string,
    onProgress: ProgressFn,
    signal: AbortSignal
  ): Promise<DownloadResult>
}
