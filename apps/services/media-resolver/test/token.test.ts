import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const dataDir = await mkdtemp(join(tmpdir(), 'media-token-'))
process.env.DATA_DIR = dataDir
process.env.RESOLVER_TOKEN = 'env-token-for-cloud'

const { loadOrCreateToken, paths } = await import('../src/config.ts')

test('RESOLVER_TOKEN 优先于本地文件且不落盘', async () => {
  try {
    assert.equal(loadOrCreateToken(), 'env-token-for-cloud')
    assert.equal(existsSync(paths.token), false)
  } finally {
    delete process.env.RESOLVER_TOKEN
    await rm(dataDir, { recursive: true, force: true })
  }
})
