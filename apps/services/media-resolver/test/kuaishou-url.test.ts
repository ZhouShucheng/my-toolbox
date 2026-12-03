import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  extractUrl,
  imageUrlCandidates,
  isKuaishouHost,
  isKuaishouMediaHost,
  parsePhotoId,
  preferredImageUrl,
  safeBaseName
} from '../kuaishou/url.ts'

test('从分享文案里提取快手短链', () => {
  const text =
    '陪伴是最长情的告白 https://v.kuaishou.com/5xXNiL 复制此链接，打开【快手App】直接观看！'
  assert.equal(extractUrl(text), 'https://v.kuaishou.com/5xXNiL')
})

test('没有协议头也能识别快手域名', () => {
  assert.equal(extractUrl('v.kuaishou.com/K4SNZGEI'), 'https://v.kuaishou.com/K4SNZGEI')
  assert.equal(
    extractUrl('www.kuaishou.com/short-video/3x2rv2wcjtsk9km'),
    'https://www.kuaishou.com/short-video/3x2rv2wcjtsk9km'
  )
})

test('去掉中文标点尾巴', () => {
  assert.equal(
    extractUrl('看这个 https://www.kuaishou.com/short-video/3x2rv2wcjtsk9km。'),
    'https://www.kuaishou.com/short-video/3x2rv2wcjtsk9km'
  )
})

test('拒绝非快手域名和仿冒域名', () => {
  assert.equal(extractUrl('https://example.com/video/1234567890'), null)
  assert.equal(extractUrl('https://evilkuaishou.com/short-video/3x2rv2wcjtsk9km'), null)
  assert.equal(extractUrl('看看 evil-kuaishou.com/short-video/3x2rv2wcjtsk9km'), null)
  assert.equal(extractUrl('https://kuaishou.com.evil.com/short-video/3x2rv2wcjtsk9km'), null)
})

test('识别快手页面域名', () => {
  for (const host of [
    'kuaishou.com',
    'www.kuaishou.com',
    'v.kuaishou.com',
    'video.kuaishou.com',
    'm.gifshow.com',
    'v.m.chenzhongtech.com'
  ]) {
    assert.equal(isKuaishouHost(host), true, host)
  }
  for (const host of ['kuaishou.com.cn', 'gifshow.com.cn', 'example.com', 'live.kuaishou.com']) {
    assert.equal(isKuaishouHost(host), false, host)
  }
})

test('解析各种链接里的作品 ID', () => {
  assert.equal(
    parsePhotoId(new URL('https://www.kuaishou.com/short-video/3x2rv2wcjtsk9km')),
    '3x2rv2wcjtsk9km'
  )
  assert.equal(
    parsePhotoId(new URL('https://v.m.chenzhongtech.com/fw/photo/3xq8t5ribufar4i')),
    '3xq8t5ribufar4i'
  )
  assert.equal(
    parsePhotoId(new URL('https://www.kuaishou.com/photo/3xk2abcdefgh/3x2rv2wcjtsk9km')),
    '3x2rv2wcjtsk9km'
  )
  assert.equal(
    parsePhotoId(new URL('https://www.kuaishou.com/short-video/5237123545043874669')),
    '5237123545043874669'
  )
  assert.equal(
    parsePhotoId(new URL('https://v.m.chenzhongtech.com/fw/photo/123?photoId=3xq8t5ribufar4i')),
    '3xq8t5ribufar4i'
  )
})

test('没有作品 ID 的链接返回 null', () => {
  assert.equal(parsePhotoId(new URL('https://www.kuaishou.com/')), null)
  assert.equal(parsePhotoId(new URL('https://www.kuaishou.com/profile/3xk2abcdefgh')), null)
  assert.equal(parsePhotoId(new URL('https://v.kuaishou.com/K4SNZGEI')), null)
})

test('媒体域名白名单', () => {
  for (const host of [
    'p6.a.yximgs.com',
    'p23.a.yximgs.com',
    'txmov2.a.kwimgs.com',
    'v23-3.kwaicdn.com'
  ]) {
    assert.equal(isKuaishouMediaHost(host), true, host)
  }
  for (const host of ['a.yximgs.com', 'yximgs.com.evil.com', 'evil.com', 'p6.kwimgs.com'])
    assert.equal(isKuaishouMediaHost(host), false, host)
})

test('图片地址换到可用 CDN 节点', () => {
  assert.deepEqual(imageUrlCandidates('https://p23.a.yximgs.com/ufile/a.webp?x=1').slice(0, 2), [
    'https://p6.a.yximgs.com/ufile/a.webp?x=1',
    'https://p17.a.yximgs.com/ufile/a.webp?x=1'
  ])
  assert.equal(
    preferredImageUrl('https://p4.a.yximgs.com/upic/cover.jpg'),
    'https://p6.a.yximgs.com/upic/cover.jpg'
  )
  assert.equal(preferredImageUrl('https://evil.com/a.jpg'), null)
  assert.deepEqual(imageUrlCandidates('https://example.com/a.jpg'), [])
})

test('文件名清理', () => {
  const name = safeBaseName('#杨超越 小小水手/带你去远航❤️', 'kuaishou_1')
  assert.equal(name.includes('/'), false)
  assert.equal(name.includes('杨超越'), true)
  assert.equal(name.length > 0, true)
  assert.equal(safeBaseName('   ', 'kuaishou_1'), 'kuaishou_1')
})
