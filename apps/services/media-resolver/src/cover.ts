import type { CoverCandidate, ResolvedMedia } from './platform.ts'

export interface CoverCandidateOptions {
  origins?: string[]
  thumb?: string
  frame?: boolean
}

/**
 * 只有视频 / 实况结果才有封面候选。
 * 候选顺序：平台原图 → ffmpeg 抽帧 → 平台缩略图；每项都先过域名白名单。
 */
export function buildCoverCandidates(
  resolved: ResolvedMedia,
  fileNameBase: string,
  isAllowedHost: (hostname: string) => boolean,
  options: CoverCandidateOptions = {}
): CoverCandidate[] {
  const wantsCover =
    resolved.kind === 'video' || resolved.kind === 'live' || resolved.live?.detected === true
  if (!wantsCover) return []

  const allowed = (url: string | undefined) => {
    if (!url) return false
    try {
      return isAllowedHost(new URL(url).hostname)
    } catch {
      return false
    }
  }

  const candidates: CoverCandidate[] = []
  for (const origin of options.origins ?? []) {
    if (allowed(origin)) candidates.push({ kind: 'origin', source: origin, fileNameBase })
  }
  if (options.frame !== false) candidates.push({ kind: 'frame', fileNameBase })
  if (allowed(options.thumb)) {
    candidates.push({ kind: 'thumb', source: options.thumb, fileNameBase })
  }
  return candidates
}
