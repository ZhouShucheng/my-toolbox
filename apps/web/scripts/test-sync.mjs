import assert from 'node:assert/strict'
import {
  EMPTY_SYNC_SETTINGS,
  bookmarkDocument,
  hasBookmarkDocument,
  isEmptyBookmarks,
  parseSyncSettings,
  sameBookmarkData,
  serializeSyncSettings
} from '../src/utils/bookmark-sync.ts'
import { createBookmark, createRootFolder } from '../src/utils/bookmarks.ts'

assert.deepEqual(parseSyncSettings(null), EMPTY_SYNC_SETTINGS)
assert.deepEqual(parseSyncSettings('not-json'), EMPTY_SYNC_SETTINGS)
assert.deepEqual(parseSyncSettings(JSON.stringify({ enabled: true, rev: 3, lastSyncAt: 100 })), {
  enabled: true,
  rev: 3,
  lastSyncAt: 100
})
assert.deepEqual(parseSyncSettings(JSON.stringify({ enabled: 'yes', rev: -1, lastSyncAt: 'x' })), {
  enabled: false,
  rev: 0,
  lastSyncAt: 0
})

const settings = { enabled: true, rev: 7, lastSyncAt: 1234 }
assert.deepEqual(parseSyncSettings(serializeSyncSettings(settings)), settings)
console.log('✓ 同步设置的读取、写入与非法值兜底')

const root = createRootFolder()
assert.equal(isEmptyBookmarks(root), true)
root.children.push(createBookmark('示例', 'https://example.com'))
assert.equal(isEmptyBookmarks(root), false)

const document = bookmarkDocument(root)
assert.equal(document.version, 1)
assert.equal(document.root, root)
assert.equal(hasBookmarkDocument(document), true)
assert.equal(hasBookmarkDocument(null), false)
assert.equal(hasBookmarkDocument({ version: 1 }), false)
assert.equal(hasBookmarkDocument({ root: {} }), true)
console.log('✓ 文档形状与空书签判断')

assert.equal(sameBookmarkData(document, bookmarkDocument(root)), true)
assert.equal(
  sameBookmarkData(document, { version: 1, root: createRootFolder() }),
  false,
  '不同书签内容不应视为一致'
)
const reordered = createRootFolder()
reordered.children.push(createBookmark('示例', 'https://example.com'))
assert.equal(
  sameBookmarkData(bookmarkDocument(reordered), { version: 1, root: createRootFolder() }),
  false
)
console.log('✓ 结构比较能识别内容差异')

console.log('书签同步工具测试全部通过。')
