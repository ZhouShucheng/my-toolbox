import { downloadExtractedAudio } from '../src/audio.ts'
import { config } from '../src/config.ts'
import type { PlatformAdapter } from '../src/platform.ts'
import { downloadKuaishouAudio, downloadKuaishouImage, downloadKuaishouVideo } from './download.ts'
import { resolveKuaishou } from './resolve.ts'
import { extractUrl, KUAISHOU_HOSTS } from './url.ts'

export const kuaishouAdapter: PlatformAdapter = {
  id: 'kuaishou',
  hosts: [...KUAISHOU_HOSTS],
  match(input) {
    return extractUrl(input) !== null
  },
  resolve(input, signal, options) {
    const timeoutMs = options?.direct ? config.directTimeoutMs : config.resolveTimeoutMs
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    return resolveKuaishou(input, timeout, options)
  },
  async download(item, dir, onProgress, signal) {
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(config.downloadTimeoutMs)])
    if (item.kind === 'video') {
      return downloadKuaishouVideo(
        item.source,
        dir,
        item.fileNameBase,
        onProgress,
        timeout,
        item.allowedHost
      )
    }
    if (item.kind === 'audio') {
      if (item.audioDirect) {
        try {
          return await downloadKuaishouAudio(
            [item.source, ...(item.fallbackSources ?? [])],
            dir,
            item.fileNameBase,
            onProgress,
            timeout
          )
        } catch (error) {
          if (timeout.aborted) throw error
        }
      }
      return downloadExtractedAudio(item, dir, timeout, async (videoSource, tempBase, sig) => {
        await downloadKuaishouVideo(videoSource, dir, tempBase, onProgress, sig, item.allowedHost)
      })
    }
    return downloadKuaishouImage(item.source, dir, item.fileNameBase, onProgress, timeout)
  }
}
