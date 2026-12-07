import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fetchView, resetBuvidCache } from '../bilibili/api.ts'
import { nodeHost } from '../src/host-node.ts'

test('B 站首次 412 时刷新 buvid 并重试一次', async () => {
  const originalFetch = globalThis.fetch
  const seenCookies: string[] = []
  let viewCalls = 0

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('/x/frontend/finger/spi')) {
      return Response.json({ code: 0, data: { b_3: 'BUVID3-FROM-SPI', b_4: 'BUVID4' } })
    }
    if (url.includes('/x/web-interface/view')) {
      viewCalls += 1
      const headers = new Headers(init?.headers)
      seenCookies.push(headers.get('cookie') ?? '')
      if (viewCalls === 1) return new Response('blocked', { status: 412 })
      return Response.json({
        code: 0,
        data: { bvid: 'BV1test', aid: 1, title: '测试', pic: '', duration: 1 }
      })
    }
    throw new Error(`unexpected fetch: ${url}`)
  }) as typeof fetch

  try {
    resetBuvidCache(nodeHost)
    const view = await fetchView(
      { kind: 'video', bvid: 'BV1test' } as never,
      AbortSignal.timeout(5_000),
      undefined,
      nodeHost
    )
    assert.equal(view.title, '测试')
    assert.equal(viewCalls, 2)
    assert.match(seenCookies[0] ?? '', /buvid3=BUVID3-FROM-SPI/)
    assert.match(seenCookies[1] ?? '', /buvid3=BUVID3-FROM-SPI/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('带 SESSDATA 的 Cookie 原样发送，不混入匿名 buvid', async () => {
  const originalFetch = globalThis.fetch
  let seenCookie = ''

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('/x/web-interface/view')) {
      seenCookie = new Headers(init?.headers).get('cookie') ?? ''
      return Response.json({
        code: 0,
        data: { bvid: 'BV1test', aid: 1, title: '测试', pic: '', duration: 1 }
      })
    }
    throw new Error(`unexpected fetch: ${url}`)
  }) as typeof fetch

  try {
    await fetchView(
      { kind: 'video', bvid: 'BV1test' } as never,
      AbortSignal.timeout(5_000),
      'SESSDATA=abc; buvid3=user-b3',
      nodeHost
    )
    assert.equal(seenCookie, 'SESSDATA=abc; buvid3=user-b3')
  } finally {
    globalThis.fetch = originalFetch
  }
})
