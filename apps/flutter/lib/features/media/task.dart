import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../../capabilities/files/app_files.dart';
import '../../core/media/cancel.dart';
import '../../core/media/failure.dart';
import '../../core/media/plan.dart';

enum TaskPhase { queued, parsing, downloading, done, failed, canceled }

/// 一次解析 / 下载任务。`input` 只在内存里，不写进历史。
class MediaTask {
  MediaTask({required this.id, required this.input, required this.createdAt});

  final String id;
  final String input;
  final DateTime createdAt;

  final CancelToken cancel = CancelToken();
  final List<String> files = [];

  /// 非致命问题（例如保存到系统下载失败、资源被跳过）。
  final List<String> warnings = [];

  TaskPhase phase = TaskPhase.queued;
  MediaPlan? plan;
  double progress = 0;
  int expectedFiles = 0;
  int bytes = 0;
  String? errorCode;
  String? errorMessage;
  String? errorHint;
  DateTime? finishedAt;

  bool get active =>
      phase == TaskPhase.queued ||
      phase == TaskPhase.parsing ||
      phase == TaskPhase.downloading;

  bool get finished => !active;

  String get displayTitle {
    final title = plan?.title;
    if (title != null && title.isNotEmpty) return title;
    return switch (phase) {
      TaskPhase.failed => '解析失败',
      TaskPhase.canceled => '已取消',
      _ => '解析中…',
    };
  }
}

/// 任务的执行者：生产实现走解析引擎 + 下载器，测试里换成假实现。
abstract interface class MediaTaskRunner {
  Future<void> run(
    MediaTask task, {
    required CancelToken cancel,
    required void Function() onUpdate,
  });
}

class MediaHistoryEntry {
  const MediaHistoryEntry({
    required this.title,
    required this.platform,
    required this.kind,
    required this.state,
    required this.createdAt,
    this.files = 0,
    this.bytes = 0,
  });

  final String title;
  final String platform;
  final String kind;
  final TaskPhase state;
  final DateTime createdAt;
  final int files;
  final int bytes;

  Map<String, dynamic> toJson() => {
    'title': title,
    'platform': platform,
    'kind': kind,
    'state': state.name,
    'at': createdAt.toIso8601String(),
    'files': files,
    'bytes': bytes,
  };

  factory MediaHistoryEntry.fromJson(Map<String, dynamic> json) {
    return MediaHistoryEntry(
      title: '${json['title'] ?? ''}',
      platform: '${json['platform'] ?? ''}',
      kind: '${json['kind'] ?? ''}',
      state: TaskPhase.values.firstWhere(
        (value) => value.name == json['state'],
        orElse: () => TaskPhase.done,
      ),
      createdAt: DateTime.tryParse('${json['at'] ?? ''}') ?? DateTime.now(),
      files: (json['files'] as num?)?.toInt() ?? 0,
      bytes: (json['bytes'] as num?)?.toInt() ?? 0,
    );
  }
}

abstract interface class MediaHistorySink {
  Future<List<MediaHistoryEntry>> load();
  Future<void> save(List<MediaHistoryEntry> entries);
}

/// JSON 落盘：`<support>/media-history.json`，只记标题、平台、大小，不记分享链接。
class JsonMediaHistorySink implements MediaHistorySink {
  JsonMediaHistorySink(this.files);

  final AppFiles files;
  String? _path;

  Future<String> _filePath() async =>
      _path ??= '${await files.supportDir()}/media-history.json';

  @override
  Future<List<MediaHistoryEntry>> load() async {
    try {
      final text = await files.readText(await _filePath());
      if (text == null || text.isEmpty) return const [];
      final decoded = jsonDecode(text);
      final raw = decoded is Map ? decoded['entries'] : decoded;
      if (raw is! List) return const [];
      return raw
          .whereType<Map>()
          .map(
            (item) => MediaHistoryEntry.fromJson(item.cast<String, dynamic>()),
          )
          .toList(growable: false);
    } catch (_) {
      return const [];
    }
  }

