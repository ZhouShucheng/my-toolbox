#!/usr/bin/env node
/**
 * QuickJS 兼容性关卡。
 *
 * 用 qjs 执行「shim + parse bundle + 假宿主」，再与 Node 侧同一份 bundle 的结果逐字段比对。
 * 目的：在 CI 上尽早发现 QuickJS 不支持的语法或缺失的 Web API，而不是等到真机。
 *
 * 依赖：`qjs`（Ubuntu 可 `apt-get install quickjs`）。
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const here = dirname(fileURLToPath(import.meta.url))
const appDir = resolve(here, '..')
const root = resolve(appDir, '../..')

const bundlePath = join(root, 'apps/services/media-resolver/dist/parse-bundle.mjs')
const iifePath = join(appDir, 'assets/js/parse-bundle.js')
const shimPath = join(appDir, 'assets/js/quickjs-shims.js')
const harnessPath = join(appDir, 'scripts/quickjs_harness.js')

/** 固定样本用的假宿主；与 quickjs_harness.js 保持一致。 */
function jsonResponse(payload) {
  return {
    status: 200,
    ok: true,
    url: 'https://api.bilibili.com/test',
    headers: { get: () => null, getSetCookie: () => [] },
    async text() {
      return JSON.stringify(payload)
    },
    async json() {
      return payload
    },
    async discard() {}
  }
}

const routes = [
  [
    '/x/web-interface/view',
    {
      code: 0,
      data: {
        bvid: 'BV1test',
        aid: 1,
        title: '固定样本',
        pic: '',
        duration: 60,
        pubdate: 1700000000,
        owner: { name: '作者' },
        pages: [{ cid: 123, duration: 60, dimension: { width: 1920, height: 1080 } }]
      }
    }
  ],
  [
    '/x/frontend/finger/spi',
    {
      code: 0,
      data: { b_3: 'test-buvid3', b_4: 'test-buvid4' }
    }
  ],
  [
    '/x/player/playurl',
    {
      code: 0,
      data: {
        quality: 64,
        durl: [{ url: 'https://upos-sz-mirrorcos.bilivideo.com/sample.m4s', backup_url: [] }]
      }
    }
  ]
]

function createHost() {
  const state = new Map()
  return {
    userAgent: 'test-ua',
    bilibiliUserAgent: 'test-bilibili-ua',
    resolveTimeoutMs: 25000,
    directTimeoutMs: 45000,
    directProbeOrigin: 'http://127.0.0.1:5173',
    state: {
      get: (key) => (state.has(key) ? state.get(key) : null),
      set: (key, value) => state.set(key, value)
    },
    now: () => 1700000000000,
    hash: () => 'stub',
    getCredential: () => null,
    getThirdParty: () => null,
    async request(url) {
      const hit = routes.find(([needle]) => url.includes(needle))
      if (!hit) throw new Error('unexpected request: ' + url)
      return jsonResponse(hit[1])
    }
  }
}

const sample = 'https://www.bilibili.com/video/BV1test'

async function runNode() {
  const { parseInput } = await import(`${bundlePath}?t=${Date.now()}`)
  return parseInput(sample, { aborted: false }, {}, createHost())
}

function runQuickJs() {
  const combined = [shimPath, iifePath, harnessPath]
    .map((path) => readFileSync(path, 'utf8'))
    .join('\n')
  const dir = mkdtempSync(join(tmpdir(), 'qjs-'))
  const file = join(dir, 'check.js')
  writeFileSync(file, combined)

  const output = execFileSync(process.env.QJS_BIN ?? 'qjs', [file], {
    encoding: 'utf8',
    timeout: 60_000
  })
  const line = output
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
    .find((item) => item.startsWith('{'))
  assert.ok(line, `qjs 没有输出 JSON：\n${output}`)
  return JSON.parse(line)
}

// JSON 没有 undefined，先归一化再比较
const expected = JSON.parse(JSON.stringify(await runNode()))
const actual = runQuickJs()
assert.deepEqual(actual, expected, 'QuickJS 与 Node 的解析结果不一致')

console.log(
  `QuickJS 与 Node 一致：platform=${actual.platform} kind=${actual.kind} ` +
    `items=${actual.items.map((item) => item.kind).join('/')}`
)
