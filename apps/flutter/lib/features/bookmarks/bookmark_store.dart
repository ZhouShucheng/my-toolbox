import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../../capabilities/files/app_files.dart';
import '../../core/bookmarks/bookmarks.dart';

/// 书签树的落盘接口。
abstract interface class BookmarkSink {
  Future<({BookmarkFolder root, BookmarkSortMode sort})?> load();
  Future<void> save(BookmarkFolder root, BookmarkSortMode sort);
}

/// 回收站条目：保存被删节点的快照与原父文件夹。
class BookmarkTrashEntry {
  const BookmarkTrashEntry({
    required this.id,
    required this.parentId,
    required this.deletedAt,
    required this.node,
  });

  final String id;
  final String parentId;
  final DateTime deletedAt;
  final Map<String, dynamic> node;

  bool expired(DateTime now, int days) =>
      now.difference(deletedAt).inDays >= days;

  Map<String, dynamic> toJson() => {
    'id': id,
    'parentId': parentId,
    'deletedAt': deletedAt.toIso8601String(),
    'node': node,
  };

  factory BookmarkTrashEntry.fromJson(Map<String, dynamic> json) {
    final node = json['node'];
    if (node is! Map) throw const FormatException('回收站条目缺少节点');
    return BookmarkTrashEntry(
      id: '${json['id']}',
      parentId: '${json['parentId']}',
      deletedAt: DateTime.tryParse('${json['deletedAt']}') ?? DateTime.now(),
      node: node.cast<String, dynamic>(),
    );
  }
}

abstract interface class BookmarkTrashSink {
  Future<List<BookmarkTrashEntry>> load();
  Future<void> save(List<BookmarkTrashEntry> entries);
}

/// `<support>/bookmarks.json` 与 `<support>/bookmarks-trash.json`。
class JsonBookmarkSink implements BookmarkSink {
  JsonBookmarkSink(this.files);

  final AppFiles files;
  String? _path;

  Future<String> _filePath() async =>
      _path ??= '${await files.supportDir()}/bookmarks.json';

  @override
  Future<({BookmarkFolder root, BookmarkSortMode sort})?> load() async {
    try {
      final text = await files.readText(await _filePath());
      if (text == null || text.isEmpty) return null;
      final decoded = jsonDecode(text);
      if (decoded is! Map) return null;
      final root = parseStoredBookmarks(decoded['root']);
      if (root == null) return null;
      final sort = BookmarkSortMode.values.firstWhere(
        (mode) => mode.name == decoded['sort'],
        orElse: () => BookmarkSortMode.newest,
      );
      return (root: root, sort: sort);
    } catch (_) {
      return null;
    }
  }

  @override
  Future<void> save(BookmarkFolder root, BookmarkSortMode sort) async {
    try {
      await files.writeText(
        await _filePath(),
        jsonEncode({'version': 1, 'sort': sort.name, 'root': root.toJson()}),
      );
    } catch (_) {
      // 保存失败不影响当前编辑
    }
  }
}

class JsonBookmarkTrashSink implements BookmarkTrashSink {
  JsonBookmarkTrashSink(this.files);

  final AppFiles files;
  String? _path;

  Future<String> _filePath() async =>
      _path ??= '${await files.supportDir()}/bookmarks-trash.json';

  @override
  Future<List<BookmarkTrashEntry>> load() async {
    try {
      final text = await files.readText(await _filePath());
      if (text == null || text.isEmpty) return const [];
      final decoded = jsonDecode(text);
      final raw = decoded is Map ? decoded['entries'] : decoded;
      if (raw is! List) return const [];
      final result = <BookmarkTrashEntry>[];
      for (final item in raw.whereType<Map>()) {
        try {
          result.add(BookmarkTrashEntry.fromJson(item.cast<String, dynamic>()));
        } catch (_) {
          // 单条损坏不影响其他条目
        }
      }
      return result;
    } catch (_) {
      return const [];
    }
  }

