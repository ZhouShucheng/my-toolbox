import assert from 'node:assert/strict'
import { test } from 'node:test'
import { enrichDouyinDirect } from '../douyin/direct.ts'
import type { ResolvedMedia } from '../src/platform.ts'

test('抖音 CDN 探测失败时仍返回播放地址，交给客户端跟随 302', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('blocked', { status: 403 })
  try {
    const resolved: ResolvedMedia = {
      platform: 'douyin',
      kind: 'video',
      title: '测试',
      items: [
        {
          index: 0,
          kind: 'video',
          label: '待下载',
          fileNameBase: 'base',
          source: 'video-id'
        },
        {
          index: 1,
          kind: 'audio',
          label: '音频（AAC_抽轨）',
          fileNameBase: 'base_音频',
          source: 'video-id',
          extractFromBase: 'base'
        }
      ]
    }

    await enrichDouyinDirect(resolved, 1080, AbortSignal.timeout(2000))
    assert.match(resolved.items[0]?.direct?.openUrl ?? '', /aweme\/v1\/play/)
    assert.equal(resolved.items[0]?.direct?.fetchUrl, undefined)
    assert.equal(resolved.items[1]?.direct?.reason, 'AUDIO_REQUIRES_FFMPEG')
  } finally {
    globalThis.fetch = originalFetch
  }
})
