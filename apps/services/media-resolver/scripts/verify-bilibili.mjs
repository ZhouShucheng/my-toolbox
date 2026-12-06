/**
 * 手工验证云端解析返回的 B 站地址能否从另一台机器下载。
 *
 * 用法：
 *   RESOLVER_BASE=https://resolver.example.com \
 *   RESOLVER_TOKEN=xxx \
 *   node apps/services/media-resolver/scripts/verify-bilibili.mjs \
 *     --url 'https://www.bilibili.com/video/BVxxxxxxxx'
 *
 * 注意：必须在【与解析服务不同公网 IP】的机器上运行才能验证签名地址是否绑 IP。
 * 如果和解析服务跑在同一台机器上，只能证明同 IP 可用，不能排除 IP 绑定。
 */

import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const urlArg = args.indexOf('--url')
const input = urlArg >= 0 ? args[urlArg + 1] : ''

if (!input) {
  console.error('请传 --url <B站视频链接>')
  process.exit(1)
}

const base = (process.env.RESOLVER_BASE ?? 'http://127.0.0.1:8787').replace(/\/+$/, '')
const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

let token = process.env.RESOLVER_TOKEN ?? ''
if (!token) {
  try {
    token = (await readFile(join(here, '..', '..', 'data', 'token.txt'), 'utf8')).trim()
  } catch {
    /* 本机未生成 Token 时继续，由服务端返回明确错误 */
  }
}

const response = await fetch(`${base}/api/plan`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    authorization: `Bearer ${token}`
  },
  body: JSON.stringify({ text: input, maxHeight: 1080 }),
  signal: AbortSignal.timeout(60_000)
})
const payload = await response.json().catch(() => null)

if (!response.ok || !payload?.plan) {
  console.error(`/api/plan 失败：${response.status}`, JSON.stringify(payload))
  process.exit(1)
}

const plan = payload.plan
console.log(`平台：${plan.platform}`)
console.log(`标题：${plan.title}`)
console.log(`格式：${plan.format}，需要合流：${plan.requiresMerge}`)
console.log(`需要凭据：${plan.authRequired}`)
if (plan.notices?.length) console.log(`提示：${plan.notices.join(' / ')}`)
console.log(`轨道数：${plan.assets?.length ?? 0}`)

let failed = 0
for (const asset of plan.assets ?? []) {
  if (!asset.url) {
    console.log(
      `  [${asset.role}] ${asset.fileName}：没有地址（${asset.unavailableReason ?? '未知'}）`
    )
    continue
  }
  try {
    const probe = await fetch(asset.url, {
      headers: {
        'user-agent': DEFAULT_UA,
        ...(asset.headers ?? {}),
        range: 'bytes=0-0'
      },
      signal: AbortSignal.timeout(20_000)
    })
    const ok = probe.ok || probe.status === 206
    if (!ok) failed += 1
    console.log(
      `  [${asset.role}] ${asset.fileName}：HTTP ${probe.status} ${ok ? '可下载' : '下载失败'} ` +
        `type=${probe.headers.get('content-type') ?? '-'} range=${probe.headers.get('content-range') ?? '-'}`
    )
    await probe.body?.cancel().catch(() => undefined)
  } catch (error) {
    failed += 1
    console.log(
      `  [${asset.role}] ${asset.fileName}：请求异常 ${error instanceof Error ? error.message : error}`
    )
  }
}

if (failed > 0) {
  console.error(
    `有 ${failed} 个轨道下载失败。若此脚本运行在与解析服务不同的 IP 上，说明签名地址可能绑定解析服务器 IP。`
  )
  process.exit(2)
}

console.log(
  '全部轨道可下载。若此脚本运行在与解析服务不同的 IP 上，说明签名地址没有绑定解析服务器 IP。'
)
