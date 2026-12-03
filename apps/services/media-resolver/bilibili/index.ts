import type { PlatformAdapter } from '../src/platform.ts'
import { downloadBilibiliImage, downloadBilibiliVideo } from './download.ts'
import { resolveBilibili } from './resolve.ts'

const URL_PATTERN = /https?:\/\/(?:[a-z0-9-]+\.)*(?:b23\.tv|bili2233\.cn|bilibili\.com)\//i

export const bilibiliAdapter: PlatformAdapter = {
  id: 'bilibili',
  hosts: ['b23.tv', 'bili2233.cn', 'bilibili.com'],
  match(input) {
    return URL_PATTERN.test(input)
  },
  resolve(input, signal) {
    return resolveBilibili(input, signal)
  },
  async download(item, dir, onProgress, signal) {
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
