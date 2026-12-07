import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const dataDir = await mkdtemp(join(tmpdir(), 'media-live-'))
process.env.DATA_DIR = dataDir
after(async () => {
  await rm(dataDir, { recursive: true, force: true })
})

const { buildLiveMediaSource, getDouyinLive, isLivePhotoDetailImage, signWebDetailUrl } =
  await import('../douyin/live.ts')
const { getCredential } = await import('../src/credentials.ts')
const { nodeHost } = await import('../src/host-node.ts')
const { buildLiveMediaSource: buildKuaishouLiveMediaSource, isKuaishouLivePhoto } =
  await import('../kuaishou/live.ts')

test('只有 Web 详情字段能识别抖音实况', () => {
  assert.equal(isLivePhotoDetailImage({ video: {} }), true)
  assert.equal(isLivePhotoDetailImage({ live_photo_type: 1 }), true)
  assert.equal(isLivePhotoDetailImage({ clip_type: 1 }), true)
  assert.equal(
    isLivePhotoDetailImage({
      url_list: ['https://p26-sign.douyinpic.com/a~tplv-dy-lqen-new:1660:2142:q80.webp']
    }),
    false
  )
})

test('识别快手实况单图', () => {
  const photo = {
    photoType: 'SINGLE_PICTURE',
    ext_params: { single: { music: '/ufile/atlas/a.m4a' } }
  }
  assert.equal(isKuaishouLivePhoto(photo), true)
  assert.equal(isKuaishouLivePhoto({ photoType: 'SINGLE_PICTURE' }), false)
  assert.equal(isKuaishouLivePhoto({ photoType: 'VIDEO' }), false)
})

test('动图视频映射为 video 项', () => {
  assert.deepEqual(
    buildLiveMediaSource({ source: 'https://x.mp4', label: '实况动图 1' }, 1, 'base'),
    {
      index: 1,
      kind: 'video',
      label: '实况动图 1',
      fileNameBase: 'base',
      source: 'https://x.mp4',
      allowedHost: undefined
    }
  )
  assert.deepEqual(
    buildKuaishouLiveMediaSource({ source: 'https://x.mp4', label: '实况动图 1' }, 2, 'base2'),
    {
      index: 2,
      kind: 'video',
      label: '实况动图 1',
      fileNameBase: 'base2',
      source: 'https://x.mp4',
      allowedHost: undefined
    }
  )
})

test('第三方动图保留允许的媒体 host', () => {
  const item = buildLiveMediaSource(
    {
      source: 'https://cdn.example.com/a.mp4',
      label: '实况动图（第三方）',
      allowedHost: 'cdn.example.com'
    },
    0,
    'base'
  )
  assert.equal(item.allowedHost, 'cdn.example.com')
})

test('未配置凭据时普通图文不误报实况', async () => {
  const previous = process.env.DOUYIN_COOKIE
  delete process.env.DOUYIN_COOKIE
  try {
    const result = await getDouyinLive(
      { images: [{ url_list: ['https://p26.douyinpic.com/a~tplv-dy-lqen-new:1:1:q80.webp'] }] },
      '7655163834785981115',
      'https://v.douyin.com/P-rT9FXJp28/',
      AbortSignal.timeout(5000),
      nodeHost
    )
    assert.equal(result.detected, false)
    assert.equal(result.videos.length, 0)
    assert.equal(result.reason, undefined)
  } finally {
    if (previous === undefined) delete process.env.DOUYIN_COOKIE
    else process.env.DOUYIN_COOKIE = previous
  }
})

test('Web 详情接口签名按官方 SDK 规则生成', () => {
  const signed = signWebDetailUrl(
    'https://www.douyin.com/aweme/v1/web/aweme/detail/',
    'aweme_id=123&aid=6383',
    'uifid123',
    1700000000,
    nodeHost
  )
  assert.equal(
    signed,
    'https://www.douyin.com/aweme/v1/web/aweme/detail/?aweme_id=123&aid=6383&uifid=uifid123&timestamp=1700000000&x-secsdk-web-signature=d8460e8c4fab714ddf40d5d84282fbfd'
  )
})

test('环境变量凭据覆盖文件且不暴露给接口', () => {
  const previous = process.env.KUAISHOU_COOKIE
  process.env.KUAISHOU_COOKIE = '  did=web_test  '
  try {
    const credential = getCredential('kuaishou')
    assert.equal(credential?.cookie, 'did=web_test')
    assert.equal(credential?.source, 'env')
  } finally {
    if (previous === undefined) delete process.env.KUAISHOU_COOKIE
    else process.env.KUAISHOU_COOKIE = previous
  }
})
