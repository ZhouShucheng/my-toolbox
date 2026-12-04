import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { DashStream, DynamicMajor } from '../bilibili/api.ts'
import { collectDynamicImages, pickDashAudio, pickDashVideo } from '../bilibili/resolve.ts'

function stream(overrides: Partial<DashStream>): DashStream {
  return {
    id: 1,
    baseUrl: 'https://cdn.bilivideo.com/video.m4s',
    backupUrls: [],
    bandwidth: 1000,
    width: 640,
    height: 360,
    codecid: 7,
    ...overrides
  }
}

test('DASH 视频优先最大分辨率，同分辨率优先 avc', () => {
  const best = pickDashVideo([
    stream({ width: 1920, height: 1080, bandwidth: 900, codecid: 12 }),
    stream({ width: 1920, height: 1080, bandwidth: 800, codecid: 7 }),
    stream({ width: 1280, height: 720, bandwidth: 1200, codecid: 7 })
  ])
  assert.equal(best?.width, 1920)
  assert.equal(best?.codecid, 7)
  assert.equal(best?.bandwidth, 800)
})

test('DASH 画质上限过滤高于上限的流，4K 上限保留最高档', () => {
  const streams = [
    stream({ width: 3840, height: 2160, bandwidth: 5000, codecid: 12 }),
    stream({ width: 1920, height: 1080, bandwidth: 900, codecid: 7 }),
    stream({ width: 1280, height: 720, bandwidth: 700, codecid: 7 })
  ]
  assert.equal(pickDashVideo(streams, 1080)?.height, 1080)
  assert.equal(pickDashVideo(streams, 720)?.height, 720)
  assert.equal(pickDashVideo(streams, 2160)?.height, 2160)
  assert.equal(pickDashVideo(streams)?.height, 2160)
})

test('DASH 上限低于所有流时取最低档，不直接返回 null', () => {
  const streams = [stream({ width: 1920, height: 1080 }), stream({ width: 1280, height: 720 })]
  assert.equal(pickDashVideo(streams, 480)?.height, 720)
})

test('竖屏 DASH 按短边判断画质档位', () => {
  const streams = [
    stream({ width: 1080, height: 1920, bandwidth: 900 }),
    stream({ width: 720, height: 1280, bandwidth: 600 })
  ]
  assert.equal(pickDashVideo(streams, 720)?.height, 1280)
  assert.equal(pickDashVideo(streams, 1080)?.height, 1920)
})

test('DASH 音频选最高码率', () => {
  const best = pickDashAudio([
    stream({ id: 30216, bandwidth: 43_962 }),
    stream({ id: 30280, bandwidth: 203_786 })
  ])
  assert.equal(best?.id, 30280)
})

test('动态图片过滤非 B 站域名并去重', () => {
  const major: DynamicMajor = {
    draw: {
      items: [
        { src: 'http://i0.hdslb.com/a.png', width: 100, height: 200 },
        { src: 'http://i0.hdslb.com/a.png', width: 100, height: 200 },
        { src: 'https://evil.example.com/b.png', width: 1, height: 1 }
      ]
    },
    opus: { pics: [{ url: 'https://i1.hdslb.com/c.jpg', width: 300, height: 400 }] }
  }
  const images = collectDynamicImages(major)
  assert.deepEqual(
    images.map((image) => image.url),
    ['http://i0.hdslb.com/a.png', 'https://i1.hdslb.com/c.jpg']
  )
})

test('同档位按 AVC > HEVC > AV1 选编码', () => {
  const best = pickDashVideo([
    stream({ id: 80, width: 1920, height: 1080, bandwidth: 3000, codecid: 13 }),
    stream({ id: 80, width: 1920, height: 1080, bandwidth: 2000, codecid: 12 }),
    stream({ id: 80, width: 1920, height: 1080, bandwidth: 1000, codecid: 7 })
  ])
  assert.equal(best?.codecid, 7)
})

test('更高清晰度档位优先于低档位 AVC', () => {
  const best = pickDashVideo([
    stream({ id: 116, width: 1920, height: 1080, bandwidth: 900, codecid: 12 }),
    stream({ id: 80, width: 1920, height: 1080, bandwidth: 800, codecid: 7 })
  ])
  assert.equal(best?.id, 116)
  assert.equal(best?.codecid, 12)
})
