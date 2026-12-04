import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  extractUrl,
  isBilibiliImageHost,
  isBilibiliVideoHost,
  parseTarget,
  safeBaseName
} from '../bilibili/url.ts'

test('解析 BV / av / 分 P', () => {
  assert.deepEqual(parseTarget(new URL('https://www.bilibili.com/video/BV1GJ411x7h7/?p=2')), {
    kind: 'video',
    bvid: 'BV1GJ411x7h7',
    page: 2
  })
  assert.deepEqual(parseTarget(new URL('https://m.bilibili.com/video/av80433022')), {
    kind: 'video',
    aid: 80433022,
    page: 1
  })
  assert.deepEqual(parseTarget(new URL('https://www.bilibili.com/video/BV1GJ411x7h7/?p=bad')), {
    kind: 'video',
    bvid: 'BV1GJ411x7h7',
    page: 1
  })
})

test('解析动态与 opus', () => {
  assert.deepEqual(parseTarget(new URL('https://t.bilibili.com/1231980045693616162?share=1')), {
    kind: 'dynamic',
    id: '1231980045693616162'
  })
  assert.deepEqual(parseTarget(new URL('https://www.bilibili.com/opus/610741557766543149')), {
    kind: 'dynamic',
    id: '610741557766543149'
  })
})

test('提取 B 站链接', () => {
  assert.equal(extractUrl('【标题】 https://b23.tv/abc 复制此链接'), 'https://b23.tv/abc')
  assert.equal(extractUrl('https://example.com/video/BV1'), null)
})

test('媒体域名白名单', () => {
  assert.equal(isBilibiliVideoHost('cn-gdgz-gd-bcache-10.bilivideo.com'), true)
  assert.equal(isBilibiliVideoHost('upos-sz-mirrorakam.akamaized.net'), true)
  assert.equal(isBilibiliVideoHost('bf488.v.smtcdns.com'), true)
  assert.equal(isBilibiliVideoHost('b-baaa.edge.mountaintoys.cn'), true)
  assert.equal(isBilibiliImageHost('i0.hdslb.com'), true)
  assert.equal(isBilibiliImageHost('evil.example.com'), false)
})

test('文件名保留话题文字', () => {
  assert.equal(safeBaseName('#辣妹穿搭', 'bilibili_1'), '辣妹穿搭')
  assert.equal(safeBaseName('   ', 'bilibili_1'), 'bilibili_1')
})
