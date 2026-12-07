import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { config, paths } from './config.ts'
import { getCredential, type CredentialPlatform } from './credentials.ts'
import type {
  HostCredential,
  HostRequestInit,
  HostResponse,
  HostResponseHeaders,
  HostState,
  HostThirdParty,
  MediaHost,
  MediaPlatform
} from './host.ts'
import { getThirdPartyConfig } from './third-party-store.ts'

function wrapHeaders(headers: Headers): HostResponseHeaders {
  return {
    get(name) {
      return headers.get(name)
    },
    getSetCookie() {
      const read = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.()
      return read ?? []
    }
  }
}

function wrapResponse(response: Response): HostResponse {
  return {
    status: response.status,
    ok: response.ok,
    url: response.url,
    headers: wrapHeaders(response.headers),
    text: () => response.text(),
    json: <T>() => response.json() as Promise<T>,
    async discard() {
      try {
        await response.body?.cancel()
      } catch {
        // 已消费或已关闭，无需处理
      }
    }
  }
}

/** 键名只允许简单标识符，防止状态文件写到 state 目录之外。 */
function statePath(key: string): string {
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(key)) throw new Error(`非法的状态键：${key}`)
  return join(paths.state, `${key}.json`)
}

const state: HostState = {
  get<T>(key: string): T | null {
    try {
      const file = statePath(key)
      if (!existsSync(file)) return null
      return JSON.parse(readFileSync(file, 'utf8')) as T
    } catch {
      return null
    }
  },
  set<T>(key: string, value: T): void {
    try {
      const file = statePath(key)
      mkdirSync(paths.state, { recursive: true })
      const temp = `${file}.${process.pid}.tmp`
      writeFileSync(temp, `${JSON.stringify(value)}\n`, { mode: 0o600 })
      renameSync(temp, file)
    } catch {
      // 状态写不进去不影响本次请求
    }
  }
}

export const nodeHost: MediaHost = {
  userAgent: config.userAgent,
  bilibiliUserAgent: config.bilibiliUserAgent,
  resolveTimeoutMs: config.resolveTimeoutMs,
  directTimeoutMs: config.directTimeoutMs,
  directProbeOrigin: config.directProbeOrigin,
  state,
  now: () => Date.now(),
  async request(url: string, init: HostRequestInit = {}) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? config.resolveTimeoutMs)
    const signals = [init.signal, controller.signal].filter((signal): signal is AbortSignal =>
      Boolean(signal)
    )
    try {
      const response = await fetch(url, {
        method: init.method ?? 'GET',
        headers: init.headers,
        body: init.body,
        redirect: init.redirect ?? 'follow',
        signal: signals.length > 1 ? AbortSignal.any(signals) : signals[0]
      })
      return wrapResponse(response)
    } finally {
      clearTimeout(timer)
    }
  },
  hash(algorithm, value) {
    return createHash(algorithm).update(value).digest('hex').toLowerCase()
  },
  getCredential(platform: MediaPlatform): HostCredential | null {
    return getCredential(platform as CredentialPlatform)
  },
  getThirdParty(): HostThirdParty | null {
    return getThirdPartyConfig()
  }
}
