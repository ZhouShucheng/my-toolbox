import { AppError } from '../src/errors.ts'
import type { MediaHost } from '../src/host.ts'

interface TtwidState {
  value: string
  fetchedAt: number
}

const STATE_KEY = 'ttwid'
const TTL_MS = 7 * 24 * 60 * 60_000
const REGISTER_URL = 'https://ttwid.bytedance.com/ttwid/union/register/'

let cached: TtwidState | null = null

function readState(host: MediaHost): TtwidState | null {
  try {
    const parsed = host.state.get<TtwidState>(STATE_KEY)
    if (!parsed || typeof parsed.value !== 'string' || typeof parsed.fetchedAt !== 'number') {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export async function getTtwid(signal: AbortSignal, host: MediaHost): Promise<string> {
  const state = cached ?? readState(host)
  if (state && host.now() - state.fetchedAt < TTL_MS) {
    cached = state
    return state.value
  }
  return refreshTtwid(signal, host)
}

export async function refreshTtwid(signal: AbortSignal, host: MediaHost): Promise<string> {
  let redirectUrl: string
  try {
    const response = await host.request(REGISTER_URL, {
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
      signal,
      timeoutMs: 12_000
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

  const callback = await host.request(redirectUrl, { signal, timeoutMs: 12_000 })
  await callback.discard()
  const cookie = callback.headers.getSetCookie().find((item) => item.startsWith('ttwid='))
  const value = cookie?.slice('ttwid='.length).split(';')[0]
  if (!value) throw new AppError('TTWID_FAILED', '访问标识格式异常')

  const state: TtwidState = { value, fetchedAt: host.now() }
  cached = state
  host.state.set(STATE_KEY, state)
  return value
}

export function resetTtwidCache() {
  cached = null
}
