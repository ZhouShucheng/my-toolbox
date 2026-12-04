import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdtemp, open, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { AppError } from '../src/errors.ts'
import {
  canResume,
  downloadHttp,
  parseContentRange,
  planSegments,
  type Checkpoint
} from '../src/http-download.ts'

const root = await mkdtemp(join(tmpdir(), 'http-download-'))
after(async () => {
  await rm(root, { recursive: true, force: true })
})

function makeData(size: number) {
  const buffer = Buffer.allocUnsafe(size)
  for (let index = 0; index < size; index += 1) buffer[index] = index % 251
  return buffer
}

interface RangeServer {
  url: string
  ranges: string[]
  close: () => Promise<void>
}

async function startRangeServer(
  body: Buffer,
  options: { supportRange?: boolean; failRangeCount?: number; delayMs?: number } = {}
): Promise<RangeServer> {
  const ranges: string[] = []
  let failed = 0
  const supportRange = options.supportRange !== false
  const server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
    const range = request.headers.range
    const isProbe = range === 'bytes=0-0'
    if (range) ranges.push(range)
    if (!isProbe && options.failRangeCount && failed < options.failRangeCount) {
      failed += 1
      response.writeHead(503, { 'retry-after': '0' })
      response.end('busy')
      return
    }
    if (!supportRange || !range) {
      response.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': body.length,
        etag: 'test-etag'
      })
      if (options.delayMs) {
        const chunkSize = 64 * 1024
        for (let offset = 0; offset < body.length; offset += chunkSize) {
          if (response.destroyed) return
          response.write(body.subarray(offset, offset + chunkSize))
          await new Promise((resolve) => setTimeout(resolve, options.delayMs))
        }
        response.end()
        return
      }
      response.end(body)
      return
    }

    const match = /bytes=(\d+)-(\d*)/.exec(range)
    const start = Number(match?.[1] ?? 0)
    const end = match?.[2] ? Number(match[2]) : body.length - 1
    const slice = body.subarray(start, end + 1)
    response.writeHead(206, {
      'content-type': 'application/octet-stream',
      'content-range': `bytes ${start}-${end}/${body.length}`,
      'content-length': slice.length,
      etag: 'test-etag',
      'last-modified': 'Wed, 03 Dec 2025 00:00:00 GMT'
    })
    if (options.delayMs) {
      const chunkSize = 16 * 1024
      for (let offset = 0; offset < slice.length; offset += chunkSize) {
        if (response.destroyed) return
        response.write(slice.subarray(offset, offset + chunkSize))
        await new Promise((resolve) => setTimeout(resolve, options.delayMs))
      }
      response.end()
      return
    }
    response.end(slice)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as { port: number }).port
  return {
    url: `http://127.0.0.1:${port}/media.bin`,
    ranges,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

function requestImpl(
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal; range?: string }
) {
  return fetch(url, {
    headers: init.range ? { ...init.headers, range: init.range } : init.headers,
    signal: init.signal
  })
}

function downloadOptions(url: string, filePath: string, signal: AbortSignal) {
  return {
    url,
    filePath,
    headers: { accept: '*/*' },
    signal,
    onProgress: () => {},
    request: requestImpl,
    expected: 'media' as const,
    label: '测试文件'
  }
}

test('分块区间解析与分段规划', () => {
  assert.deepEqual(parseContentRange('bytes 0-9/100'), { start: 0, end: 9, total: 100 })
  assert.equal(parseContentRange('bytes 0-9/*'), null)
  assert.equal(parseContentRange('bad'), null)

  const segments = planSegments(10 * 1024 * 1024, 4)
  assert.equal(segments[0].start, 0)
  assert.equal(segments[segments.length - 1].end, 10 * 1024 * 1024)
  assert.ok(segments.length > 1)
  assert.equal(planSegments(100, 1).length, 1)
})

test('检查点只接受同一资源且偏移合法的进度', () => {
  const resource = {
    url: 'https://example.test/a.mp4',
    total: 100,
    etag: 'etag',
    lastModified: 'lm'
  }
  const checkpoint: Checkpoint = {
    ...resource,
    segments: [
      { start: 0, end: 50, offset: 20 },
      { start: 50, end: 100, offset: 50 }
    ]
  }
  assert.ok(canResume(checkpoint, resource, 20))
  assert.equal(canResume(checkpoint, { ...resource, etag: 'other' }, 20), null)
  assert.equal(canResume({ ...checkpoint, segments: [] }, resource, 20), null)
  assert.equal(
    canResume(
      { ...checkpoint, segments: [{ start: 0, end: 50, offset: 45 }, checkpoint.segments[1]] },
      resource,
      40
    ),
    null
  )
})

