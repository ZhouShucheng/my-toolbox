import assert from 'node:assert/strict'
import {
  analyzeImport,
  collectBookmarkLinks,
  collectFolderIds,
  createBookmark,
  createFolder,
  createRootFolder,
  findFolder,
  findFolderPath,
  hasBookmark,
  hasSiblingFolder,
  listFolderOptions,
  mergeDuplicateSiblingFolders,
  mergeFolderChildren,
  mergeImportRoots,
  moveItem,
  moveItemsToFolder,
  normalizeFolderOrder,
  orderChildren,
  parseBookmarksHtml,
  parseStoredBookmarks,
  removeDuplicateBookmarks,
  removeItem,
  removeItems,
  reorderFolderItems,
  searchBookmarks,
  serializeBookmarks
} from '../src/utils/bookmarks.ts'
import {
  MAX_TRASH_RETENTION_DAYS,
  MIN_TRASH_RETENTION_DAYS,
  TRASH_DAY_MS,
  clampTrashRetentionDays,
  collectTrashEntries,
  pruneExpiredTrash,
  restoreTrashEntry,
  trashRemainingDays
} from '../src/utils/trash.ts'

const SAMPLE = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- This is an automatically generated file. -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="1700000000" LAST_MODIFIED="1700000100" PERSONAL_TOOLBAR_FOLDER="true">书签栏</H3>
    <DL><p>
        <DT><A HREF="https://example.com/a?x=1&amp;y=2" ADD_DATE="1700000001">示例 &amp; A</A>
        <DT><A HREF="https://example.com/b">示例 B</A>
        <DT><H3>子文件夹</H3>
        <DL><p>
            <DT><A HREF="https://example.com/c">示例 C</A>
        </DL><p>
    </DL><p>
    <DT><H3>空文件夹</H3>
    <DL><p>
    </DL><p>
    <DT><A HREF="https://example.com/root">根书签</A>
