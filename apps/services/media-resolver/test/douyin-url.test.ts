import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extractUrl, isDouyinHost, parseAwemeTarget, safeBaseName } from '../douyin/url.ts'

test('从分享文案里提取抖音短链', () => {
  const text =
    '7.92 复制打开抖音，看看【某某的作品】 https://v.douyin.com/J4IQiholWbo/ 复制此链接，打开Dou音搜索'
  assert.equal(extractUrl(text), 'https://v.douyin.com/J4IQiholWbo/')
})

test('没有协议头也能识别', () => {
  assert.equal(extractUrl('v.douyin.com/J4IQiholWbo/'), 'https://v.douyin.com/J4IQiholWbo/')
})

test('去掉中文标点尾巴', () => {
  assert.equal(
    extractUrl('看这个 https://www.douyin.com/video/7624728488368732900。'),
    'https://www.douyin.com/video/7624728488368732900'
  )
})

test('拒绝非抖音域名', () => {
  assert.equal(extractUrl('https://example.com/video/123456'), null)
})

test('拒绝仿冒域名', () => {
  assert.equal(extractUrl('https://evildouyin.com/video/123456'), null)
  assert.equal(extractUrl('看看 evil-douyin.com/video/123456'), null)
})

test('识别平台域名', () => {
  for (const host of [
    'douyin.com',
    'www.douyin.com',
    'm.douyin.com',
    'v.douyin.com',
    'iesdouyin.com'
  ]) {
    assert.equal(isDouyinHost(host), true, host)
  }
  for (const host of ['douyin.com.cn', 'tiktok.com', 'example.com']) {
    assert.equal(isDouyinHost(host), false, host)
  }
})

test('解析视频 / 图文 / 查询参数里的作品 ID', () => {
  assert.deepEqual(parseAwemeTarget(new URL('https://www.douyin.com/video/7624728488368732900')), {
    kind: 'video',
    id: '7624728488368732900'
  })
  assert.deepEqual(
    parseAwemeTarget(
      new URL('https://www.iesdouyin.com/share/video/7624728488368732900/?region=CN')
    ),
    { kind: 'video', id: '7624728488368732900' }
  )
  assert.deepEqual(parseAwemeTarget(new URL('https://www.douyin.com/note/7643104807914401929')), {
    kind: 'note',
    id: '7643104807914401929'
  })
  assert.deepEqual(
    parseAwemeTarget(new URL('https://www.douyin.com/user/abc?modal_id=7624728488368732900')),
    { kind: 'unknown', id: '7624728488368732900' }
  )
})

test('没有作品 ID 的链接返回 null', () => {
  assert.equal(parseAwemeTarget(new URL('https://www.douyin.com/')), null)
  assert.equal(parseAwemeTarget(new URL('https://www.douyin.com/user/abc')), null)
})

test('文件名清理', () => {
  const name = safeBaseName('#杨超越 小小水手/带你去远航❤️', 'douyin_1')
  assert.equal(name.includes('/'), false)
  assert.equal(name.includes('杨超越'), true)
  assert.equal(name.length > 0, true)
  assert.equal(safeBaseName('   ', 'douyin_1'), 'douyin_1')
})
