import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../../capabilities/files/app_files.dart';
import '../../core/media/cancel.dart';
import '../../core/media/failure.dart';
import '../../core/media/plan.dart';

enum TaskPhase { queued, downloading, paused, done, failed, canceled }

/// 一次下载任务。任务只下载用户选中的资源，不再触发解析。
class MediaTask {
  MediaTask({
    required this.id,
    required this.plan,
    required this.selectedIndices,
    required this.createdAt,
    this.selectedCover = false,
  });

  final String id;
  final MediaPlan plan;
  final Set<int> selectedIndices;
  final bool selectedCover;
  final DateTime createdAt;

  final List<String> files = [];

  /// 已完成的资源下标；暂停后恢复时跳过它们。
  final Set<int> completedIndices = {};

  CancelToken cancel = CancelToken();
  TaskPhase phase = TaskPhase.queued;
  double progress = 0;
  int expectedFiles = 0;
  int bytes = 0;
  bool coverCompleted = false;
  String? errorCode;
  String? errorMessage;
  String? errorHint;
  DateTime? finishedAt;
  final List<String> warnings = [];

  bool get active =>
      phase == TaskPhase.queued || phase == TaskPhase.downloading;

  bool get finished =>
      phase == TaskPhase.done ||
      phase == TaskPhase.failed ||
      phase == TaskPhase.canceled;

  bool get paused => phase == TaskPhase.paused;

  String get displayTitle => plan.title.isNotEmpty ? plan.title : '未命名作品';
}

/// 任务的执行者：生产实现走下载器，测试里换成假实现。
abstract interface class MediaTaskRunner {
  /// 是否能做抽轨 / 合流（Web 与未打包 ffmpeg 时为 false）。
  bool get supportsAudioExtraction;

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

/// 并发固定为 1 的任务队列；支持暂停 / 恢复 / 取消。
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

  int get unfinishedCount =>
      tasks.where((task) => task.active || task.paused).length;

  Future<void> init() async {
    final loaded = await history.load();
    if (_disposed) return;
    if (entries.isEmpty) {
      entries.addAll(loaded.take(historyLimit));
      _notify();
    }
  }

  MediaTask submit(
    MediaPlan plan,
    Set<int> selectedIndices, {
    bool cover = false,
  }) {
    final now = DateTime.now();
    final task = MediaTask(
      id: '${now.millisecondsSinceEpoch}-${_seq++}',
      plan: plan,
      selectedIndices: Set.of(selectedIndices),
      selectedCover: cover,
      createdAt: now,
    );
    tasks.insert(0, task);
    _notify();
    unawaited(_pump());
    return task;
  }

  void pause(String id) {
    final task = _find(id);
    if (task == null || !task.active) return;
    if (task.phase == TaskPhase.queued) {
      task.phase = TaskPhase.paused;
      _notify();
      return;
    }
    task.cancel.pause();
  }

  void resume(String id) {
    final task = _find(id);
    if (task == null || !task.paused) return;
    task.cancel = CancelToken();
    task.phase = TaskPhase.queued;
    _notify();
    unawaited(_pump());
  }

  void cancel(String id) {
    final task = _find(id);
    if (task == null || task.finished) return;
    if (task.phase == TaskPhase.queued || task.phase == TaskPhase.paused) {
      task.phase = TaskPhase.canceled;
      task.finishedAt = DateTime.now();
      _record(task);
      _notify();
      return;
    }
    task.cancel.cancel();
  }

  void removeFinished() {
    tasks.removeWhere((task) => task.finished);
    _notify();
  }

  MediaTask? _find(String id) {
    for (final task in tasks) {
      if (task.id == id) return task;
    }
    return null;
  }

  Future<void> _pump() async {
    if (_busy) return;
    _busy = true;
    try {
      while (!_disposed) {
        final task = _nextQueued();
        if (task == null) break;
        task.phase = TaskPhase.downloading;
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
        } on CanceledException catch (error) {
          task.phase = error.paused ? TaskPhase.paused : TaskPhase.canceled;
        } catch (error) {
          task.phase = TaskPhase.failed;
          task.errorCode = 'INTERNAL';
          task.errorMessage = '$error';
          task.errorHint = hintFor('INTERNAL');
        }
        if (task.phase == TaskPhase.done) task.progress = 1;
        if (task.phase != TaskPhase.paused) {
          task.finishedAt = DateTime.now();
          _record(task);
        }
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
    if (_disposed || task.phase == TaskPhase.paused) return;
    final plan = task.plan;
    entries.insert(
      0,
      MediaHistoryEntry(
        title: plan.title.isNotEmpty ? plan.title : task.displayTitle,
        platform: plan.platform,
        kind: plan.kind.name,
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
