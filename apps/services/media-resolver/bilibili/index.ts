import { downloadExtractedAudio } from '../src/audio-download.ts'
import type { MediaSource, PlatformAdapter } from '../src/platform.ts'
import { downloadBilibiliAudio, downloadBilibiliImage, downloadBilibiliVideo } from './download.ts'
import { bilibiliParser } from './parser.ts'

export const bilibiliAdapter: PlatformAdapter = {
  ...bilibiliParser,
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
