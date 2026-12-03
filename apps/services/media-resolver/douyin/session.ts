import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { paths } from '../src/config.ts'
import { AppError } from '../src/errors.ts'

interface TtwidState {
  value: string
  fetchedAt: number
}

const STATE_PATH = join(paths.state, 'ttwid.json')
const TTL_MS = 7 * 24 * 60 * 60_000
const REGISTER_URL = 'https://ttwid.bytedance.com/ttwid/union/register/'

let cached: TtwidState | null = null

function readState(): TtwidState | null {
  try {
    if (!existsSync(STATE_PATH)) return null
    const parsed = JSON.parse(readFileSync(STATE_PATH, 'utf8')) as TtwidState
    if (typeof parsed.value !== 'string' || typeof parsed.fetchedAt !== 'number') return null
    return parsed
  } catch {
    return null
  }
}

export async function getTtwid(signal: AbortSignal): Promise<string> {
  const state = cached ?? readState()
  if (state && Date.now() - state.fetchedAt < TTL_MS) {
    cached = state
    return state.value
  }
  return refreshTtwid(signal)
}

export async function refreshTtwid(signal: AbortSignal): Promise<string> {
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(12_000)])

  let redirectUrl: string
  try {
    const response = await fetch(REGISTER_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        region: 'cn',
        aid: 1768,
        needFid: false,
        service: 'www.ixigua.com',
        migrate_info: { ticket: '', source: 'node' },
        cbUrlProtocol: 'https',
        union: true
      }),
      signal: timeout
    })
    const payload = (await response.json()) as { redirect_url?: string }
    if (!response.ok || !payload.redirect_url) {
      throw new AppError('TTWID_FAILED', '获取访问标识失败')
    }
    redirectUrl = payload.redirect_url
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError('TTWID_FAILED', '获取访问标识失败，请稍后重试')
  }

  const callback = await fetch(redirectUrl, { signal: timeout })
  const cookies = callback.headers.getSetCookie?.() ?? []
  const cookie = cookies.find((item) => item.startsWith('ttwid='))
  const value = cookie?.slice('ttwid='.length).split(';')[0]
  if (!value) throw new AppError('TTWID_FAILED', '访问标识格式异常')

  const state: TtwidState = { value, fetchedAt: Date.now() }
  cached = state
  try {
    writeFileSync(STATE_PATH, `${JSON.stringify(state)}\n`, { mode: 0o600 })
  } catch {
    // 状态写不进去也不影响本次请求
  }
  return value
}

export function resetTtwidCache() {
  cached = null
}
