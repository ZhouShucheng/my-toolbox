import { config } from './config.ts'
import { getCredential, type CredentialPlatform } from './credentials.ts'
import type { ResolvedMedia } from './platform.ts'
import { listThirdParty } from './third-party-store.ts'

const CACHE_VERSION = 1
const TRAILING_PUNCTUATION = /[\s"'<>，。！？、；：）】》”’.,!?;:)\]}]+$/

/**
 * 用第一个 URL 作为缓存身份，去掉分享文案里随作品变化的描述文字和尾随标点。
 * 没有 URL 时退回整段文本。
 */
export function normalizeCacheInput(input: string): string {
  const match = /https?:\/\/[^\s"'<>]+/i.exec(input)
  if (!match) return input.trim()
  return match[0].replace(TRAILING_PUNCTUATION, '')
}

export function credentialVersion(platform: string): string {
  if (platform !== 'douyin' && platform !== 'kuaishou' && platform !== 'bilibili') return 'none'
  const entry = getCredential(platform as CredentialPlatform)
  return entry ? `${entry.source}:${entry.updatedAt}` : 'none'
}

export function thirdPartyVersion(): string {
  const info = listThirdParty()
  if (!info.configured) return 'off'
  return `${info.enabled ? 1 : 0}:${info.ack ? 1 : 0}:${info.host ?? ''}:${info.updatedAt ?? 0}`
}

export function resolveCacheKey(
  platform: string,
  input: string,
  maxHeight?: number,
  credential = credentialVersion(platform),
  thirdParty = thirdPartyVersion()
): string {
  return [
    CACHE_VERSION,
    platform,
    normalizeCacheInput(input),
    maxHeight && maxHeight > 0 ? maxHeight : 0,
    credential,
    thirdParty
  ].join('|')
}

interface Entry {
  resolved: ResolvedMedia
  at: number
}

export interface ResolveCacheOptions {
  ttlMs?: number
  maxEntries?: number
  now?: () => number
}

/**
 * 只放内存的短时解析缓存。签名直链通常几分钟内有效，TTL 不宜太长；
 * 下载失败时调用方应主动 delete，下一次重新解析会拿新链接。
 */
export class ResolveCache {
  private readonly ttlMs: number
  private readonly maxEntries: number
  private readonly now: () => number
  private readonly entries = new Map<string, Entry>()

  constructor(options: ResolveCacheOptions = {}) {
    this.ttlMs = options.ttlMs ?? config.resolveCacheTtlMs
    this.maxEntries = options.maxEntries ?? config.resolveCacheMax
    this.now = options.now ?? Date.now
  }

  get(key: string): ResolvedMedia | null {
    if (this.ttlMs <= 0 || this.maxEntries <= 0) return null
    const entry = this.entries.get(key)
    if (!entry) return null
    if (this.now() - entry.at > this.ttlMs) {
      this.entries.delete(key)
      return null
    }
    // 命中时移到末尾，淘汰时优先删最久未使用的条目
    this.entries.delete(key)
    this.entries.set(key, entry)
    return structuredClone(entry.resolved)
  }

  set(key: string, resolved: ResolvedMedia): void {
    if (this.ttlMs <= 0 || this.maxEntries <= 0) return
    this.entries.delete(key)
    this.entries.set(key, { resolved: structuredClone(resolved), at: this.now() })
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
    }
  }

  delete(key: string): void {
    this.entries.delete(key)
  }

  clear(): void {
    this.entries.clear()
  }

  get size(): number {
    return this.entries.size
  }
}

export const resolveCache = new ResolveCache()
