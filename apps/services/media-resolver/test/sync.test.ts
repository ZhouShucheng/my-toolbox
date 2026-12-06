import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const dataDir = await mkdtemp(join(tmpdir(), 'media-sync-'))
process.env.DATA_DIR = dataDir
process.env.AUTH_ENABLED = '1'
process.env.TURSO_DATABASE_URL = `file:${join(dataDir, 'sync.db')}`
process.env.INVITE_CODES = 'sync-a,sync-b,sync-c,sync-d,sync-e'
process.env.RESOLVER_TOKEN = 'machine-token'
process.env.SYNC_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64')
process.env.COOKIE_SECURE = '0'
process.env.LOGIN_RATE_LIMIT_PER_MINUTE = '0'

const { buildServer } = await import('../src/app.ts')
const { closeDatabase, database, migrate } = await import('../src/db.ts')

await migrate()
const app = buildServer({ token: 'machine-token', adapters: [] })

after(async () => {
  await app.close()
  closeDatabase()
  await rm(dataDir, { recursive: true, force: true })
})

async function register(email: string, client: 'web' | 'app', inviteCode: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { email, password: 'password123', inviteCode, client }
  })
  const body = response.json() as { token: string }
  const raw = response.headers['set-cookie']
  const cookie = (Array.isArray(raw) ? raw[0] : raw)?.split(';')[0] ?? ''
  return { token: body.token, cookie }
}

test('App 可以写入并读回 Cookie，数据库里是密文', async () => {
  const { token } = await register('app@example.com', 'app', 'sync-a')
  const put = await app.inject({
    method: 'PUT',
    url: '/api/sync/credentials',
    headers: { authorization: `Bearer ${token}` },
    payload: { baseRev: 0, data: { bilibili: 'SESSDATA=secret-value' } }
  })
  assert.equal(put.statusCode, 200)
  assert.equal((put.json() as { rev: number }).rev, 1)

  const get = await app.inject({
    method: 'GET',
    url: '/api/sync/credentials',
    headers: { authorization: `Bearer ${token}` }
  })
  assert.equal(get.statusCode, 200)
  assert.equal(
    (get.json() as { data: { bilibili: string } }).data.bilibili,
    'SESSDATA=secret-value'
  )

  const db = await database()
  const row = await db.execute({
    sql: "SELECT payload FROM user_data WHERE kind = 'credentials'",
    args: []
  })
  const payload = String(row.rows[0]?.payload ?? '')
  assert.ok(payload.startsWith('v1.'))
  assert.equal(payload.includes('SESSDATA'), false)

  const removed = await app.inject({
    method: 'DELETE',
    url: '/api/sync/credentials',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json'
    }
  })
  assert.equal(removed.statusCode, 204, '带 JSON 头的空 body DELETE 不应报 500')
})

test('Web 会话不能访问 Cookie 同步', async () => {
  const { cookie } = await register('web@example.com', 'web', 'sync-b')
  const response = await app.inject({
    method: 'GET',
    url: '/api/sync/credentials',
    headers: { cookie }
  })
  assert.equal(response.statusCode, 403)
})

test('版本不一致时返回 409 和当前 rev', async () => {
  const { token } = await register('conflict@example.com', 'app', 'sync-c')
  const first = await app.inject({
    method: 'PUT',
    url: '/api/sync/credentials',
    headers: { authorization: `Bearer ${token}` },
    payload: { baseRev: 0, data: { douyin: 'a=1' } }
  })
  assert.equal(first.statusCode, 200)

  const stale = await app.inject({
    method: 'PUT',
    url: '/api/sync/credentials',
    headers: { authorization: `Bearer ${token}` },
    payload: { baseRev: 0, data: { douyin: 'b=2' } }
  })
  assert.equal(stale.statusCode, 409)
  assert.equal(
    (stale.json() as { error: { code: string }; rev: number }).error.code,
    'SYNC_CONFLICT'
  )
  assert.equal((stale.json() as { rev: number }).rev, 1)
})

test('书签同步：往返、递增 rev、旧版本冲突', async () => {
  const { cookie } = await register('bookmarks@example.com', 'web', 'sync-d')
  const data = { folders: [{ id: 'f1', name: '默认' }], items: [{ id: 'b1', title: '示例' }] }

  const first = await app.inject({
    method: 'PUT',
    url: '/api/sync/bookmarks',
    headers: { cookie },
    payload: { baseRev: 0, data }
  })
  assert.equal(first.statusCode, 200)
  assert.equal((first.json() as { rev: number }).rev, 1)

  const read = await app.inject({
    method: 'GET',
    url: '/api/sync/bookmarks',
    headers: { cookie }
  })
  assert.equal(read.statusCode, 200)
  assert.deepEqual((read.json() as { data: unknown }).data, data)

  const second = await app.inject({
    method: 'PUT',
    url: '/api/sync/bookmarks',
    headers: { cookie },
    payload: { baseRev: 1, data: { items: [] } }
  })
  assert.equal(second.statusCode, 200)
  assert.equal((second.json() as { rev: number }).rev, 2)

  const stale = await app.inject({
    method: 'PUT',
    url: '/api/sync/bookmarks',
    headers: { cookie },
    payload: { baseRev: 1, data: { items: [] } }
  })
  assert.equal(stale.statusCode, 409)
  assert.equal((stale.json() as { rev: number }).rev, 2)
})

test('超过 1 MB 的书签被拒绝', async () => {
  const { cookie } = await register('large@example.com', 'web', 'sync-e')
  const response = await app.inject({
    method: 'PUT',
    url: '/api/sync/bookmarks',
    headers: { cookie },
    payload: { baseRev: 0, data: { blob: 'x'.repeat(1_100_000) } }
  })
  assert.equal(response.statusCode, 413)
  assert.equal((response.json() as { error: { code: string } }).error.code, 'PAYLOAD_TOO_LARGE')
})
