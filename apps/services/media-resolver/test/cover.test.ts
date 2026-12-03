import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildCoverSource } from '../src/cover.ts'
import type { ResolvedMedia } from '../src/platform.ts'

function resolved(overrides: Partial<ResolvedMedia> = {}): ResolvedMedia {
  return {
    platform: 'douyin',
    kind: 'video',
    title: '测试',
    cover: 'https://p3.douyinpic.com/cover.webp',
    items: [
      {
        index: 0,
        kind: 'video',
        label: '1080p',
        fileNameBase: 'douyin_1',
        source: 'https://v.douyin.com/1.mp4'
      }
    ],
    ...overrides
  }
}

const allowCover = (hostname: string) => hostname.endsWith('.douyinpic.com')

test('视频结果生成封面下载', () => {
  assert.deepEqual(buildCoverSource(resolved(), 'douyin_1_cover', allowCover), {
    source: 'https://p3.douyinpic.com/cover.webp',
    fileNameBase: 'douyin_1_cover'
  })
})

test('实况结果生成封面下载', () => {
  const live = resolved({
    kind: 'live',
    live: { detected: true, motionAvailable: true }
  })
  assert.ok(buildCoverSource(live, 'cover', allowCover))
})

test('实况降级为图文但识别到实况也生成封面', () => {
  const live = resolved({
    kind: 'images',
    live: { detected: true, motionAvailable: false, reason: 'MOTION_NOT_FOUND' }
  })
  assert.ok(buildCoverSource(live, 'cover', allowCover))
})

test('纯图文不生成封面下载', () => {
  assert.equal(buildCoverSource(resolved({ kind: 'images' }), 'cover', allowCover), null)
})

test('没有封面、坏地址或域名不在白名单时不生成', () => {
  assert.equal(buildCoverSource(resolved({ cover: undefined }), 'cover', allowCover), null)
  assert.equal(
    buildCoverSource(resolved({ cover: 'https://evil.example.com/a.webp' }), 'cover', allowCover),
    null
  )
  assert.equal(buildCoverSource(resolved({ cover: 'not a url' }), 'cover', allowCover), null)
})