</DL><p>`

const parsed = parseBookmarksHtml(SAMPLE)
assert.equal(parsed.ok, true)
if (!parsed.ok) throw new Error(parsed.error)
assert.equal(parsed.bookmarkCount, 4)
assert.equal(parsed.folderCount, 3)
assert.deepEqual(
  parsed.root.children.map((item) => item.title),
  ['书签栏', '空文件夹', '根书签']
)

const toolbar = parsed.root.children[0]
assert.equal(toolbar.type, 'folder')
if (toolbar.type !== 'folder') throw new Error('第一个节点不是文件夹')
assert.equal(toolbar.personalToolbar, true)
assert.equal(toolbar.addDate, 1700000000)
assert.equal(toolbar.lastModified, 1700000100)
assert.deepEqual(
  toolbar.children.map((item) => item.title),
  ['示例 & A', '示例 B', '子文件夹']
)

const firstLink = toolbar.children[0]
assert.equal(firstLink.type, 'bookmark')
if (firstLink.type !== 'bookmark') throw new Error('第一个子节点不是书签')
assert.equal(firstLink.url, 'https://example.com/a?x=1&y=2')
assert.equal(firstLink.addDate, 1700000001)

assert.equal(toolbar.children[2].type, 'folder')
assert.deepEqual(
  toolbar.children[2].type === 'folder'
    ? toolbar.children[2].children.map((item) => item.title)
    : [],
  ['示例 C']
)
console.log('✓ 解析 Netscape 书签：嵌套文件夹、顺序、属性和实体')

const exported = serializeBookmarks(parsed.root)
assert.ok(exported.startsWith('<!DOCTYPE NETSCAPE-Bookmark-file-1>'))
assert.ok(exported.includes('PERSONAL_TOOLBAR_FOLDER="true"'))
assert.ok(exported.includes('示例 &amp; A'))
assert.ok(exported.includes('x=1&amp;y=2'))
assert.ok(exported.indexOf('示例 &amp; A') < exported.indexOf('示例 B'))
assert.ok(exported.indexOf('示例 B') < exported.indexOf('示例 C'))

const reimported = parseBookmarksHtml(exported)
assert.equal(reimported.ok, true)
if (!reimported.ok) throw new Error(reimported.error)
assert.equal(reimported.bookmarkCount, 4)
assert.equal(reimported.folderCount, 3)
assert.deepEqual(
  reimported.root.children.map((item) => item.title),
  ['书签栏', '空文件夹', '根书签']
)
console.log('✓ 导出后再导入，文件夹结构与顺序保持不变')

const special = createRootFolder()
const specialFolder = createFolder('A & <B> "引号"')
specialFolder.children.push(
  createBookmark('标题 & < > "引号"', 'https://example.com/?a=1&b=2', { addDate: 1700000200 })
)
special.children.push(specialFolder)
const specialAgain = parseBookmarksHtml(serializeBookmarks(special))
assert.equal(specialAgain.ok, true)
if (!specialAgain.ok) throw new Error(specialAgain.error)
const specialNode = specialAgain.root.children[0]
assert.equal(specialNode.type, 'folder')
if (specialNode.type !== 'folder') throw new Error('特殊字符文件夹丢失')
assert.equal(specialNode.title, 'A & <B> "引号"')
const specialLink = specialNode.children[0]
assert.equal(specialLink.type, 'bookmark')
if (specialLink.type !== 'bookmark') throw new Error('特殊字符书签丢失')
assert.equal(specialLink.title, '标题 & < > "引号"')
assert.equal(specialLink.url, 'https://example.com/?a=1&b=2')
console.log('✓ HTML 特殊字符转义与还原')

const existing = createRootFolder()
existing.children.push(createBookmark('重复', 'https://example.com/dup'))
existing.children.push(createBookmark('保留', 'https://example.com/keep'))

const incoming = createRootFolder()
const workFolder = createFolder('工作')
workFolder.children.push(createBookmark('重复', 'https://example.com/dup'))
workFolder.children.push(createBookmark('新书签', 'https://example.com/new'))
workFolder.children.push(createBookmark('新书签', 'https://example.com/new'))
const allDuplicateFolder = createFolder('全是重复')
allDuplicateFolder.children.push(createBookmark('重复', 'https://example.com/dup'))
const emptyFolder = createFolder('源文件空文件夹')
incoming.children.push(workFolder, allDuplicateFolder, emptyFolder)

const analysis = analyzeImport(incoming, existing)
assert.equal(analysis.totalBookmarkCount, 4)
assert.equal(analysis.duplicates.length, 3)
assert.equal(analysis.newBookmarkCount, 1)
assert.equal(analysis.duplicateIds.size, 3)

const filtered = removeDuplicateBookmarks(incoming, analysis.duplicateIds)
assert.deepEqual(
  filtered.children.map((item) => item.title),
  ['工作', '源文件空文件夹']
)
const filteredWork = filtered.children[0]
assert.equal(filteredWork.type, 'folder')
if (filteredWork.type !== 'folder') throw new Error('去重后工作文件夹丢失')
assert.deepEqual(
  filteredWork.children.map((item) => item.title),
  ['新书签']
)
console.log('✓ 重复检测：跨文件夹、文件内重复、跳过重复后保留顺序')

const mergeTarget = createRootFolder()
const targetWork = createFolder('工作')
const targetProject = createFolder('项目')
targetProject.children.push(createBookmark('旧项目', 'https://example.com/old-project'))
targetWork.children.push(createBookmark('旧书签', 'https://example.com/old'), targetProject)
mergeTarget.children.push(targetWork)

const mergeIncoming = createRootFolder()
const incomingWork = createFolder('工作')
const incomingProject = createFolder('项目')
incomingProject.children.push(createBookmark('新项目', 'https://example.com/new-project'))
const incomingOther = createFolder('其他')
incomingOther.children.push(createBookmark('其他书签', 'https://example.com/other'))
incomingWork.children.push(
  createBookmark('新书签', 'https://example.com/new'),
  incomingProject,
  incomingOther
)
mergeIncoming.children.push(incomingWork)

mergeFolderChildren(mergeTarget, mergeIncoming.children)

assert.equal(mergeTarget.children.length, 1)
assert.equal(mergeTarget.children[0].id, targetWork.id)
assert.deepEqual(
  targetWork.children.map((item) => item.title),
  ['项目', '其他', '旧书签', '新书签']
)
assert.equal(targetWork.children[0].id, targetProject.id, '同名子文件夹没有复用原 folder')
assert.deepEqual(
  targetProject.children.map((item) => item.title),
  ['旧项目', '新项目']
)
console.log('✓ 导入合并：同名文件夹递归合并，保留原文件夹和新内容顺序')

const scopedMerge = createRootFolder()
const scopedA = createFolder('A')
scopedA.children.push(createFolder('X'))
scopedMerge.children.push(scopedA)
const scopedIncoming = createRootFolder()
const scopedB = createFolder('B')
const scopedBX = createFolder('X')
scopedBX.children.push(createBookmark('B 的 X', 'https://example.com/bx'))
scopedB.children.push(scopedBX)
scopedIncoming.children.push(scopedB)

mergeFolderChildren(scopedMerge, scopedIncoming.children)
assert.equal(scopedMerge.children.length, 2)
const mergedB = scopedMerge.children[1]
assert.equal(mergedB.type, 'folder')
if (mergedB.type !== 'folder') throw new Error('不同父级的同名文件夹被错误合并')
assert.equal(mergedB.children.length, 1)
assert.equal(mergedB.children[0].title, 'X')
assert.equal(scopedMerge.children[0].children.length, 1)
console.log('✓ 同名文件夹只合并同一父级，不影响其他层级')

const batchRootA = createRootFolder()
const batchWorkA = createFolder('工作')
batchWorkA.children.push(createBookmark('示例 A', 'https://example.com/batch-a'))
batchRootA.children.push(batchWorkA, createBookmark('根书签', 'https://example.com/batch-root'))

const batchRootB = createRootFolder()
const batchStudy = createFolder('学习')
batchStudy.children.push(createBookmark('示例 A', 'https://example.com/batch-a'))
const batchWorkB = createFolder('工作')
batchWorkB.children.push(createBookmark('示例 B', 'https://example.com/batch-b'))
batchRootB.children.push(batchStudy, batchWorkB)

const batchCombined = mergeImportRoots([batchRootA, batchRootB])
assert.deepEqual(
  batchCombined.children.map((item) => item.title),
  ['工作', '学习', '根书签'],
  '多文件合并没有按文件顺序合并或文件夹没有置顶'
)
const batchWork = batchCombined.children[0]
assert.equal(batchWork.type, 'folder')
if (batchWork.type !== 'folder') throw new Error('合并后工作文件夹丢失')
assert.deepEqual(
  batchWork.children.map((item) => item.title),
  ['示例 A', '示例 B'],
  '跨文件同名文件夹没有合并'
)

const batchAnalysis = analyzeImport(batchCombined, createRootFolder())
assert.equal(batchAnalysis.totalBookmarkCount, 4)
assert.equal(batchAnalysis.duplicates.length, 1)
assert.equal(batchAnalysis.newBookmarkCount, 3)
console.log('✓ 多文件导入：按顺序合并，跨文件同名文件夹合并并识别重复书签')

const names = createRootFolder()
names.children.push(createFolder('资料'), createBookmark('资料', 'https://example.com/names'))
assert.equal(hasSiblingFolder(names, '资料'), true)
assert.equal(hasSiblingFolder(names, ' 资料 '), true)
assert.equal(hasSiblingFolder(names, '资料', names.children[0].id), false)
assert.equal(hasSiblingFolder(names, '书签同名不影响文件夹'), false)
console.log('✓ 同一父级下的同名文件夹检测（书签不参与）')

const legacy = createRootFolder()
const legacyFirst = createFolder('工作')
const legacyProject = createFolder('项目')
legacyProject.children.push(createBookmark('旧项目', 'https://example.com/legacy-project'))
legacyFirst.children.push(createBookmark('旧书签', 'https://example.com/legacy-a'), legacyProject)
const legacySecond = createFolder('工作')
const legacyProjectAgain = createFolder('项目')
legacyProjectAgain.children.push(createBookmark('新项目', 'https://example.com/legacy-project-2'))
legacySecond.children.push(
  createBookmark('新书签', 'https://example.com/legacy-b'),
  legacyProjectAgain
)
legacy.children.push(legacyFirst, legacySecond)

assert.equal(mergeDuplicateSiblingFolders(legacy), true)
assert.equal(legacy.children.length, 1)
assert.equal(legacy.children[0].id, legacyFirst.id)
assert.deepEqual(
  legacyFirst.children.map((item) => item.title),
  ['项目', '旧书签', '新书签']
)
assert.equal(legacyFirst.children[0].id, legacyProject.id)
assert.deepEqual(
  legacyProject.children.map((item) => item.title),
  ['旧项目', '新项目']
)
assert.equal(mergeDuplicateSiblingFolders(legacy), false)
console.log('✓ 加载时合并旧数据里的同名文件夹，保留第一个位置并递归合并')

const tree = createRootFolder()
const folderA = createFolder('A')
const folderB = createFolder('B')
const movable = createBookmark('可移动', 'https://example.com/move')
folderA.children.push(movable)
tree.children.push(folderA, folderB)

assert.equal(findFolder(tree, folderB.id)?.title, 'B')
assert.deepEqual(
  findFolderPath(tree, folderA.id)?.map((entry) => entry.label),
  ['全部书签', 'A']
)
assert.ok(listFolderOptions(tree).some((option) => option.label === 'B'))
assert.equal(hasBookmark(tree, movable.url, movable.title), true)

assert.equal(moveItem(tree, movable.id, folderB.id), true)
assert.equal(folderA.children.length, 0)
assert.deepEqual(
  folderB.children.map((item) => item.title),
  ['可移动']
)
assert.equal(moveItem(tree, folderA.id, folderA.id), false)
assert.equal(removeItem(tree, folderB.id), true)
assert.equal(findFolder(tree, folderB.id), null)
console.log('✓ 文件夹查找、路径、移动与删除')

const moveTree = createRootFolder()
const moveFolderA = createFolder('A', { addDate: 1_000 })
const moveFolderB = createFolder('B', { addDate: 2_000 })
const moveFolderC = createFolder('C', { addDate: 3_000 })
const moveBookmarkOne = createBookmark('一', 'https://example.com/1')
const moveBookmarkTwo = createBookmark('二', 'https://example.com/2')
const moveBookmarkThree = createBookmark('三', 'https://example.com/3')
const moveBookmarkFour = createBookmark('四', 'https://example.com/4')
const nestedMoveFolder = createFolder('嵌套')
nestedMoveFolder.children.push(moveBookmarkFour)
moveFolderA.children.push(moveBookmarkOne, nestedMoveFolder)
moveFolderB.children.push(moveBookmarkTwo, moveBookmarkThree)
moveTree.children.push(moveFolderA, moveFolderB, moveFolderC)

assert.deepEqual(
  moveItemsToFolder(moveTree, [moveBookmarkThree.id, moveBookmarkOne.id], moveFolderC.id),
  { moved: 2, movedBookmarks: 2, movedFolders: 0 }
)
assert.deepEqual(
  moveFolderC.children.map((item) => item.title),
  ['一', '三'],
  '批量移动书签没有保持树内顺序'
)
assert.deepEqual(
  moveFolderB.children.map((item) => item.title),
  ['二']
)

assert.deepEqual(
  moveItemsToFolder(moveTree, [nestedMoveFolder.id], moveFolderB.id),
  { moved: 1, movedBookmarks: 0, movedFolders: 1 },
  '文件夹没有被移动'
)
assert.deepEqual(
  moveFolderB.children.map((item) => item.title),
  ['嵌套', '二'],
  '移动后的文件夹没有排在书签前面'
)
assert.equal(findFolder(moveTree, nestedMoveFolder.id)?.title, '嵌套')
assert.deepEqual(
  nestedMoveFolder.children.map((item) => item.title),
  ['四'],
  '移动文件夹时丢失了内部书签'
)
assert.equal(moveFolderA.children.length, 0)

assert.equal(
  moveItemsToFolder(moveTree, [moveFolderB.id], moveFolderB.id).moved,
  0,
  '文件夹不能移动到自身'
)
assert.equal(
  moveItemsToFolder(moveTree, [moveFolderB.id], nestedMoveFolder.id).moved,
  0,
  '文件夹不能移动到自己的子文件夹'
)

const moveMergeTarget = createFolder('目标')
const moveSameNameFolder = createFolder('同名')
moveSameNameFolder.children.push(createBookmark('已有', 'https://example.com/keep'))
moveMergeTarget.children.push(moveSameNameFolder)
const moveIncomingFolder = createFolder('同名')
moveIncomingFolder.children.push(createBookmark('新来的', 'https://example.com/in'))
moveTree.children.push(moveMergeTarget, moveIncomingFolder)
assert.deepEqual(moveItemsToFolder(moveTree, [moveIncomingFolder.id], moveMergeTarget.id), {
  moved: 1,
  movedBookmarks: 0,
  movedFolders: 1
})
assert.equal(findFolder(moveTree, moveIncomingFolder.id), null, '同名文件夹没有合并')
assert.deepEqual(
  moveSameNameFolder.children.map((item) => item.title),
  ['已有', '新来的']
)

assert.equal(moveItemsToFolder(moveTree, [moveBookmarkTwo.id], 'missing-folder').moved, 0)
assert.equal(moveItemsToFolder(moveTree, [], moveFolderA.id).moved, 0)
console.log('✓ 批量移动：书签和文件夹、文件夹置于书签前、禁止移入自身或子文件夹、同名合并')

const sortTree = createRootFolder()
const folderNewer = createFolder('Folder A', { addDate: 3_000 })
const folderOlder = createFolder('Folder B', { addDate: 2_000 })
const linkNewest = createBookmark('Bookmark A', 'https://example.com/sort-a', { addDate: 2_500 })
const linkOlder = createBookmark('Bookmark B', 'https://example.com/sort-b', { addDate: 2_600 })
const linkOldest = createBookmark('Bookmark C', 'https://example.com/sort-c', { addDate: 1_000 })
const linkUndated = createBookmark('Bookmark D', 'https://example.com/sort-d')
linkUndated.addDate = undefined
sortTree.children.push(linkOlder, folderOlder, linkOldest, folderNewer, linkNewest, linkUndated)

assert.equal(normalizeFolderOrder(sortTree), true)
const groupedOrder = [
  'Folder B',
  'Folder A',
  'Bookmark B',
  'Bookmark C',
  'Bookmark A',
  'Bookmark D'
]
assert.deepEqual(
  sortTree.children.map((item) => item.title),
  groupedOrder
)
assert.equal(normalizeFolderOrder(sortTree), false)

assert.deepEqual(
  orderChildren(sortTree, 'title').map((item) => item.title),
  ['Folder A', 'Folder B', 'Bookmark A', 'Bookmark B', 'Bookmark C', 'Bookmark D']
)
assert.deepEqual(
  orderChildren(sortTree, 'newest').map((item) => item.title),
  ['Folder A', 'Folder B', 'Bookmark B', 'Bookmark A', 'Bookmark C', 'Bookmark D']
)
assert.deepEqual(
  orderChildren(sortTree, 'oldest').map((item) => item.title),
  ['Folder B', 'Folder A', 'Bookmark C', 'Bookmark A', 'Bookmark B', 'Bookmark D']
)
assert.deepEqual(
  sortTree.children.map((item) => item.title),
  groupedOrder,
  '计算展示顺序不能改动 children 本身'
)
console.log('✓ 排序：文件夹与书签分组独立排序，文件夹始终置顶，无日期条目排最后')

const memory = createRootFolder()
const memFolderNew = createFolder('新文件夹', { addDate: 5_000 })
const memFolderOld = createFolder('旧文件夹', { addDate: 1_000 })
const memOne = createBookmark('一', 'https://example.com/mem-1', { addDate: 2_000 })
const memTwo = createBookmark('二', 'https://example.com/mem-2', { addDate: 3_000 })
const memThree = createBookmark('三', 'https://example.com/mem-3', { addDate: 4_000 })
memory.children.push(memFolderNew, memFolderOld, memOne, memTwo, memThree)

assert.equal(reorderFolderItems(memory, 'oldest', 'bookmark', [memThree.id, memOne.id]), true)
assert.equal(
  reorderFolderItems(memory, 'oldest', 'folder', [memFolderNew.id, memFolderOld.id]),
  true
)
assert.deepEqual(
  orderChildren(memory, 'oldest').map((item) => item.title),
  ['新文件夹', '旧文件夹', '三', '一', '二']
)
assert.deepEqual(
  orderChildren(memory, 'newest').map((item) => item.title),
  ['新文件夹', '旧文件夹', '三', '二', '一'],
  '拖动最旧排序不应影响最新排序'
)
assert.equal(reorderFolderItems(memory, 'oldest', 'bookmark', [memThree.id, memOne.id]), false)
assert.equal(reorderFolderItems(memory, 'oldest', 'bookmark', [memOne.id, 'missing-id']), true)
assert.deepEqual(
  orderChildren(memory, 'oldest').map((item) => item.title),
  ['新文件夹', '旧文件夹', '一', '三', '二']
)

const memLate = createBookmark('新来的', 'https://example.com/mem-late', { addDate: 9_000 })
const memEarlyFolder = createFolder('更早的文件夹', { addDate: 500 })
memory.children.push(memLate, memEarlyFolder)
assert.deepEqual(
  orderChildren(memory, 'oldest').map((item) => item.title),
  ['更早的文件夹', '新文件夹', '旧文件夹', '一', '三', '二', '新来的'],
  '新条目要按当前排序方式插入到记住的顺序里'
)
assert.deepEqual(
  orderChildren(memory, 'newest').map((item) => item.title),
  ['新文件夹', '旧文件夹', '更早的文件夹', '新来的', '三', '二', '一']
)

const memoryStored = parseStoredBookmarks(JSON.stringify({ version: 1, root: memory }))
assert.ok(memoryStored, '带排序记忆的数据无法解析')
assert.deepEqual(
  orderChildren(memoryStored, 'oldest').map((item) => item.title),
  ['更早的文件夹', '新文件夹', '旧文件夹', '一', '三', '二', '新来的'],
  '刷新后没有恢复排序记忆'
)
console.log('✓ 三种排序各自记住顺序，新条目按当前排序插入，刷新后不丢失')

const exportModeRoot = createRootFolder()
const exportFolder = createFolder('导出文件夹')
exportFolder.children.push(
  createBookmark('旧', 'https://example.com/old', { addDate: 1_000 }),
  createBookmark('新', 'https://example.com/new', { addDate: 2_000 })
)
exportModeRoot.children.push(exportFolder)
const exportedOldest = serializeBookmarks(exportModeRoot, 'oldest')
assert(
  exportedOldest.indexOf('>旧</A>') < exportedOldest.indexOf('>新</A>'),
  '按最旧导出时顺序错误'
)
const exportedNewest = serializeBookmarks(exportModeRoot, 'newest')
assert(
  exportedNewest.indexOf('>新</A>') < exportedNewest.indexOf('>旧</A>'),
  '按最新导出时顺序错误'
)
console.log('✓ 导出使用当前排序方式的顺序')

assert.deepEqual(removeItems(memory, [memOne.id, 'missing-id']), {
  removed: 1,
  removedBookmarks: 1,
  removedFolders: 0
})
assert.deepEqual(
  orderChildren(memory, 'oldest').map((item) => item.title),
  ['更早的文件夹', '新文件夹', '旧文件夹', '三', '二', '新来的']
)
assert.deepEqual(removeItems(memory, []), {
  removed: 0,
  removedBookmarks: 0,
  removedFolders: 0
})

const removeTree = createRootFolder()
const removeFolder = createFolder('待删文件夹')
removeFolder.children.push(createBookmark('里面的书签', 'https://example.com/inside'))
removeTree.children.push(removeFolder, createBookmark('留下的书签', 'https://example.com/keep'))
assert.deepEqual(removeItems(removeTree, [removeFolder.id, 'missing-id']), {
  removed: 1,
  removedBookmarks: 0,
  removedFolders: 1
})
assert.deepEqual(
  removeTree.children.map((item) => item.title),
  ['留下的书签'],
  '删除文件夹时没有连同内容一起删除'
)
console.log('✓ 批量删除：文件夹连同内容删除，忽略无效 id')

const stored = JSON.stringify({ version: 1, root: parsed.root })
const restored = parseStoredBookmarks(stored)
assert.ok(restored)
assert.deepEqual(
  collectBookmarkLinks(restored).map((bookmark) => bookmark.url),
  [
    'https://example.com/a?x=1&y=2',
    'https://example.com/b',
    'https://example.com/c',
    'https://example.com/root'
  ]
)
assert.equal(parseStoredBookmarks('{"version":2}'), null)
assert.equal(parseStoredBookmarks('not json'), null)
console.log('✓ 本地存储的解析与校验')

const empty = parseBookmarksHtml('<html><body><p>不是书签文件</p></body></html>')
assert.equal(empty.ok, false)
console.log('✓ 无法识别的内容会给出错误')

const searchRoot = createRootFolder()
const searchWork = createFolder('工作')
const searchProject = createFolder('项目 A')
const searchDeep = createBookmark('深层书签', 'https://example.com/deep?x=1')
const searchWeekly = createBookmark('周报', 'https://work.example.com/weekly')
searchProject.children.push(searchDeep)
searchWork.children.push(searchProject, searchWeekly)
const searchLife = createBookmark('生活书签', 'https://life.example.com')
const searchNote = createBookmark('项目笔记', 'https://note.example.com')
searchRoot.children.push(searchWork, searchLife, searchNote)

assert.deepEqual(
  collectFolderIds(searchRoot),
  ['root', searchWork.id, searchProject.id],
  '没有收集到整棵树里的全部文件夹 id'
)
console.log('✓ 收集全部文件夹 id，用于移动弹窗默认展开')

const titleResults = searchBookmarks(searchRoot, '书签')
assert.deepEqual(
  titleResults.map((result) => result.item.title),
  ['深层书签', '生活书签'],
  '按书签名搜索的结果异常'
)
assert.deepEqual(titleResults[0].path, ['全部书签', '工作', '项目 A'])
assert.equal(titleResults[0].parentId, searchProject.id)
assert.deepEqual(titleResults[1].path, ['全部书签'])
assert.equal(titleResults[1].parentId, searchRoot.id)

const folderResults = searchBookmarks(searchRoot, '工作')
assert.deepEqual(
  folderResults.map((result) => result.item.title),
  ['工作'],
  '按文件夹名搜索的结果异常'
)
assert.equal(folderResults[0].item.type, 'folder')

const urlResults = searchBookmarks(searchRoot, 'EXAMPLE.COM/DEEP')
assert.deepEqual(
  urlResults.map((result) => result.item.title),
  ['深层书签'],
  '按链接搜索没有忽略大小写'
)
assert.deepEqual(searchBookmarks(searchRoot, '   '), [], '空查询不应返回结果')
assert.deepEqual(searchBookmarks(searchRoot, '不存在xyz'), [], '无匹配时不应返回结果')

const mixedResults = searchBookmarks(searchRoot, '项目')
assert.deepEqual(
  mixedResults.map((result) => result.item.type),
  ['folder', 'bookmark'],
  '搜索结果没有把文件夹排在书签前面'
)
assert.deepEqual(
  mixedResults.map((result) => result.item.title),
  ['项目 A', '项目笔记'],
  '文件夹置顶后同一类型内的顺序异常'
)
console.log('✓ 搜索匹配文件夹名、书签名和链接，并返回所在路径，文件夹排在书签前面')

// 回收站
const trashNow = 1_700_000_000_000
assert.equal(clampTrashRetentionDays(0), MIN_TRASH_RETENTION_DAYS)
assert.equal(clampTrashRetentionDays(400), MAX_TRASH_RETENTION_DAYS)
assert.equal(clampTrashRetentionDays('7'), 7)
assert.equal(clampTrashRetentionDays(Number.NaN), 30)

const makeTrashRoot = () => {
  const root = createRootFolder()
  const work = createFolder('工作')
  const project = createFolder('项目 A')
  const deep = createBookmark('深层书签', 'https://example.com/deep?x=1')
  const weekly = createBookmark('周报', 'https://work.example.com/weekly')
  project.children.push(deep)
  work.children.push(project, weekly)
  root.children.push(work)
  return { root, work, project, deep, weekly }
}

const first = makeTrashRoot()
const folderEntry = collectTrashEntries(first.root, [first.project.id], 30, trashNow)[0]
assert.equal(folderEntry.parentId, first.work.id)
assert.deepEqual(folderEntry.path, ['全部书签', '工作'])
assert.equal(folderEntry.expiresAt, trashNow + 30 * TRASH_DAY_MS)
assert.equal(trashRemainingDays(folderEntry, trashNow), 30)
assert.equal(trashRemainingDays(folderEntry, trashNow + 29.2 * TRASH_DAY_MS), 1)
console.log('✓ 回收站记录删除前位置、路径和到期时间')

const expired = [folderEntry, { ...folderEntry, id: 'old', expiresAt: trashNow - 1 }]
assert.deepEqual(
  pruneExpiredTrash(expired, trashNow).map((entry) => entry.id),
  [folderEntry.id],
  '过期条目没有被清理'
)
console.log('✓ 回收站自动过滤到期条目')

const second = makeTrashRoot()
const weeklyEntry = collectTrashEntries(second.root, [second.weekly.id], 30, trashNow)[0]
removeItems(second.root, [second.weekly.id])
const weeklyRestore = restoreTrashEntry(second.root, weeklyEntry)
assert.equal(weeklyRestore.restored, true)
assert.equal(weeklyRestore.relocated, false)
assert.deepEqual(
  second.work.children.map((item) => item.title),
  ['项目 A', '周报'],
  '书签没有恢复到原来的文件夹'
)

const projectEntry = collectTrashEntries(second.root, [second.project.id], 30, trashNow)[0]
removeItems(second.root, [second.project.id])
const projectRestore = restoreTrashEntry(second.root, projectEntry)
assert.equal(projectRestore.restored, true)
assert.deepEqual(
  second.work.children.map((item) => item.title),
  ['项目 A', '周报'],
  '文件夹没有恢复到原来的位置'
)
assert.equal(second.project.children[0].title, '深层书签', '文件夹恢复后丢失了子内容')
console.log('✓ 恢复书签和文件夹到原位置，文件夹保留子内容')

const third = makeTrashRoot()
const orphanEntry = collectTrashEntries(third.root, [third.weekly.id], 30, trashNow)[0]
removeItems(third.root, [third.weekly.id, third.work.id])
const orphanRestore = restoreTrashEntry(third.root, orphanEntry)
assert.equal(orphanRestore.relocated, true)
assert.deepEqual(
  third.root.children.map((item) => item.title),
  ['周报'],
  '原文件夹不存在时没有恢复到全部书签'
)
console.log('✓ 原文件夹不存在时恢复到全部书签')

const fourth = makeTrashRoot()
const mergeEntry = {
  ...collectTrashEntries(fourth.root, [fourth.project.id], 30, trashNow)[0],
  parentId: fourth.root.id
}
removeItems(fourth.root, [fourth.project.id])
// 目标目录已有同名文件夹，恢复时应该合并进去
const existingProject = createFolder('项目 A')
existingProject.children.push(createBookmark('已有书签', 'https://existing.example.com'))
fourth.root.children.push(existingProject)
const mergedRestore = restoreTrashEntry(fourth.root, mergeEntry)
assert.equal(mergedRestore.merged, true)
assert.deepEqual(
  fourth.root.children.map((item) => item.title),
  ['工作', '项目 A'],
  '同名文件夹没有合并恢复'
)
assert.deepEqual(
  fourth.root.children[1].children.map((item) => item.title),
  ['已有书签', '深层书签'],
  '合并恢复时丢失了文件夹内容'
)

const fifth = makeTrashRoot()
const duplicateEntry = {
  ...collectTrashEntries(fifth.root, [fifth.weekly.id], 30, trashNow)[0],
  parentId: fifth.work.id
}
const skipped = restoreTrashEntry(fifth.root, duplicateEntry)
assert.equal(skipped.skipped, true)
assert.equal(skipped.restored, false)
assert.equal(
  fifth.work.children.filter((item) => item.title === '周报').length,
  1,
  '恢复重复书签时没有跳过'
)
console.log('✓ 文件夹同名合并、重复书签跳过')

console.log('\n书签工具测试全部通过。')