  @override
  Future<void> save(List<BookmarkTrashEntry> entries) async {
    try {
      await files.writeText(
        await _filePath(),
        jsonEncode({
          'version': 1,
          'entries': entries.map((entry) => entry.toJson()).toList(),
        }),
      );
    } catch (_) {
      // 保存失败不影响当前编辑
    }
  }
}

class BookmarkImportOutcome {
  const BookmarkImportOutcome({
    required this.added,
    required this.duplicates,
    required this.bookmarks,
    required this.folders,
  });

  final int added;
  final int duplicates;
  final int bookmarks;
  final int folders;
}

/// 书签运行时状态：树、排序、回收站与导入导出。
class BookmarkStore extends ChangeNotifier {
  BookmarkStore({
    required this.sink,
    required this.trashSink,
    this.trashDays = 30,
  });

  static const trashLimit = 200;

  final BookmarkSink sink;
  final BookmarkTrashSink trashSink;
  final int trashDays;

  BookmarkFolder root = createRootFolder();
  BookmarkSortMode sortMode = BookmarkSortMode.newest;
  final List<BookmarkTrashEntry> trash = [];

  bool _disposed = false;
  Timer? _persistTimer;
  Timer? _trashTimer;

  /// 书签发生改动时通知同步客户端；由 AccountStore 挂接。
  void Function()? onChanged;

  Future<void> init() async {
    final loaded = await sink.load();
    final loadedTrash = await trashSink.load();
    if (_disposed) return;
    if (loaded != null) {
      root = loaded.root;
      sortMode = loaded.sort;
    }
    trash.addAll(loadedTrash);
    normalizeFolderOrder(root);
    purgeExpiredTrash(save: false);
    notifyListeners();
    unawaited(trashSink.save(List.unmodifiable(trash)));
  }

  /// 用云端副本替换本机书签，并立即落盘。
  Future<void> replaceFromRemote(
    BookmarkFolder root,
    BookmarkSortMode sort,
  ) async {
    this.root = root;
    sortMode = sort;
    normalizeFolderOrder(this.root);
    notifyListeners();
    await sink.save(this.root, sortMode);
  }

  /// 当前排序下，某个文件夹里按显示顺序排列的子项。
  List<BookmarkNode> childrenOf(String folderId) {
    final folder = findFolder(root, folderId);
    return folder == null ? const [] : orderedChildren(folder, sortMode);
  }

  void setSortMode(BookmarkSortMode mode) {
    if (sortMode == mode) return;
    sortMode = mode;
    notifyListeners();
    _persistSoon();
  }

  BookmarkFolder? addFolder(String parentId, String title) {
    final parent = findFolder(root, parentId);
    final trimmed = title.trim();
    if (parent == null || trimmed.isEmpty) return null;
    final existing = parent.children
        .whereType<BookmarkFolder>()
        .where((folder) => folder.title == trimmed)
        .firstOrNull;
    if (existing != null) return existing;
    final folder = createFolder(trimmed);
    insertBookmarkGrouped(parent, folder);
    normalizeFolderOrder(parent);
    notifyListeners();
    _persistSoon();
    return folder;
  }

  BookmarkLink? addBookmark(String parentId, String title, String url) {
    final parent = findFolder(root, parentId);
    final normalized = normalizeBookmarkUrl(url);
    if (parent == null || normalized == null) return null;
    final link = createBookmarkNode(title, normalized);
    final duplicate = parent.children
        .whereType<BookmarkLink>()
        .where((item) => item.url == link.url && item.title == link.title)
        .firstOrNull;
    if (duplicate != null) return duplicate;
    insertBookmarkGrouped(parent, link);
    normalizeFolderOrder(parent);
    notifyListeners();
    _persistSoon();
    return link;
  }

  bool rename(String id, String title) {
    final changed = renameBookmarkNode(root, id, title);
    if (changed) {
      notifyListeners();
      _persistSoon();
    }
    return changed;
  }

