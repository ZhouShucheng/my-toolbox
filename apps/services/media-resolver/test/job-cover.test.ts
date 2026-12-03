import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { AppError } from '../src/errors.ts'
import type { PlatformAdapter } from '../src/platform.ts'

const dataDir = await mkdtemp(join(tmpdir(), 'media-cover-job-'))
process.env.DATA_DIR = dataDir
const { buildServer } = await import('../src/app.ts')

after(async () => {
  await rm(dataDir, { recursive: true, force: true })
})

const TOKEN = 'test-token'

function makeAdapter(coverWorks: boolean): PlatformAdapter {
  return {
    id: 'fake',
    hosts: ['fake.test'],
    match: (input) => input.includes('fake'),
    resolve: async () => ({
      platform: 'fake',
      kind: 'video',
      title: '封面测试',
      cover: 'https://cdn.fake.test/cover.webp',
      coverSource: { source: 'https://cdn.fake.test/cover.webp', fileNameBase: 'fake_cover' },
      items: [
        {
          index: 0,
          kind: 'video',
          label: '视频',
          fileNameBase: 'fake_video',
          source: 'https://cdn.fake.test/video.mp4'
        }
      ]
    }),
    download: async (item, dir) => {
      await mkdir(dir, { recursive: true })
      if (item.index === -1) {
        if (!coverWorks) throw new AppError('DOWNLOAD_FAILED', '封面下载失败')
        await writeFile(join(dir, 'fake_cover.webp'), 'cover-bytes')
        return { fileName: 'fake_cover.webp', size: 11 }
      }
      await writeFile(join(dir, 'fake_video.mp4'), 'video-bytes')
      return { fileName: 'fake_video.mp4', size: 11 }
    }
  }
}

async function runJob(app: ReturnType<typeof buildServer>) {
  const created = await app.inject({
    method: 'POST',
    url: '/api/resolve',
    headers: { authorization: `Bearer ${TOKEN}` },
    payload: { text: 'fake share link' }
  })
  assert.equal(created.statusCode, 202)
  const id = created.json().job.id as string

  let job = created.json().job
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await app.inject({
      method: 'GET',
      url: `/api/jobs/${id}`,
      headers: { authorization: `Bearer ${TOKEN}` }
    })
    job = response.json().job
    if (job.status === 'ready' || job.status === 'failed') break
    await delay(10)
  }
  return { id, job }
}

test('封面下载成功时任务就绪，并能取回原始字节', async () => {
  const app = buildServer({ token: TOKEN, adapters: [makeAdapter(true)] })
  try {
    const { job } = await runJob(app)
    assert.equal(job.status, 'ready')
    assert.equal(job.result.media[0].state, 'ready')
    assert.equal(job.result.coverDownload.state, 'ready')
    assert.ok(job.result.coverDownload.url?.startsWith('/api/jobs/'))

    const file = await app.inject({ method: 'GET', url: job.result.coverDownload.url })
    assert.equal(file.statusCode, 200)
    assert.equal(file.headers['content-type'], 'image/webp')
    assert.equal(file.rawPayload.toString(), 'cover-bytes')
  } finally {
    await app.close()
  }
})

test('封面下载失败不拖垮主媒体任务', async () => {
  const app = buildServer({ token: TOKEN, adapters: [makeAdapter(false)] })
  try {
    const { id, job } = await runJob(app)
    assert.equal(job.status, 'ready')
    assert.equal(job.result.media[0].state, 'ready')
    assert.equal(job.result.coverDownload.state, 'failed')
    assert.equal(job.result.coverDownload.url, null)

    const missing = await app.inject({
      method: 'GET',
      url: `/api/jobs/${id}/cover`,
      headers: { authorization: `Bearer ${TOKEN}` }
    })
    assert.equal(missing.statusCode, 404)
  } finally {
    await app.close()
  }
})
