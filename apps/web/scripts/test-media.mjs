import assert from 'node:assert/strict'
import {
  describeJob,
  errorHint,
  formatBytes,
  formatDuration,
  isBusy,
  joinUrl,
  normalizeBaseUrl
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

assert.equal(errorHint('RESOLVE_FAILED').includes('已删除'), true)
assert.equal(errorHint('UNAUTHORIZED').includes('Token'), true)
assert.equal(errorHint('SOMETHING_ELSE').includes('解析失败'), true)

const downloading = { status: 'downloading', progress: 42, error: null }
assert.equal(describeJob(downloading), '正在下载 42%')
assert.equal(isBusy(downloading), true)
assert.equal(isBusy({ status: 'ready', progress: 100, error: null }), false)

console.log('视频解析工具测试全部通过。')