  @override
  Future<void> save(List<MediaHistoryEntry> entries) async {
    try {
      await files.writeText(
        await _filePath(),
        jsonEncode({
          'version': 1,
          'entries': entries.map((entry) => entry.toJson()).toList(),
        }),
      );
    } catch (_) {
      // 历史写失败不影响当前任务
    }
  }
}

/// 并发固定为 1 的任务队列；成功与失败的终态都写进历史。
class MediaTaskStore extends ChangeNotifier {
  MediaTaskStore({required this.runner, required this.history});

  static const historyLimit = 50;

  final MediaTaskRunner runner;
  final MediaHistorySink history;
  final List<MediaTask> tasks = [];
  final List<MediaHistoryEntry> entries = [];

  int _seq = 0;
  bool _busy = false;
  bool _disposed = false;

  Future<void> init() async {
    final loaded = await history.load();
    if (_disposed) return;
    // 加载期间可能有任务已经完成并写入，不能把它清掉。
    if (entries.isEmpty) {
      entries.addAll(loaded.take(historyLimit));
      _notify();
    }
  }

  MediaTask submit(String input) {
    final now = DateTime.now();
    final task = MediaTask(
      id: '${now.millisecondsSinceEpoch}-${_seq++}',
      input: input.trim(),
      createdAt: now,
    );
    tasks.insert(0, task);
    _notify();
    unawaited(_pump());
    return task;
  }

  void cancel(String id) {
    for (final task in tasks) {
      if (task.id == id) task.cancel.cancel();
    }
  }

  void removeFinished() {
    tasks.removeWhere((task) => task.finished);
    _notify();
  }

  Future<void> _pump() async {
    if (_busy) return;
    _busy = true;
    try {
      while (!_disposed) {
        final task = _nextQueued();
        if (task == null) break;
        task.phase = TaskPhase.parsing;
        _notify();
        try {
          await runner.run(task, cancel: task.cancel, onUpdate: _notify);
          task.phase = task.cancel.isCanceled
              ? TaskPhase.canceled
              : TaskPhase.done;
        } on MediaFailure catch (failure) {
          if (failure.code == 'CANCELED') {
            task.phase = TaskPhase.canceled;
          } else {
            task.phase = TaskPhase.failed;
            task.errorCode = failure.code;
            task.errorMessage = failure.message;
            task.errorHint = failure.hint ?? hintFor(failure.code);
          }
        } on CanceledException {
          task.phase = TaskPhase.canceled;
        } catch (error) {
          task.phase = TaskPhase.failed;
          task.errorCode = 'INTERNAL';
          task.errorMessage = '$error';
          task.errorHint = hintFor('INTERNAL');
        }
        if (task.phase == TaskPhase.done) task.progress = 1;
        task.finishedAt = DateTime.now();
        _record(task);
        _notify();
      }
    } finally {
      _busy = false;
    }
  }

  MediaTask? _nextQueued() {
    for (var index = tasks.length - 1; index >= 0; index -= 1) {
      if (tasks[index].phase == TaskPhase.queued) return tasks[index];
    }
    return null;
  }

  void _record(MediaTask task) {
    if (_disposed) return;
    final plan = task.plan;
    entries.insert(
      0,
      MediaHistoryEntry(
        title: plan?.title.isNotEmpty == true ? plan!.title : task.displayTitle,
        platform: plan?.platform ?? '',
        kind: plan?.kind.name ?? '',
        state: task.phase,
        createdAt: task.createdAt,
        files: task.files.length,
        bytes: task.bytes,
      ),
    );
    if (entries.length > historyLimit) {
      entries.removeRange(historyLimit, entries.length);
    }
    unawaited(history.save(List<MediaHistoryEntry>.unmodifiable(entries)));
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
