import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bilibiliCodecRank, codecRank } from '../src/codec.ts'

test('编码优先级：AVC > HEVC > AV1 > VP9 > VP8', () => {
  assert.ok(codecRank('avc1.640028') < codecRank('hev1.1.6'))
  assert.ok(codecRank('h264') < codecRank('h265'))
  assert.ok(codecRank('HEVC') < codecRank('av01.0.08M'))
  assert.ok(codecRank('av1') < codecRank('vp09'))
  assert.ok(codecRank('vp9') < codecRank('vp8'))
  assert.equal(codecRank(undefined), 5)
  assert.equal(codecRank('unknown'), 5)
})

test('B 站 codecid：7=AVC、12=HEVC、13=AV1', () => {
  assert.equal(bilibiliCodecRank(7), 0)
  assert.equal(bilibiliCodecRank(12), 1)
  assert.equal(bilibiliCodecRank(13), 2)
  assert.equal(bilibiliCodecRank(99), 5)
})
