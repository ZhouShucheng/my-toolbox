import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { promisify } from 'node:util'
import {
  downloadBilibiliAudio,
  downloadBilibiliImage,
  downloadBilibiliVideo
} from '../bilibili/download.ts'
import type { MediaSource } from '../src/platform.ts'

const execFileAsync = promisify(execFile)
const root = await mkdtemp(join(tmpdir(), 'bilibili-download-'))

after(async () => {
  await rm(root, { recursive: true, force: true })
})

const videoFixture = join(root, 'fixture.mp4')
const audioFixture = join(root, 'fixture.m4a')
const imageFixture = join(root, 'fixture.jpg')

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
await execFileAsync('ffmpeg', [
  '-y',
  '-f',
  'lavfi',
  '-i',
  'sine=frequency=440:duration=1',
  '-c:a',
  'aac',
  audioFixture
])
await execFileAsync('ffmpeg', [
  '-y',
  '-f',
  'lavfi',
  '-i',
  'color=c=blue:s=32x32:d=1',
  '-frames:v',
  '1',
  imageFixture
])

async function serveFiles(files: Record<string, { path: string; type: string }>): Promise<Server> {
  const server = createServer(async (request, response) => {
    const entry = files[request.url ?? '']
    if (!entry) {
      response.writeHead(404)
      response.end()
      return
    }
    const body = await readFile(entry.path)
    response.writeHead(200, { 'content-type': entry.type, 'content-length': body.length })
    response.end(body)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server
}

function portOf(server: Server) {
  return (server.address() as { port: number }).port
}

test('渐进式视频原样下载', async () => {
  const server = await serveFiles({ '/video.mp4': { path: videoFixture, type: 'video/mp4' } })
  const dir = await mkdtemp(join(root, 'progressive-'))
  try {
    const port = portOf(server)
    const item: MediaSource = {
      index: 0,
      kind: 'video',
      label: '320×240',
      fileNameBase: '测试_320×240',
      source: `http://127.0.0.1:${port}/video.mp4`,
      allowedHost: '127.0.0.1'
    }
    const result = await downloadBilibiliVideo(item, dir, () => {}, AbortSignal.timeout(20_000))
    assert.equal(result.fileName, '测试_320×240.mp4')
    assert.deepEqual(await readFile(join(dir, result.fileName)), await readFile(videoFixture))
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('主地址失败时改用官方备用地址', async () => {
  const server = await serveFiles({ '/backup.mp4': { path: videoFixture, type: 'video/mp4' } })
  const dir = await mkdtemp(join(root, 'fallback-'))
  try {
    const port = portOf(server)
    const item: MediaSource = {
      index: 0,
      kind: 'video',
      label: '320×240',
      fileNameBase: '备用_320×240',
      source: `http://127.0.0.1:${port}/missing.mp4`,
      fallbackSources: [`http://127.0.0.1:${port}/backup.mp4`],
      allowedHost: '127.0.0.1'
    }
    const result = await downloadBilibiliVideo(item, dir, () => {}, AbortSignal.timeout(20_000))
    assert.equal(result.fileName, '备用_320×240.mp4')
    assert.deepEqual(await readFile(join(dir, result.fileName)), await readFile(videoFixture))
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('DASH 视频和音频无损合流', async () => {
  const server = await serveFiles({
    '/video.m4s': { path: videoFixture, type: 'video/mp4' },
    '/audio.m4s': { path: audioFixture, type: 'video/mp4' }
  })
  const dir = await mkdtemp(join(root, 'dash-'))
  try {
    const port = portOf(server)
    const item: MediaSource = {
      index: 0,
      kind: 'video',
      label: '320×240',
      fileNameBase: '合成_320×240',
      source: `http://127.0.0.1:${port}/video.m4s`,
      audioSource: `http://127.0.0.1:${port}/audio.m4s`,
      allowedHost: '127.0.0.1'
    }
    const result = await downloadBilibiliVideo(item, dir, () => {}, AbortSignal.timeout(30_000))
    assert.equal(result.fileName, '合成_320×240.mp4')

    const probe = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type',
      '-of',
      'csv=p=0',
      join(dir, result.fileName)
    ])
    const types = probe.stdout.trim().split(/\s+/)
    assert.ok(types.includes('video'))
    assert.ok(types.includes('audio'))
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('DASH 音频流按字节复制保存为 .m4a', async () => {
  const server = await serveFiles({ '/audio.m4s': { path: audioFixture, type: 'audio/mp4' } })
  const dir = await mkdtemp(join(root, 'audio-'))
  try {
    const port = portOf(server)
    const item: MediaSource = {
      index: 1,
      kind: 'audio',
      label: '音频（AAC）',
      fileNameBase: '直链_音频',
      source: `http://127.0.0.1:${port}/audio.m4s`,
      fallbackSources: [`http://127.0.0.1:${port}/missing.m4s`],
      audioDirect: true,
      allowedHost: '127.0.0.1'
    }
    const result = await downloadBilibiliAudio(item, dir, () => {}, AbortSignal.timeout(20_000))
    assert.equal(result.fileName, '直链_音频.m4a')
    assert.deepEqual(await readFile(join(dir, result.fileName)), await readFile(audioFixture))
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('图片域名不在白名单时拒绝，allowedHost 可放行', async () => {
  const server = await serveFiles({ '/cover.jpg': { path: imageFixture, type: 'image/jpeg' } })
  const dir = await mkdtemp(join(root, 'image-'))
  try {
    const port = portOf(server)
    await assert.rejects(
      () =>
        downloadBilibiliImage(
          `http://127.0.0.1:${port}/cover.jpg`,
          dir,
          '封面',
          () => {},
          AbortSignal.timeout(10_000)
        ),
      /白名单/
    )

    const result = await downloadBilibiliImage(
      `http://127.0.0.1:${port}/cover.jpg`,
      dir,
      '封面',
      () => {},
      AbortSignal.timeout(10_000),
      '127.0.0.1'
    )
    assert.equal(result.fileName, '封面.jpg')
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
