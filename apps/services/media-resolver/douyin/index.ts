import { downloadExtractedAudio } from '../src/audio.ts'
import { config } from '../src/config.ts'
import type { PlatformAdapter } from '../src/platform.ts'
import { downloadDouyinImage, downloadDouyinVideo } from './download.ts'
import { resolveDouyin } from './resolve.ts'
import { DOUYIN_HOSTS, extractUrl } from './url.ts'

export const douyinAdapter: PlatformAdapter = {
  id: 'douyin',
  hosts: [...DOUYIN_HOSTS],
  match(input) {
    return extractUrl(input) !== null
  },
  resolve(input, signal, options) {
    const timeoutMs = options?.direct ? config.directTimeoutMs : config.resolveTimeoutMs
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    return resolveDouyin(input, timeout, options)
  },
  download(item, dir, onProgress, signal) {
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(config.downloadTimeoutMs)])
    if (item.kind === 'video') {
      return downloadDouyinVideo(
        item.source,
        dir,
        item.fileNameBase,
        onProgress,
        timeout,
        item.allowedHost,
        item.maxHeight
      )
    }
    if (item.kind === 'audio') {
      return downloadExtractedAudio(item, dir, timeout, async (videoSource, tempBase, sig) => {
        await downloadDouyinVideo(
          videoSource,
          dir,
          tempBase,
          onProgress,
          sig,
          item.allowedHost,
          item.maxHeight
        )
      })
    }
    return downloadDouyinImage(item.source, dir, item.fileNameBase, onProgress, timeout)
  }
}
