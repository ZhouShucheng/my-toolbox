import { config } from './config.ts'

type Headers = Record<string, string | string[] | undefined>

function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0]
  return value
}

/**
 * 代理后的真实客户端地址：Cloudflare Worker 会写入 CF-Connecting-IP，
 * 普通反向代理通常写 X-Forwarded-For。只在 TRUST_PROXY=1 时信任这些头，
 * 避免本机直连时被伪造。
 */
export function clientIp(headers: Headers, fallback: string): string {
  if (config.trustProxy) {
    const cf = firstValue(headers['cf-connecting-ip'])
    if (cf) return cf
    const forwarded = firstValue(headers['x-forwarded-for'])
    if (forwarded) {
      const first = forwarded.split(',')[0]?.trim()
      if (first) return first
    }
  }
  return fallback
}