  bool move(String id, String targetFolderId) {
    final changed = moveBookmarkNode(root, id, targetFolderId);
    if (changed) {
      notifyListeners();
      _persistSoon();
    }
    return changed;
  }

  int moveMany(Set<String> ids, String targetFolderId) {
    var moved = 0;
    for (final id in ids) {
      if (moveBookmarkNode(root, id, targetFolderId)) moved += 1;
    }
    if (moved > 0) {
      notifyListeners();
      _persistSoon();
    }
    return moved;
  }

  int remove(String id) => removeMany({id});

  /// 删除到回收站；返回实际删除的数量。
  int removeMany(Set<String> ids) {
    if (ids.isEmpty) return 0;
    final now = DateTime.now();
    var removed = 0;
    for (final id in ids) {
      final node = findNode(root, id);
      final parent = findParent(root, id);
      if (node == null || parent == null) continue;
      trash.insert(
        0,
        BookmarkTrashEntry(
          id: node.id,
          parentId: parent.id,
          deletedAt: now,
          node: node.toJson(),
        ),
      );
      removed += 1;
    }
    if (removed == 0) return 0;
    if (trash.length > trashLimit) {
      trash.removeRange(trashLimit, trash.length);
    }
    removeBookmarkNodes(root, ids);
    notifyListeners();
    _persistSoon();
    _trashSoon();
    return removed;
  }

  void setOrder(String folderId, List<String> orderedIds) {
    final folder = findFolder(root, folderId);
    if (folder == null) return;
    setFolderOrder(folder, sortMode, orderedIds);
    notifyListeners();
    _persistSoon();
  }

  /// 导入浏览器 HTML；同名文件夹递归合并，重复书签跳过。
  BookmarkImportOutcome? importHtml(String html) {
    final parsed = parseBookmarksHtml(html);
    if (!parsed.ok) return null;
    final incoming = parsed.root!;
    final result = mergeBookmarkImport(root, incoming);
    notifyListeners();
    _persistSoon();
    return BookmarkImportOutcome(
      added: result.added,
      duplicates: result.duplicates,
      bookmarks: parsed.bookmarkCount,
      folders: parsed.folderCount,
    );
  }

  String exportHtml() => serializeBookmarks(root, sortMode);

  void restoreTrash(String id) {
    final index = trash.indexWhere((entry) => entry.id == id);
    if (index < 0) return;
    final entry = trash.removeAt(index);
    final parent = findFolder(root, entry.parentId) ?? root;
    final node = _nodeFromJson(entry.node);
    if (node != null) {
      insertBookmarkGrouped(parent, node);
      normalizeFolderOrder(parent);
    }
    notifyListeners();
    _persistSoon();
    _trashSoon();
  }

  void removeTrash(String id) {
    trash.removeWhere((entry) => entry.id == id);
    notifyListeners();
    _trashSoon();
  }

  void emptyTrash() {
    trash.clear();
    notifyListeners();
    _trashSoon();
  }

  void purgeExpiredTrash({bool save = true}) {
    final now = DateTime.now();
    final before = trash.length;
    trash.removeWhere((entry) => entry.expired(now, trashDays));
    if (save && trash.length != before) {
      notifyListeners();
      _trashSoon();
    }
  }

  static BookmarkNode? _nodeFromJson(Map<String, dynamic> json) =>
      bookmarkNodeFromJson(json);

  void _persistSoon() {
    if (_disposed) return;
    onChanged?.call();
    _persistTimer?.cancel();
    _persistTimer = Timer(const Duration(milliseconds: 300), () {
      unawaited(sink.save(root, sortMode));
    });
  }

  void _trashSoon() {
    if (_disposed) return;
    _trashTimer?.cancel();
    _trashTimer = Timer(const Duration(milliseconds: 300), () {
      unawaited(trashSink.save(List.unmodifiable(trash)));
    });
  }

  @override
  void dispose() {
    _disposed = true;
    _persistTimer?.cancel();
    _trashTimer?.cancel();
    super.dispose();
  }
}
