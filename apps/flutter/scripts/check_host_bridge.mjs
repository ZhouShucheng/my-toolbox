// 在 Node 里模拟 Dart 的解析泵循环，验证 JS 宿主适配器与计划映射。
// 不访问网络：请求由固定样本应答；QuickJS 相关行为由 CI 的 quickjs job 覆盖。
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'

const root = new URL('..', import.meta.url).pathname
const context = vm.createContext({
  console,
  setTimeout,
  clearTimeout,
  URL,
  URLSearchParams,
  AbortController,
  AbortSignal,
  TextDecoder
})
context.globalThis = context

vm.runInContext(readFileSync(join(root, 'assets/js/parse-bundle.js'), 'utf8'), context)
vm.runInContext(readFileSync(join(root, 'assets/js/quickjs-host.js'), 'utf8'), context)

context.sendMessage = (channel, message) => {
  assert.equal(channel, 'toolbox-hash')
  const { algorithm, value } = JSON.parse(message)
  return crypto.createHash(algorithm).update(value).digest('hex')
}

function json(url, data) {
  return {
    status: 200,
    url,
    headers: { 'content-type': 'application/json' },
    setCookie: [],
    body: JSON.stringify(data)
  }
}

function fixture(url) {
  if (url.includes('/x/frontend/finger/spi')) {
    return json(url, { code: 0, data: { b_3: 'test-buvid3', b_4: 'test-buvid4' } })
  }
  if (url.includes('/x/web-interface/view')) {
    return json(url, {
      code: 0,
      data: {
        bvid: 'BV1test',
        aid: 1,
        title: '固定样本',
        pic: 'https://i0.hdslb.com/bfs/archive/cover.jpg',
        duration: 60,
        pubdate: 1_700_000_000,
        owner: { name: '作者' },
        pages: [{ cid: 123, duration: 60, dimension: { width: 1920, height: 1080 } }]
      }
    })
  }
  if (url.includes('/x/player/playurl')) {
    return json(url, {
      code: 0,
      data: {
        quality: 64,
        durl: [
          {
            url: 'https://upos-sz-mirrorcos.bilivideo.com/sample.m4s',
            backup_url: []
          }
        ]
      }
    })
  }
  throw new Error(`unexpected request: ${url}`)
}

context.__toolbox.config(
  JSON.stringify({
    userAgent: 'test-ua',
    bilibiliUserAgent: 'test-bilibili-ua',
    resolveTimeoutMs: 25_000,
    directTimeoutMs: 45_000,
    directProbeOrigin: 'http://127.0.0.1:5173',
    state: {},
    credentials: {},
    thirdParty: null
  })
)
context.__toolbox.start('https://www.bilibili.com/video/BV1test', {
  plan: true,
  fileNameTemplate: { video: '{platform}_{title}' }
})

let requests = 0
for (let tick = 0; tick < 200; tick += 1) {
  const status = JSON.parse(context.__toolbox.status())
  if (status.done) {
    assert.equal(status.error, null, JSON.stringify(status.error))
    const plan = JSON.parse(context.__toolbox.result())
    assert.equal(plan.planVersion, 1)
    assert.equal(plan.platform, 'bilibili')
    assert.equal(plan.kind, 'video')
    assert.equal(plan.format, 'progressive')
    assert.equal(plan.requiresMerge, false)
    assert.ok(plan.assets.length >= 1)
    const video = plan.assets[0]
    assert.equal(video.role, 'video')
    assert.ok(video.url.startsWith('https://'))
    assert.equal(video.fileName, 'B站_固定样本.mp4')
    assert.equal(plan.coverFileName, 'B站_作者_固定样本_20231114_封面.jpg')
    assert.match(video.headers.referer, /bilibili\.com/)
    const audio = plan.assets.find((asset) => asset.role === 'audio')
    assert.ok(audio, '应提供抽轨音频')
    assert.equal(audio.url, null)
    assert.equal(audio.extractFromIndex, 0)
    console.log(`桥协议一致：${requests} 次请求，${plan.assets.length} 个资源，${video.fileName}`)
    process.exit(0)
  }
  const batch = JSON.parse(context.__toolbox.take())
  if (batch.length === 0) {
    await new Promise((resolve) => setImmediate(resolve))
    continue
  }
  await Promise.all(
    batch.map(async (request) => {
      requests += 1
      let payload
      try {
        payload = fixture(request.url)
      } catch (error) {
        payload = { error: true, code: 'RESOLVE_FAILED', message: String(error) }
      }
      context.__toolbox.settle(request.id, payload)
    })
  )
}

throw new Error('解析泵循环没有结束')
