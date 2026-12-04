import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ResolveCache, normalizeCacheInput, resolveCacheKey } from '../src/resolve-cache.ts'
import type { ResolvedMedia } from '../src/platform.ts'

function resolved(title = '缓存作品'): ResolvedMedia {
  return {
    platform: 'douyin',
    kind: 'video',
    title,
    items: [{ index: 0, kind: 'video', label: '720p', fileNameBase: 'x', source: 'https://x' }]
  }
}

test('缓存键用第一个链接并去掉尾随标点', () => {
  assert.equal(
    normalizeCacheInput('3.14 复制 https://v.douyin.com/abc/ 复制此链接'),
    'https://v.douyin.com/abc/'
  )
  assert.equal(normalizeCacheInput('https://v.douyin.com/abc/。'), 'https://v.douyin.com/abc/')
  assert.equal(normalizeCacheInput('没有链接的文案'), '没有链接的文案')
})

test('同链接不同文案命中同一个键，maxHeight 不同不命中', () => {
  const left = resolveCacheKey('douyin', '看这个 https://v.douyin.com/abc/', 720, 'none', 'off')
  const right = resolveCacheKey(
    'douyin',
    '另一个文案 https://v.douyin.com/abc/',
    720,
    'none',
    'off'
  )
  const higher = resolveCacheKey('douyin', '看这个 https://v.douyin.com/abc/', 1080, 'none', 'off')
  assert.equal(left, right)
  assert.notEqual(left, higher)
})

test('凭据或第三方配置变化会让缓存键失效', () => {
  const base = resolveCacheKey('bilibili', 'https://b23.tv/x', 1080, 'none', 'off')
  assert.notEqual(base, resolveCacheKey('bilibili', 'https://b23.tv/x', 1080, 'file:1', 'off'))
  assert.notEqual(base, resolveCacheKey('bilibili', 'https://b23.tv/x', 1080, 'none', '1:1:host:1'))
})

test('TTL 过期后不再命中', () => {
  let now = 1000
  const cache = new ResolveCache({ ttlMs: 5000, maxEntries: 10, now: () => now })
  cache.set('k', resolved())
  assert.equal(cache.get('k')?.title, '缓存作品')
  now = 6001
  assert.equal(cache.get('k'), null)
  assert.equal(cache.size, 0)
})

test('命中返回深拷贝，修改不影响缓存', () => {
  const cache = new ResolveCache({ ttlMs: 5000, maxEntries: 10, now: () => 1000 })
  cache.set('k', resolved())
  const first = cache.get('k')
  assert.ok(first)
  first.items[0].label = '改坏了'
  assert.equal(cache.get('k')?.items[0].label, '720p')
})

test('超过条数上限时淘汰最久未使用的条目', () => {
  const cache = new ResolveCache({ ttlMs: 5000, maxEntries: 2, now: () => 1000 })
  cache.set('a', resolved('a'))
  cache.set('b', resolved('b'))
  assert.equal(cache.get('a')?.title, 'a')
  cache.set('c', resolved('c'))
  assert.equal(cache.get('b'), null)
  assert.equal(cache.get('a')?.title, 'a')
  assert.equal(cache.get('c')?.title, 'c')
})

test('TTL 为 0 时关闭缓存', () => {
  const cache = new ResolveCache({ ttlMs: 0, maxEntries: 10, now: () => 1000 })
  cache.set('k', resolved())
  assert.equal(cache.get('k'), null)
  assert.equal(cache.size, 0)
})

test('delete 与 clear', () => {
  const cache = new ResolveCache({ ttlMs: 5000, maxEntries: 10, now: () => 1000 })
  cache.set('a', resolved())
  cache.set('b', resolved())
  cache.delete('a')
  assert.equal(cache.get('a'), null)
  cache.clear()
  assert.equal(cache.get('b'), null)
})
