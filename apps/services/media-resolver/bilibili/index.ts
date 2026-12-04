import { downloadExtractedAudio } from '../src/audio.ts'
import type { MediaSource, PlatformAdapter } from '../src/platform.ts'
import { downloadBilibiliAudio, downloadBilibiliImage, downloadBilibiliVideo } from './download.ts'
import { resolveBilibili } from './resolve.ts'

const URL_PATTERN = /https?:\/\/(?:[a-z0-9-]+\.)*(?:b23\.tv|bili2233\.cn|bilibili\.com)\//i

export const bilibiliAdapter: PlatformAdapter = {
  id: 'bilibili',
  hosts: ['b23.tv', 'bili2233.cn', 'bilibili.com'],
  match(input) {
    return URL_PATTERN.test(input)
  },
  resolve(input, signal, options) {
    return resolveBilibili(input, signal, options)
  },
  async download(item, dir, onProgress, signal) {
    if (item.kind === 'audio') {
      if (item.audioDirect) {
        const result = await downloadBilibiliAudio(item, dir, onProgress, signal)
        return { fileName: result.fileName, size: result.size, label: item.label }
      }
      const result = await downloadExtractedAudio(
        item,
        dir,
        signal,
        async (videoSource, tempBase, sig) => {
          const videoItem: MediaSource = {
            ...item,
            kind: 'video',
            label: '临时视频源',
            fileNameBase: tempBase,
            source: videoSource,
            fallbackSources: undefined,
            audioSource: undefined,
            audioFallbackSources: undefined,
            extractFromBase: undefined
          }
          await downloadBilibiliVideo(videoItem, dir, () => {}, sig)
        }
      )
      return { fileName: result.fileName, size: result.size, label: result.label }
    }

    if (item.kind === 'image') {
      const result = await downloadBilibiliImage(
        item.source,
        dir,
        item.fileNameBase,
        onProgress,
        signal,
        item.allowedHost
      )
      return { fileName: result.fileName, size: result.size, label: item.label }
    }

    const result = await downloadBilibiliVideo(item, dir, onProgress, signal)
    return { fileName: result.fileName, size: result.size, label: item.label }
  }
}
