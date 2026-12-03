import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildCoverCandidates } from '../src/cover.ts'
import type { ResolvedMedia } from '../src/platform.ts'

function resolved(overrides: Partial<ResolvedMedia> = {}): ResolvedMedia {
  return {
    platform: 'douyin',
    kind: 'video',
    title: '测试',
    cover: 'https://p3.douyinpic.com/thumb.webp',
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

test('封面候选按原图、抽帧、缩略图排序', () => {
  assert.deepEqual(
    buildCoverCandidates(resolved(), 'douyin_1_cover', allowCover, {
      origins: ['https://p3.douyinpic.com/origin.webp'],
      thumb: 'https://p3.douyinpic.com/thumb.webp'
    }),
    [
      {
        kind: 'origin',
        source: 'https://p3.douyinpic.com/origin.webp',
        fileNameBase: 'douyin_1_cover'
      },
      { kind: 'frame', fileNameBase: 'douyin_1_cover' },
      {
        kind: 'thumb',
        source: 'https://p3.douyinpic.com/thumb.webp',
        fileNameBase: 'douyin_1_cover'
      }
    ]
  )
})

test('实况降级为图文但识别到实况时仍有候选', () => {
  const candidates = buildCoverCandidates(
    resolved({
      kind: 'images',
      live: { detected: true, motionAvailable: false, reason: 'MOTION_NOT_FOUND' }
    }),
    'cover',
    allowCover,
    { thumb: 'https://p3.douyinpic.com/thumb.webp' }
  )
  assert.deepEqual(
    candidates.map((candidate) => candidate.kind),
    ['frame', 'thumb']
  )
})

test('纯图文没有封面候选', () => {
  assert.deepEqual(buildCoverCandidates(resolved({ kind: 'images' }), 'cover', allowCover), [])
})

test('不在白名单的地址被丢弃', () => {
  const candidates = buildCoverCandidates(resolved(), 'cover', allowCover, {
    origins: ['https://evil.example.com/origin.webp'],
    thumb: 'https://evil.example.com/thumb.webp'
  })
  assert.deepEqual(candidates, [{ kind: 'frame', fileNameBase: 'cover' }])
})

test('可以关闭抽帧候选', () => {
  const candidates = buildCoverCandidates(resolved(), 'cover', allowCover, {
    thumb: 'https://p3.douyinpic.com/thumb.webp',
    frame: false
  })
  assert.deepEqual(
    candidates.map((candidate) => candidate.kind),
    ['thumb']
  )
})
