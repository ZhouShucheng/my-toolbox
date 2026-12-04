import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { AppError } from '../src/errors.ts'
import type { CoverCandidate, PlatformAdapter } from '../src/platform.ts'

const execFileAsync = promisify(execFile)
const dataDir = await mkdtemp(join(tmpdir(), 'media-cover-job-'))
process.env.DATA_DIR = dataDir
process.env.RESOLVE_CACHE_TTL_SECONDS = '0'
const { buildServer } = await import('../src/app.ts')

const videoFixture = join(dataDir, 'fixture.mp4')
await execFileAsync('ffmpeg', [
  '-y',
  '-f',
  'lavfi',
  '-i',
  'color=c=red:s=320x240:d=1',
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  videoFixture
])

after(async () => {
  await rm(dataDir, { recursive: true, force: true })
})

const TOKEN = 'test-token'
const ORIGIN = 'https://cdn.fake.test/origin.webp'
const THUMB = 'https://cdn.fake.test/thumb.webp'
const FAIL = 'https://cdn.fake.test/fail.webp'

function makeAdapter(
  candidates: CoverCandidate[],
  videoPath: string | null = null,
  failingSources: string[] = []
): PlatformAdapter {
  return {
    id: 'fake',
    hosts: ['fake.test'],
    match: (input) => input.includes('fake'),
    resolve: async () => ({
      platform: 'fake',
      kind: 'video',
      title: '封面测试',
      cover: THUMB,
      coverCandidates: candidates,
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
        if (failingSources.includes(item.source ?? '')) {
          throw new AppError('DOWNLOAD_FAILED', '封面下载失败')
        }
        await writeFile(join(dir, 'fake_cover.webp'), 'cover-bytes')
        return { fileName: 'fake_cover.webp', size: 11 }
      }
      if (videoPath) await copyFile(videoPath, join(dir, 'fake_video.mp4'))
      else await writeFile(join(dir, 'fake_video.mp4'), 'video-bytes')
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
  for (let attempt = 0; attempt < 200; attempt += 1) {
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

const base = 'fake_cover'

test('原图候选成功，封面来源标记为 origin', async () => {
  const app = buildServer({
    token: TOKEN,
    adapters: [makeAdapter([{ kind: 'origin', source: ORIGIN, fileNameBase: base }])]
  })
  try {
    const { job } = await runJob(app)
    assert.equal(job.status, 'ready')
    assert.equal(job.result.coverDownload.source, 'origin')
    const file = await app.inject({ method: 'GET', url: job.result.coverDownload.url })
    assert.equal(file.statusCode, 200)
    assert.equal(file.rawPayload.toString(), 'cover-bytes')
  } finally {
    await app.close()
  }
})

test('原图失败后缩略图候选成功', async () => {
  const app = buildServer({
    token: TOKEN,
    adapters: [
      makeAdapter(
        [
          { kind: 'origin', source: FAIL, fileNameBase: base },
          { kind: 'thumb', source: THUMB, fileNameBase: base }
        ],
        null,
        [FAIL]
      )
    ]
  })
  try {
    const { job } = await runJob(app)
    assert.equal(job.status, 'ready')
    assert.equal(job.result.coverDownload.source, 'thumb')
  } finally {
    await app.close()
  }
})

test('URL 候选失败后用 ffmpeg 从视频抽帧', async () => {
  const app = buildServer({
    token: TOKEN,
    adapters: [
      makeAdapter(
        [
          { kind: 'origin', source: FAIL, fileNameBase: base },
          { kind: 'frame', fileNameBase: base }
        ],
        videoFixture,
        [FAIL]
      )
    ]
  })
  try {
    const { job } = await runJob(app)
    assert.equal(job.status, 'ready')
    assert.equal(job.result.coverDownload.source, 'frame')
    assert.equal(job.result.coverDownload.width, 320)
    assert.equal(job.result.coverDownload.height, 240)
    const file = await app.inject({ method: 'GET', url: job.result.coverDownload.url })
    assert.equal(file.statusCode, 200)
    assert.match(file.headers['content-type'] ?? '', /image\/jpeg/)
    assert.ok(file.rawPayload.length > 100)
  } finally {
    await app.close()
  }
})

test('全部候选失败时任务仍 ready，封面标记失败', async () => {
  const app = buildServer({
    token: TOKEN,
    adapters: [
      makeAdapter(
        [
          { kind: 'origin', source: FAIL, fileNameBase: base },
          { kind: 'thumb', source: FAIL, fileNameBase: base }
        ],
        null,
        [FAIL, FAIL]
      )
    ]
  })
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
