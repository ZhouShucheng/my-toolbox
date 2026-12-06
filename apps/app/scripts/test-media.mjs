import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { buildImagesZip, pickDefaultDownloadItems, zipFileName } from '../src/utils/download.ts'
import {
  DEFAULT_FILE_NAME_TEMPLATES,
  previewTemplate,
  templateError
} from '../src/utils/filename.ts'
import { historyEntryId, isHistoryDays, pruneHistory, upsertHistory } from '../src/utils/history.ts'
import { parseJobStreamLine } from '../src/utils/job-stream.ts'
import {
  describeJob,
  detectPlatform,
  errorHint,
  formatBytes,
  formatDuration,
  formatMetaLine,
  isBusy,
  joinUrl,
  normalizeBaseUrl,
  normalizeError
} from '../src/utils/media.ts'

assert.equal(normalizeBaseUrl('127.0.0.1:8787'), 'http://127.0.0.1:8787')
assert.equal(normalizeBaseUrl('http://127.0.0.1:8787/'), 'http://127.0.0.1:8787')
assert.equal(normalizeBaseUrl(' https://example.com/api/ '), 'https://example.com/api')
assert.equal(normalizeBaseUrl(''), null)
assert.equal(normalizeBaseUrl('ftp://example.com'), null)

assert.equal(joinUrl('http://127.0.0.1:8787', '/health'), 'http://127.0.0.1:8787/health')
assert.equal(joinUrl('http://127.0.0.1:8787/', 'api/x'), 'http://127.0.0.1:8787/api/x')
assert.equal(
  joinUrl('http://127.0.0.1:8787', 'https://cdn.example.com/a.mp4'),
  'https://cdn.example.com/a.mp4'
)

assert.equal(formatBytes(0), '0 B')
assert.equal(formatBytes(512), '512 B')
assert.equal(formatBytes(1536), '1.5 KB')
assert.equal(formatBytes(1048576), '1.0 MB')
assert.equal(formatBytes(26801557), '25.6 MB')

assert.equal(formatDuration(undefined), '')
assert.equal(formatDuration(65000), '1:05')
assert.equal(formatDuration(176100), '2:56')
assert.equal(formatDuration(3661000), '1:01:01')

assert.equal(
  formatMetaLine({ author: '测试作者', durationMs: 65000, size: 1048576, label: '720×922' }),
  '@测试作者 · 时长 1:05 · 1.0 MB · 720×922'
)
assert.equal(
  formatMetaLine({ author: '测试作者', size: 2048, label: '图片 1' }),
  '@测试作者 · 2.0 KB'
)
assert.equal(formatMetaLine({}), '未知作者')
assert.equal(
  formatMetaLine({ author: '测试作者', size: 6144, count: 2 }),
  '@测试作者 · 2 张 · 6.0 KB'
)

assert.equal(detectPlatform('3.14 https://v.douyin.com/abc/ 复制此链接'), 'douyin')
assert.equal(detectPlatform('https://www.kuaishou.com/short-video/123'), 'kuaishou')
assert.equal(detectPlatform('https://v.m.chenzhongtech.com/fw/photo/123'), 'kuaishou')
assert.equal(detectPlatform('https://b23.tv/abcd'), 'bilibili')
assert.equal(detectPlatform('https://www.bilibili.com/video/BV1xx'), 'bilibili')
assert.equal(detectPlatform('https://notdouyin.com/a'), null)
assert.equal(detectPlatform('普通的一句话'), null)
assert.equal(detectPlatform(''), null)

assert.equal(errorHint('RESOLVE_FAILED').includes('已删除'), true)
assert.equal(errorHint('UNAUTHORIZED').includes('Token'), true)
assert.equal(errorHint('SOMETHING_ELSE').includes('解析失败'), true)

const downloading = { status: 'downloading', progress: 42, error: null }
assert.equal(describeJob(downloading), '正在下载…')
assert.equal(isBusy(downloading), true)
assert.equal(isBusy({ status: 'ready', progress: 100, error: null }), false)

const imageA = {
  index: 0,
  kind: 'image',
  label: '1080×1920',
  fileName: 'a.jpg',
  size: 3,
  state: 'ready',
  url: '/api/jobs/demo/file?index=0'
}
const imageB = {
  index: 1,
  kind: 'image',
  label: '1080×1920',
  fileName: 'b.jpg',
  size: 3,
  state: 'ready',
  url: '/api/jobs/demo/file?index=1'
}
const video = {
  index: 0,
  kind: 'video',
  label: '720×960',
  fileName: 'v.mp4',
  size: 3,
  state: 'ready',
  url: '/api/jobs/demo/file?index=0'
}
const audio = {
  index: 1,
  kind: 'audio',
  label: '音频（AAC）',
  fileName: 'a.m4a',
  size: 3,
  state: 'ready',
  url: '/api/jobs/demo/file?index=1'
}

