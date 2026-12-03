import type { CoverSource, ResolvedMedia } from './platform.ts'

/**
 * 视频 / 实况结果才提供封面下载；纯图文不额外下载封面。
 * 封面必须来自平台媒体白名单，避免把任意地址交给下载器。
 */
export function buildCoverSource(
  resolved: ResolvedMedia,
  fileNameBase: string,
  isAllowedHost: (hostname: string) => boolean
): CoverSource | null {
  const cover = resolved.cover
  if (!cover) return null

  const wantsCover =
    resolved.kind === 'video' || resolved.kind === 'live' || resolved.live?.detected === true
  if (!wantsCover) return null

  let hostname: string
  try {
    hostname = new URL(cover).hostname
  } catch {
    return null
  }

  if (!isAllowedHost(hostname)) return null

  return { source: cover, fileNameBase }
}
