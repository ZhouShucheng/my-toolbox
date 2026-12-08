import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import vm from 'node:vm'

const root = new URL('..', import.meta.url).pathname
const script = await readFile(join(root, '../web/local-api.js'), 'utf8')

const store = new Map()
const localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value))
}

let downloadCounter = 0
const downloads = new Map()
const written = new Map()

const host = {
  now: () => 1_700_000_000_000,
  hash: () => 'stub',
  stateGet: () => '',
  stateSet: () => {},
  credentialGet: () => '',
  credentialList: () => '[]',
  credentialSave: () => true,
  credentialDelete: () => {},
  thirdPartyGet: () => '',
  thirdPartyInfo: () =>
    JSON.stringify({
      configured: false,
      enabled: false,
      ack: false,
      host: null,
      updatedAt: null,
      source: null
    }),
  thirdPartySave: () => true,
  thirdPartyDelete: () => {},
  httpStart: () => 'h1',
  httpStatus: () => JSON.stringify({ state: 'done', status: 200, ok: true, url: '', body: '' }),
  httpAbort: () => {},
  downloadStart: (url, headers, path) => {
    downloadCounter += 1
    const id = `d${downloadCounter}`
    downloads.set(id, { url, path, ticks: 0 })
    return id
  },
  downloadStatus: (id) => {
    const task = downloads.get(id)
    task.ticks += 1
    if (task.ticks < 2) {
      return JSON.stringify({ state: 'running', loaded: 50, total: 100, path: task.path })
    }
    written.set(task.path, 100)
    return JSON.stringify({ state: 'done', loaded: 100, total: 100, size: 100, path: task.path })
  },
  downloadCancel: () => {},
  ffmpeg: () => JSON.stringify({ code: 0, output: '' }),
  videoSize: () => '1920,1080',
  absolutePath: (path) => `/tmp/${path}`,
  fileExists: (path) => written.has(path),
  fileSize: (path) => written.get(path) ?? 100,
  fileMove: (from, to) => {
    written.set(to, written.get(from) ?? 100)
    written.delete(from)
    return true
  },
  fileDelete: (path) => written.delete(path),
  fileDeleteDir: () => {},
  fileWriteText: (path, text) => {
    written.set(path, text.length)
    return true
  },
  fileList: () => '[]'
}

const resolved = {
  platform: 'bilibili',
  kind: 'video',
  title: '固定样本',
  author: '作者',
  cover: 'https://i0.hdslb.com/cover.jpg',
  items: [
    {
      index: 0,
      kind: 'video',
      label: '1920×1080',
      fileNameBase: 'base',
      source: 'https://cdn.example.com/video.mp4'
    },
    {
      index: 1,
      kind: 'audio',
      label: '音频（AAC）',
      fileNameBase: 'base_audio',
      source: 'https://cdn.example.com/audio.m4a',
      audioDirect: true
    }
  ],
  coverCandidates: [{ kind: 'origin', source: 'https://i0.hdslb.com/cover.jpg' }]
}

const parse = {
  DEFAULT_FILE_NAME_TEMPLATES: { video: 'v', images: 'i', live: 'l' },
  validateFileNameTemplates: (input) => input ?? { video: 'v', images: 'i', live: 'l' },
  nameMediaAssets: () => ({
    names: new Map([
      [0, '视频.mp4'],
      [1, '视频_音频.m4a']
    ]),
    archiveBase: null
  }),
  nameCoverFileName: () => '封面.jpg',
  douyinPlayUrls: () => [],
  parseInput: async () => resolved
}

const windowObject = {
  location: { origin: 'http://127.0.0.1:18787' },
  fetch: async () => new Response('network', { status: 599 }),
  ToolboxHost: host,
  ToolboxParse: parse,
  ToolboxNative: {}
}

globalThis.window = windowObject
globalThis.document = { createElement: () => ({ style: {} }) }
globalThis.localStorage = localStorage

vm.runInThisContext(script, { filename: 'local-api.js' })

const config = await windowObject.fetch('/api/config').then((response) => response.json())
assert.equal(config.appMode, true)
assert.equal(config.serverDownload, true)

const created = await windowObject
  .fetch('/api/resolve', {
    method: 'POST',
    body: JSON.stringify({ text: 'https://www.bilibili.com/video/BV1test', maxHeight: 1080 })
  })
  .then((response) => response.json())
assert.ok(['queued', 'resolving'].includes(created.job.status), created.job.status)

const jobId = created.job.id
let job = created.job
for (let attempt = 0; attempt < 40; attempt += 1) {
  await new Promise((resolve) => setTimeout(resolve, 40))
  job = await windowObject
    .fetch(`/api/jobs/${jobId}`)
    .then((response) => response.json())
    .then((x) => x.job)
  if (job.status === 'ready' || job.status === 'failed') break
}

assert.equal(job.status, 'ready', JSON.stringify(job.error))
assert.equal(job.progress, 100)
assert.equal(job.result.media.length, 2)
assert.match(job.result.media[0].url, /^http:\/\/127\.0\.0\.1:18787\/media\//)
assert.match(job.result.media[1].url, /^http:\/\/127\.0\.0\.1:18787\/media\//)
assert.equal(job.result.coverDownload.fileName, '封面.jpg')

const renamed = await windowObject
  .fetch(`/api/jobs/${jobId}/file-names`, {
    method: 'PUT',
    body: JSON.stringify({ fileNameTemplate: { video: 'x_{title}', images: 'i', live: 'l' } })
  })
  .then((response) => response.json())
assert.equal(renamed.job.status, 'ready')
assert.equal(renamed.job.result.media[0].fileName, '视频.mp4')

const deleted = await windowObject.fetch(`/api/jobs/${jobId}`, { method: 'DELETE' })
assert.equal(deleted.status, 204)

// 失败路径：真实错误码和消息必须保留，不能退化成 INTERNAL。
parse.parseInput = async () => ({
  platform: 'bilibili',
  kind: 'video',
  title: '失败样本',
  author: '作者',
  items: [
    {
      index: 0,
      kind: 'video',
      label: '1920×1080',
      fileNameBase: 'base',
      source: 'https://cdn.example.com/video.mp4'
    },
    {
      index: 1,
      kind: 'audio',
      label: '音频（AAC_抽轨）',
      fileNameBase: 'base_audio',
      source: 'https://cdn.example.com/video.mp4',
      extractFromBase: 'base'
    }
  ],
  coverCandidates: []
})
host.ffmpeg = () => JSON.stringify({ code: 1, output: 'boom' })

const failedCreated = await windowObject
  .fetch('/api/resolve', {
    method: 'POST',
    body: JSON.stringify({ text: 'https://www.bilibili.com/video/BV1fail' })
  })
  .then((response) => response.json())
const failedId = failedCreated.job.id
let failedJob = failedCreated.job
for (let attempt = 0; attempt < 40; attempt += 1) {
  await new Promise((resolve) => setTimeout(resolve, 40))
  failedJob = await windowObject
    .fetch(`/api/jobs/${failedId}`)
    .then((response) => response.json())
    .then((x) => x.job)
  if (failedJob.status === 'ready' || failedJob.status === 'failed') break
}
assert.equal(failedJob.status, 'failed')
assert.equal(failedJob.error.code, 'FFMPEG_FAILED')
assert.match(failedJob.error.message, /音频抽取失败/)

console.log('本地接口：解析、下载、封面、改名、删除与错误映射通过')