test('支持 Range 时并发分块下载，内容与源一致', async () => {
  const body = makeData(10 * 1024 * 1024)
  const server = await startRangeServer(body)
  const dir = await mkdtemp(join(root, 'chunk-'))
  const filePath = join(dir, 'video.mp4')
  try {
    const progress: number[] = []
    const result = await downloadHttp({
      ...downloadOptions(server.url, filePath, AbortSignal.timeout(30_000)),
      onProgress: (loaded) => progress.push(loaded)
    })
    assert.equal(result.size, body.length)
    assert.ok(
      server.ranges.filter((range) => range !== 'bytes=0-0').length >= 2,
      '应发出多个分段请求'
    )
    assert.deepEqual(await readFile(filePath), body)
    assert.equal(progress.at(-1), body.length)
    await assert.rejects(stat(`${filePath}.part`))
    await assert.rejects(stat(`${filePath}.part.json`))
  } finally {
    await server.close()
  }
})

test('服务器不支持 Range 时回退单流', async () => {
  const body = makeData(5 * 1024 * 1024)
  const server = await startRangeServer(body, { supportRange: false })
  const dir = await mkdtemp(join(root, 'single-'))
  const filePath = join(dir, 'video.mp4')
  try {
    const result = await downloadHttp(
      downloadOptions(server.url, filePath, AbortSignal.timeout(30_000))
    )
    assert.equal(result.size, body.length)
    assert.deepEqual(await readFile(filePath), body)
    await assert.rejects(stat(`${filePath}.part`))
  } finally {
    await server.close()
  }
})

test('媒体返回 403 时归类为 URL_EXPIRED', async () => {
  const server = createServer((_request, response) => {
    response.writeHead(403, { 'content-type': 'text/plain' })
    response.end('expired')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as { port: number }).port
  const dir = await mkdtemp(join(root, 'expired-'))
  try {
    await assert.rejects(
      () =>
        downloadHttp(
          downloadOptions(
            `http://127.0.0.1:${port}/x`,
            join(dir, 'x.mp4'),
            AbortSignal.timeout(10_000)
          )
        ),
      (error: unknown) => error instanceof AppError && error.code === 'URL_EXPIRED'
    )
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('分段遇到 503 会重试并最终成功', async () => {
  const body = makeData(10 * 1024 * 1024)
  const server = await startRangeServer(body, { failRangeCount: 2 })
  const dir = await mkdtemp(join(root, 'retry-'))
  const filePath = join(dir, 'video.mp4')
  try {
    const result = await downloadHttp(
      downloadOptions(server.url, filePath, AbortSignal.timeout(30_000))
    )
    assert.equal(result.size, body.length)
    assert.deepEqual(await readFile(filePath), body)
  } finally {
    await server.close()
  }
})

test('从 .part 检查点继续下载，只请求未完成区间', async () => {
  const body = makeData(10 * 1024 * 1024)
  const server = await startRangeServer(body)
  const dir = await mkdtemp(join(root, 'resume-'))
  const filePath = join(dir, 'video.mp4')
  const partPath = `${filePath}.part`
  try {
    const resource = {
      url: server.url,
      total: body.length,
      etag: 'test-etag',
      lastModified: 'Wed, 03 Dec 2025 00:00:00 GMT'
    }
    const segments = planSegments(body.length, 4)
    const completed = segments.slice(0, Math.floor(segments.length / 2))
    const handle = await open(partPath, 'w+')
    for (const segment of completed) {
      await handle.write(
        body.subarray(segment.start, segment.end),
        0,
        segment.end - segment.start,
        segment.start
      )
      segment.offset = segment.end
    }
    await handle.close()
    await writeFile(
      `${partPath}.json`,
      JSON.stringify({ ...resource, segments } satisfies Checkpoint)
    )

    const result = await downloadHttp(
      downloadOptions(server.url, filePath, AbortSignal.timeout(30_000))
    )
    assert.equal(result.size, body.length)
    assert.equal(result.resumed, true)
    assert.deepEqual(await readFile(filePath), body)

    for (const range of server.ranges) {
      if (range === 'bytes=0-0') continue
      const start = Number(/bytes=(\d+)-/.exec(range)?.[1] ?? 0)
      assert.ok(
        completed.every((segment) => start < segment.start || start >= segment.end),
        `不应重新请求已完成区间：${range}`
      )
    }
  } finally {
    await server.close()
  }
})

test('取消下载会清理 .part 与检查点', async () => {
  const body = makeData(4 * 1024 * 1024)
  const server = await startRangeServer(body, { delayMs: 2 })
  const dir = await mkdtemp(join(root, 'abort-'))
  const filePath = join(dir, 'video.mp4')
  const controller = new AbortController()
  try {
    setTimeout(() => controller.abort(), 120)
    await assert.rejects(
      () => downloadHttp(downloadOptions(server.url, filePath, controller.signal)),
      (error: unknown) => (error as Error)?.name === 'AbortError'
    )
    await assert.rejects(stat(filePath))
    await assert.rejects(stat(`${filePath}.part`))
    await assert.rejects(stat(`${filePath}.part.json`))
  } finally {
    controller.abort()
    await server.close()
  }
})