assert.deepEqual(pickDefaultDownloadItems(null), [])
assert.deepEqual(
  pickDefaultDownloadItems({ kind: 'images', media: [imageA, imageB, audio] }).map(
    (item) => item.fileName
  ),
  ['a.jpg', 'b.jpg']
)
assert.deepEqual(
  pickDefaultDownloadItems({ kind: 'video', media: [video, audio] }).map((item) => item.fileName),
  ['v.mp4']
)
assert.deepEqual(
  pickDefaultDownloadItems({ kind: 'live', media: [imageA, video, audio] }).map(
    (item) => item.fileName
  ),
  ['v.mp4']
)
assert.equal(
  pickDefaultDownloadItems({ kind: 'images', media: [{ ...imageA, url: null }] }).length,
  0
)

assert.equal(zipFileName('a/b:c', false), 'a b c.zip')
assert.equal(zipFileName('', true), '解析结果_选中.zip')

const historyNow = 1_800_000_000_000
const makeHistory = (id, savedAt) => ({
  id,
  input: id,
  platform: 'douyin',
  kind: 'video',
  title: id,
  author: '',
  files: [],
  savedAt
})
assert.equal(isHistoryDays(30), true)
assert.equal(isHistoryDays(0), true)
assert.equal(isHistoryDays(1), false)
assert.deepEqual(
  pruneHistory(
    [
      makeHistory('old', historyNow - 31 * 24 * 60 * 60 * 1000),
      makeHistory('recent', historyNow - 29 * 24 * 60 * 60 * 1000),
      makeHistory('new', historyNow)
    ],
    30,
    historyNow
  ).map((entry) => entry.id),
  ['new', 'recent']
)
assert.equal(
  pruneHistory(
    Array.from({ length: 60 }, (_, index) => makeHistory(`e${index}`, historyNow - index)),
    30,
    historyNow
  ).length,
  50
)
assert.deepEqual(
  upsertHistory(
    [makeHistory('same', historyNow - 1000), makeHistory('other', historyNow - 2000)],
    makeHistory('same', historyNow),
    30,
    historyNow
  ).map((entry) => entry.id),
  ['same', 'other']
)
assert.equal(
  historyEntryId('3.14 复制 https://v.douyin.com/abc/ 复制此链接'),
  'https://v.douyin.com/abc/'
)
assert.equal(historyEntryId('https://b23.tv/abcd。'), 'https://b23.tv/abcd')
assert.equal(historyEntryId('没有链接的分享文案'), '没有链接的分享文案')

assert.equal(templateError(DEFAULT_FILE_NAME_TEMPLATES.video), null)
assert.equal(templateError('{title}_{unknown}')?.includes('不支持的字段'), true)
assert.equal(templateError('  '), '模板不能为空')
assert.equal(
  previewTemplate(DEFAULT_FILE_NAME_TEMPLATES.video),
  '抖音_示例作者_示例作品_20261120_1080×1920.mp4'
)
assert.equal(previewTemplate('{title}__{resolution}', '.webp'), '示例作品_1080×1920.webp')

const zip = await buildImagesZip(
  [imageA],
  () => 'https://example.test/a.jpg',
  async () =>
    new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'content-type': 'image/jpeg' }
    })
)
const entries = unzipSync(new Uint8Array(await zip.arrayBuffer()))
assert.deepEqual(Array.from(entries['a.jpg']), [1, 2, 3])

assert.equal(parseJobStreamLine(''), null)
assert.equal(parseJobStreamLine('   '), null)
assert.equal(parseJobStreamLine('not-json'), null)
assert.deepEqual(parseJobStreamLine('{"removed":true}'), { removed: true })
const streamedJob = parseJobStreamLine(
  '{"job":{"id":"job_1","status":"downloading","progress":42}}'
)
assert.equal(streamedJob?.job?.progress, 42)
assert.equal(streamedJob?.job?.status, 'downloading')

assert.equal(normalizeError({ code: 'UNAUTHORIZED', message: 'x' }).action, 'open-settings')
assert.equal(
  normalizeError({ code: 'QUALITY_NOT_AVAILABLE', message: 'x' }).action,
  'open-quality-settings'
)
assert.equal(normalizeError({ code: 'DOWNLOAD_FAILED', message: 'x' }).retryable, true)
assert.equal(normalizeError({ code: 'UNKNOWN', message: 'x' }).action, 'none')
assert.equal(
  normalizeError({ code: 'CUSTOM', message: 'x', action: 'retry', retryable: false }).action,
  'retry'
)

console.log('视频解析工具测试全部通过。')
