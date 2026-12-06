import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import Fastify from 'fastify'
import { sendFile } from '../src/files.ts'

test('sendFile 用 MIME 和 RFC 5987 文件名返回媒体文件', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'media-resolver-files-'))
  const source = join(dir, 'source.bin')
  const fileName = '抖音_测试作者_音频_音频.m4a'
  await writeFile(source, Buffer.from('audio-bytes'))

  const app = Fastify()
  app.get('/file', async (_request, reply) => sendFile(reply, source, fileName))

  try {
    const response = await app.inject({ method: 'GET', url: '/file' })
    assert.equal(response.statusCode, 200)
    assert.match(response.headers['content-type'] ?? '', /^audio\/mp4/)
    assert.match(response.headers['accept-ranges'] ?? '', /bytes/)

    const disposition = String(response.headers['content-disposition'] ?? '')
    assert.match(disposition, /filename\*=UTF-8''/)
    assert.ok(disposition.includes(encodeURIComponent(fileName)), disposition)
    assert.equal(response.rawPayload.toString(), 'audio-bytes')
  } finally {
    await app.close()
    await rm(dir, { recursive: true, force: true })
  }
})
