import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { paths } from './config.ts'

export type CredentialPlatform = 'douyin' | 'kuaishou' | 'bilibili'
export type CredentialSource = 'env' | 'file'

export interface CredentialEntry {
  cookie: string
  updatedAt: number
  source: CredentialSource
}

export interface CredentialInfo {
  platform: CredentialPlatform
  configured: boolean
  updatedAt: number | null
  source: CredentialSource | null
}

interface CredentialFile {
  douyin?: { cookie?: string; updatedAt?: number }
  kuaishou?: { cookie?: string; updatedAt?: number }
  bilibili?: { cookie?: string; updatedAt?: number }
}

const FILE = join(paths.state, 'credentials.json')
const ENV_NAMES: Record<CredentialPlatform, string> = {
  douyin: 'DOUYIN_COOKIE',
  kuaishou: 'KUAISHOU_COOKIE',
  bilibili: 'BILIBILI_COOKIE'
}
const PLATFORMS: CredentialPlatform[] = ['douyin', 'kuaishou', 'bilibili']

let cache: CredentialFile | null = null

function isPlatform(value: unknown): value is CredentialPlatform {
  return value === 'douyin' || value === 'kuaishou' || value === 'bilibili'
}

export function isCredentialPlatform(value: unknown): value is CredentialPlatform {
  return isPlatform(value)
}

function readFile(): CredentialFile {
  if (cache) return cache
  try {
    if (!existsSync(FILE)) {
      cache = {}
      return cache
    }
    const parsed = JSON.parse(readFileSync(FILE, 'utf8')) as CredentialFile
    cache = parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    cache = {}
  }
  return cache
}

function writeFile(data: CredentialFile) {
  mkdirSync(paths.state, { recursive: true })
  const temp = `${FILE}.${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 })
  renameSync(temp, FILE)
  cache = data
}

export function getCredential(platform: CredentialPlatform): CredentialEntry | null {
  const fromEnv = process.env[ENV_NAMES[platform]]?.trim()
  if (fromEnv) return { cookie: fromEnv, updatedAt: 0, source: 'env' }

  const stored = readFile()[platform]
  if (stored?.cookie?.trim()) {
    return {
      cookie: stored.cookie.trim(),
      updatedAt: typeof stored.updatedAt === 'number' ? stored.updatedAt : 0,
      source: 'file'
    }
  }
  return null
}

export function listCredentials(): CredentialInfo[] {
  return PLATFORMS.map((platform) => {
    const entry = getCredential(platform)
    return {
      platform,
      configured: Boolean(entry),
      updatedAt: entry?.updatedAt || null,
      source: entry?.source ?? null
    }
  })
}

export function setCredential(platform: CredentialPlatform, cookie: string) {
  const clean = cookie.trim()
  if (!clean) throw new Error('凭据不能为空')
  if (clean.length > 16_384) throw new Error('凭据过长')

  const data = { ...readFile() }
  data[platform] = { cookie: clean, updatedAt: Date.now() }
  writeFile(data)
}

export function removeCredential(platform: CredentialPlatform) {
  const data = { ...readFile() }
  delete data[platform]
  writeFile(data)
}
