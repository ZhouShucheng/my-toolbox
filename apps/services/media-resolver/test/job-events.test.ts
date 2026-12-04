import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { AppError } from '../src/errors.ts'
import type { PlatformAdapter } from '../src/platform.ts'

const dataDir = await mkdtemp(join(tmpdir(), 'job-events-'))
process.env.DATA_DIR = dataDir
process.env.RESOLVE_CACHE_TTL_SECONDS = '0'

const { buildServer } = await import('../src/app.ts')
const { cleanupTmpOnStartup, createJob, enqueue, removeJob, subscribeJob } =
  await import('../src/jobs.ts')

after(async () => {
  await rm(dataDir, { recursive: true, force: true })
})

const TOKEN = 'test-token'

const adapter: PlatformAdapter = {
  id: 'douyin',
  hosts: ['douyin.com'],
  match: () => true,
  async resolve() {
    return {
      platform: 'douyin',
      kind: 'video',
      title: '事件测试',
      items: [
        {
          index: 0,
          kind: 'video',
          label: '720p',
          fileNameBase: '事件测试',
          source: 'https://example.test/video.mp4'
        }
      ]
    }
  },
  async download(item, dir, onProgress) {
    const fileName = `${item.fileNameBase}.mp4`
    await writeFile(join(dir, fileName), 'x')
    onProgress(1, 1)
    return { fileName, size: 1 }
  }
}

async function startTestServer(currentAdapter: PlatformAdapter = adapter) {
  const server = buildServer({ token: TOKEN, adapters: [currentAdapter] })
  await server.listen({ port: 0, host: '127.0.0.1' })
  const address = server.server.address() as { port: number }
  return { server, base: `http://127.0.0.1:${address.port}` }
}

async function createTestJob(base: string) {
  const response = await fetch(`${base}/api/resolve`, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'https://v.douyin.com/test/' })
  })
  assert.equal(response.status, 202)
  return ((await response.json()) as { job: { id: string } }).job.id
}

async function waitForStatus(base: string, id: string, status: string, timeoutMs = 5000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const response = await fetch(`${base}/api/jobs/${id}`, {
      headers: { authorization: `Bearer ${TOKEN}` }
    })
    const data = (await response.json()) as { job: { status: string } }
    if (data.job.status === status) return data.job
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error(`任务没有在预期时间内变成 ${status}`)
}

test('订阅任务会收到状态变化和终态', async () => {
  await cleanupTmpOnStartup()
  const job = createJob('https://v.douyin.com/test/', adapter)
  const events: Array<{ status?: string; removed?: boolean }> = []
  const unsubscribe = subscribeJob(job.id, (event) => {
    events.push('removed' in event ? { removed: true } : { status: event.job.status })
  })
  enqueue(job)
  try {
    const started = Date.now()
    while (Date.now() - started < 5000) {
      if (job.status === 'ready') break
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    assert.equal(job.status, 'ready')
    assert.equal(events[0]?.status, 'queued')
    assert.ok(events.some((event) => event.status === 'resolving'))
    assert.ok(events.some((event) => event.status === 'downloading'))
    assert.equal(events.at(-1)?.status, 'ready')
  } finally {
    unsubscribe()
    await removeJob(job.id)
  }
})

test('删除任务时向订阅者推送 removed', async () => {
  await cleanupTmpOnStartup()
  const job = createJob('https://v.douyin.com/test-removed/', adapter)
  let removed = false
  const unsubscribe = subscribeJob(job.id, (event) => {
    if ('removed' in event) removed = true
  })
  await removeJob(job.id)
  unsubscribe()
  assert.equal(removed, true)
})

test('GET /api/jobs/:id/events 推送 NDJSON 并关闭', async () => {
  await cleanupTmpOnStartup()
  const { server, base } = await startTestServer()
  try {
    const id = await createTestJob(base)
    await waitForStatus(base, id, 'ready')

    const response = await fetch(`${base}/api/jobs/${id}/events`, {
      headers: { authorization: `Bearer ${TOKEN}` }
    })
    assert.equal(response.status, 200)
    assert.ok((response.headers.get('content-type') ?? '').includes('application/x-ndjson'))
    const text = await response.text()
    const lines = text.trim().split('\n').filter(Boolean)
    assert.ok(lines.length >= 1)
    const last = JSON.parse(lines.at(-1) ?? '{}') as { job?: { status?: string } }
    assert.equal(last.job?.status, 'ready')
  } finally {
    await server.close()
  }
})

test('事件流需要 Token', async () => {
  const { server, base } = await startTestServer()
  try {
    const response = await fetch(`${base}/api/jobs/missing/events`)
    assert.equal(response.status, 401)
  } finally {
    await server.close()
  }
})

test('事件流任务不存在返回 404', async () => {
  const { server, base } = await startTestServer()
  try {
    const response = await fetch(`${base}/api/jobs/missing/events`, {
      headers: { authorization: `Bearer ${TOKEN}` }
    })
    assert.equal(response.status, 404)
  } finally {
    await server.close()
  }
})

test('事件流返回的 job 字段与 GET 接口一致', async () => {
  await cleanupTmpOnStartup()
  const { server, base } = await startTestServer()
  try {
    const id = await createTestJob(base)
    await waitForStatus(base, id, 'ready')
    const response = await fetch(`${base}/api/jobs/${id}/events`, {
      headers: { authorization: `Bearer ${TOKEN}` }
    })
    const text = await response.text()
    const event = JSON.parse(text.trim().split('\n')[0] ?? '{}') as {
      job?: { result?: { media?: Array<{ fileName?: string }> } }
    }
    assert.equal(event.job?.result?.media?.[0]?.fileName, '抖音_事件测试.mp4')
  } finally {
    await server.close()
  }
})

test('任务失败时错误带 action 与 hint', async () => {
  const failing: PlatformAdapter = {
    ...adapter,
    async resolve() {
      throw new AppError('DOWNLOAD_FAILED', '下载失败，请重新解析')
    }
  }
  const { server, base } = await startTestServer(failing)
  try {
    const id = await createTestJob(base)
    const job = (await waitForStatus(base, id, 'failed')) as {
      error?: { code?: string; action?: string; hint?: string }
    }
    assert.equal(job.error?.code, 'DOWNLOAD_FAILED')
    assert.equal(job.error?.action, 'retry')
    assert.ok(job.error?.hint)
  } finally {
    await server.close()
  }
})
