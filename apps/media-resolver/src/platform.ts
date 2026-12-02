export type MediaKind = 'video' | 'image'

export interface MediaSource {
  index: number
  kind: MediaKind
  label: string
  fileNameBase: string
  source: string
}

export interface ResolvedMedia {
  platform: string
  kind: 'video' | 'images'
  title: string
  desc?: string
  author?: string
  cover?: string
  durationMs?: number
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
