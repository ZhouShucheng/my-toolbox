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
