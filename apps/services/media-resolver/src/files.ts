import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { basename } from 'node:path'
import type { FastifyReply } from 'fastify'
import { AppError } from './errors.ts'

const MIME: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif'
}

type Range = { start: number; end: number }

function parseRange(header: string | undefined, size: number): Range | 'invalid' | null {
  if (!header) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return 'invalid'
  const [, rawStart, rawEnd] = match
  if (!rawStart && !rawEnd) return 'invalid'

  let start: number
  let end: number
  if (rawStart) {
    start = Number(rawStart)
    end = rawEnd ? Number(rawEnd) : size - 1
  } else {
    const suffix = Number(rawEnd)
    if (!Number.isFinite(suffix) || suffix <= 0) return 'invalid'
    start = Math.max(0, size - suffix)
    end = size - 1
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    return 'invalid'
  }
  return { start, end: Math.min(end, size - 1) }
}

export async function sendFile(
  reply: FastifyReply,
  filePath: string,
  rawFileName: string,
  rangeHeader?: string
) {
  const fileName = basename(rawFileName)
  let size: number
  try {
    size = (await stat(filePath)).size
  } catch {
    throw new AppError('NOT_FOUND', '文件不存在或已过期', 404)
  }

  const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
  const asciiName = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')

  reply.header('accept-ranges', 'bytes')
  reply.header('content-type', MIME[ext] ?? 'application/octet-stream')
  reply.header(
    'content-disposition',
    `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
  )

  const range = parseRange(rangeHeader, size)
  if (range === 'invalid') {
    reply.header('content-range', `bytes */${size}`)
    return reply.code(416).send({ error: { code: 'BAD_REQUEST', message: 'Range 不合法' } })
  }

  if (!range) {
    reply.header('content-length', String(size))
    return reply.send(createReadStream(filePath))
  }

  reply.code(206)
  reply.header('content-range', `bytes ${range.start}-${range.end}/${size}`)
  reply.header('content-length', String(range.end - range.start + 1))
  return reply.send(createReadStream(filePath, { start: range.start, end: range.end }))
}
