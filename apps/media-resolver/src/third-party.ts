import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { paths } from './config.ts'

export type ThirdPartyPlatform = 'douyin' | 'kuaishou'

export interface ThirdPartyRecord {
  enabled: boolean
  baseUrl: string
  apiKey: string
  ack: boolean
  updatedAt: number
}

export interface ThirdPartyInfo {
  configured: boolean
  enabled: boolean
  ack: boolean
  host: string | null
  updatedAt: number | null
  source: 'env' | 'file' | null
}

interface ThirdPartyFile {
  enabled?: boolean
  baseUrl?: string
  apiKey?: string
  ack?: boolean
  updatedAt?: number
}

const FILE = join(paths.state, 'third-party.json')
let cache: ThirdPartyFile | null = null

function readFile(): ThirdPartyFile {
  if (cache) return cache
  try {
    if (!existsSync(FILE)) {
      cache = {}
      return cache
    }
    const parsed = JSON.parse(readFileSync(FILE, 'utf8')) as ThirdPartyFile
    cache = parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    cache = {}
  }
  return cache
}

function writeFile(data: ThirdPartyFile) {
  mkdirSync(paths.state, { recursive: true })
  const temp = `${FILE}.${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 })
  renameSync(temp, FILE)
  cache = data
}

function validBaseUrl(value: string): boolean {
  try {
    const url = new URL(value)
    if (url.username || url.password) return false
    if (url.protocol === 'https:') return true
    return (
      url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
    )
  } catch {
    return false
  }
}

export function hostOf(value: string): string | null {
  try {
    return new URL(value).hostname.toLowerCase()
  } catch {
    return null
  }
}

export function getThirdPartyConfig(): ThirdPartyRecord | null {
  const stored = readFile()
  const envUrl = process.env.THIRD_PARTY_API_URL?.trim() ?? ''
  const envKey = process.env.THIRD_PARTY_API_KEY?.trim() ?? ''
  const envEnabled = process.env.THIRD_PARTY_ENABLED?.trim().toLowerCase()

  const baseUrl = envUrl || stored.baseUrl || ''
  const apiKey = envKey || stored.apiKey || ''
  if (!baseUrl || !apiKey || !validBaseUrl(baseUrl)) return null
  const envConfigured = Boolean(envUrl && envKey)

  const enabled =
    envEnabled === '1' || envEnabled === 'true'
      ? true
      : envEnabled === '0' || envEnabled === 'false'
        ? false
        : envConfigured
          ? true
          : Boolean(stored.enabled)

  const ack = envConfigured ? true : Boolean(stored.ack)

  return {
    enabled: enabled && ack,
    baseUrl,
    apiKey,
    ack,
    updatedAt: typeof stored.updatedAt === 'number' ? stored.updatedAt : 0
  }
}

export function listThirdParty(): ThirdPartyInfo {
  const config = getThirdPartyConfig()
  const source = process.env.THIRD_PARTY_API_URL?.trim() ? 'env' : config ? 'file' : null
  return {
    configured: Boolean(config),
    enabled: Boolean(config?.enabled),
    ack: Boolean(config?.ack),
    host: config ? hostOf(config.baseUrl) : null,
    updatedAt: config?.updatedAt || null,
    source
  }
}

export function setThirdParty(input: {
  baseUrl: string
  apiKey: string
  enabled: boolean
  ack: boolean
}) {
  const stored = readFile()
  const baseUrl = input.baseUrl.trim() || stored.baseUrl || ''
  const apiKey = input.apiKey.trim() || stored.apiKey || ''
  if (!validBaseUrl(baseUrl)) throw new Error('第三方 API 地址不合法')
  if (!apiKey) throw new Error('请填写第三方 API 密钥')
  if (input.enabled && !input.ack) throw new Error('请先确认已知晓隐私风险')

  writeFile({
    enabled: input.enabled,
    baseUrl,
    apiKey,
    ack: input.ack,
    updatedAt: Date.now()
  })
}

export function removeThirdParty() {
  writeFile({})
}

function collectUrls(
  value: unknown,
  key = '',
  depth = 0,
  out: Array<{ url: string; key: string }>
) {
  if (depth > 10 || value === null || value === undefined) return

  if (typeof value === 'string') {
    if (/^https?:\/\//i.test(value)) out.push({ url: value, key })
    return
  }
  if (typeof value !== 'object') return

  if (Array.isArray(value)) {
    value.slice(0, 50).forEach((item) => collectUrls(item, key, depth + 1, out))
    return
  }

  for (const [childKey, child] of Object.entries(value)) {
    collectUrls(child, childKey, depth + 1, out)
  }
}

function pickVideoUrl(out: Array<{ url: string; key: string }>): string | null {
  const scored = out.map((entry) => {
    const key = entry.key.toLowerCase()
    let score = 0
    if (/video|play|download|media/.test(key)) score += 3
    if (/\.mp4\b|\.m3u8\b|kwaicdn|snssdk|douyinstatic|kwimgs|yximgs/i.test(entry.url)) score += 2
    if (/image|cover|avatar|pic|jpg|jpeg|webp|png/i.test(`${key} ${entry.url}`)) score -= 2
    return { ...entry, score }
  })
  scored.sort((a, b) => b.score - a.score)
  return scored[0]?.url ?? null
}

export function extractThirdPartyVideoUrl(payload: unknown): string | null {
  const candidates: Array<{ url: string; key: string }> = []
  collectUrls(payload, '', 0, candidates)
  return pickVideoUrl(candidates)
}

export interface ThirdPartyMotion {
  source: string
  host: string
}

export async function fetchThirdPartyMotion(
  input: string,
  platform: ThirdPartyPlatform,
  isAllowed: (host: string, providerHost: string) => boolean,
  signal: AbortSignal
): Promise<ThirdPartyMotion | null> {
  const config = getThirdPartyConfig()
  if (!config?.enabled) return null

  const providerHost = hostOf(config.baseUrl)
  if (!providerHost) return null

  const timeout = AbortSignal.any([signal, AbortSignal.timeout(8000)])
  let response: Response
  try {
    response = await fetch(config.baseUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({ url: input, platform }),
      signal: timeout
    })
  } catch (error) {
    if (signal.aborted) throw error
    return null
  }

  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined)
    return null
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return null
  }

  const source = extractThirdPartyVideoUrl(payload)
  if (!source) return null

  let host: string
  try {
    host = new URL(source).hostname.toLowerCase()
  } catch {
    return null
  }
  if (!isAllowed(host, providerHost)) return null

  return { source, host }
}
