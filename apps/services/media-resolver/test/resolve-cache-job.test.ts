import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { AppError } from '../src/errors.ts'
import type { PlatformAdapter } from '../src/platform.ts'

const dataDir = await mkdtemp(join(tmpdir(), 'resolve-cache-job-'))
process.env.DATA_DIR = dataDir
process.env.RESOLVE_CACHE_TTL_SECONDS = '60'

const { cleanupTmpOnStartup, createJob, enqueue, removeJob } = await import('../src/jobs.ts')

after(async () => {
  await rm(dataDir, { recursive: true, force: true })
})

async function waitStatus(id: string, status: 'ready' | 'failed') {
  const { getJob } = await import('../src/jobs.ts')
  const started = Date.now()
  while (Date.now() - started < 5000) {
    const job = getJob(id)
    if (job?.status === status) return job
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error(`任务没有在预期时间内变成 ${status}`)
}

async function waitReady(id: string) {
  const job = await waitStatus(id, 'ready')
  return job
}

function makeAdapter(counter: { resolve: number }): PlatformAdapter {
  return {
    id: 'douyin',
    hosts: ['douyin.com'],
    match: () => true,
    async resolve() {
      counter.resolve += 1
      return {
        platform: 'douyin',
        kind: 'video',
        title: '缓存任务',
        items: [
          {
            index: 0,
            kind: 'video',
            label: '720p',
            fileNameBase: '缓存任务',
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
}

test('同一链接和画质上限复用解析结果', async () => {
  await cleanupTmpOnStartup()
  const counter = { resolve: 0 }
  const adapter = makeAdapter(counter)
  const input = 'https://v.douyin.com/cache-test/'
  const first = createJob(input, adapter, 720)
  enqueue(first)
  await waitReady(first.id)
  await removeJob(first.id)

  const second = createJob(input, adapter, 720)
  enqueue(second)
  await waitReady(second.id)
  await removeJob(second.id)

  assert.equal(counter.resolve, 1)
})

test('下载失败会清除缓存，下一次重新解析', async () => {
  await cleanupTmpOnStartup()
  const counter = { resolve: 0 }
  const adapter: PlatformAdapter = {
    ...makeAdapter(counter),
    async download() {
      throw new AppError('URL_EXPIRED', '链接已过期')
    }
  }
  const input = 'https://v.douyin.com/cache-expired/'
  const first = createJob(input, adapter, 720)
  enqueue(first)
  await waitStatus(first.id, 'failed')
  await removeJob(first.id)

  const second = createJob(input, adapter, 720)
  enqueue(second)
  await waitStatus(second.id, 'failed')
  await removeJob(second.id)

  assert.equal(counter.resolve, 2)
})

test('不同画质上限不复用解析结果', async () => {
  await cleanupTmpOnStartup()
  const counter = { resolve: 0 }
  const adapter = makeAdapter(counter)
  const input = 'https://v.douyin.com/cache-height/'
  const first = createJob(input, adapter, 720)
  enqueue(first)
  await waitReady(first.id)
  await removeJob(first.id)

  const second = createJob(input, adapter, 1080)
  enqueue(second)
  await waitReady(second.id)
  await removeJob(second.id)

  assert.equal(counter.resolve, 2)
})
