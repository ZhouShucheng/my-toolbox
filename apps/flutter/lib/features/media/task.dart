import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../../capabilities/files/app_files.dart';
import '../../capabilities/notify/notify.dart';
import '../../core/media/cancel.dart';
import '../../core/media/failure.dart';
import '../../core/media/plan.dart';
import 'task_sink.dart';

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

  factory MediaTask.fromJson(Map<String, dynamic> json) {
    final rawPlan = json['plan'];
    if (rawPlan is! Map) throw const FormatException('任务缺少 plan');
    final task = MediaTask(
      id: '${json['id']}',
      plan: MediaPlan.fromJson(rawPlan.cast<String, dynamic>()),
      selectedIndices: _intSet(json['selectedIndices']),
      selectedCover: json['selectedCover'] == true,
      createdAt: DateTime.tryParse('${json['createdAt']}') ?? DateTime.now(),
    );
    task.completedIndices.addAll(_intSet(json['completedIndices']));
    task.files.addAll(_stringList(json['files']));
    task.warnings.addAll(_stringList(json['warnings']));
    task.phase = TaskPhase.values.firstWhere(
      (value) => value.name == json['phase'],
      orElse: () => TaskPhase.paused,
    );
    task.progress = (json['progress'] as num?)?.toDouble() ?? 0;
    task.expectedFiles = (json['expectedFiles'] as num?)?.toInt() ?? 0;
    task.bytes = (json['bytes'] as num?)?.toInt() ?? 0;
    task.coverCompleted = json['coverCompleted'] == true;
    task.errorCode = json['errorCode'] as String?;
    task.errorMessage = json['errorMessage'] as String?;
    task.errorHint = json['errorHint'] as String?;
    final finished = json['finishedAt'];
    if (finished is String) task.finishedAt = DateTime.tryParse(finished);
    return task;
  }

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

  /// 只持久化未结束的任务；已完成 / 失败 / 取消由历史记录表达。
  bool get persisted => active || paused;

  Map<String, dynamic> toJson() => {
    'id': id,
    'plan': plan.toJson(),
    'selectedIndices': selectedIndices.toList()..sort(),
    'selectedCover': selectedCover,
    'createdAt': createdAt.toIso8601String(),
    'completedIndices': completedIndices.toList()..sort(),
    'files': files,
    'warnings': warnings,
    'phase': phase.name,
    'progress': progress,
    'expectedFiles': expectedFiles,
    'bytes': bytes,
    'coverCompleted': coverCompleted,
    if (errorCode != null) 'errorCode': errorCode,
    if (errorMessage != null) 'errorMessage': errorMessage,
    if (errorHint != null) 'errorHint': errorHint,
    if (finishedAt != null) 'finishedAt': finishedAt!.toIso8601String(),
  };
}

Set<int> _intSet(Object? value) {
  if (value is! List) return {};
  return {
    for (final item in value)
      if (item is num) item.toInt(),
  };
}

List<String> _stringList(Object? value) {
  if (value is! List) return const [];
  return value.whereType<String>().toList(growable: false);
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

/// 并发固定为 1 的任务队列；支持暂停 / 恢复 / 取消、落盘与通知。
class MediaTaskStore extends ChangeNotifier {
  MediaTaskStore({
    required this.runner,
    required this.history,
    this.sink,
    this.files,
    this.notifier = const NoopTaskNotifier(),
  });

  static const historyLimit = 50;

  final MediaTaskRunner runner;
  final MediaHistorySink history;
  final MediaTaskSink? sink;
  final AppFiles? files;
  final TaskNotifier notifier;
  final List<MediaTask> tasks = [];
  final List<MediaHistoryEntry> entries = [];

  final Map<String, int> _notifiedPercent = {};
  int _seq = 0;
  bool _busy = false;
  bool _disposed = false;
  bool _permissionRequested = false;
  Timer? _persistTimer;

  int get unfinishedCount =>
      tasks.where((task) => task.active || task.paused).length;

  Future<void> init() async {
    final loadedHistory = await history.load();
    final taskSink = sink;
    final loadedTasks = taskSink == null
        ? const <MediaTask>[]
        : await taskSink.load();
    if (_disposed) return;
    if (entries.isEmpty) {
      entries.addAll(loadedHistory.take(historyLimit));
    }
    // 重启后把进行中的任务转成暂停：不静默续跑，等用户点「继续」。
    for (final task in loadedTasks) {
      if (!task.persisted) continue;
      if (task.active) task.phase = TaskPhase.paused;
      tasks.add(task);
    }
    await _cleanupOrphanDirs();
    _notify();
    if (taskSink != null) await taskSink.save(tasks);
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
    _persistSoon();
    unawaited(_pump());
    return task;
  }

  void pause(String id) {
    final task = _find(id);
    if (task == null || !task.active) return;
    if (task.phase == TaskPhase.queued) {
      task.phase = TaskPhase.paused;
      _persistSoon();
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
    _persistSoon();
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
      _persistSoon();
      _notify();
      unawaited(
        notifier.finish(title: task.displayTitle, text: '已取消', ok: false),
      );
      return;
    }
    task.cancel.cancel();
  }

  void removeFinished() {
    tasks.removeWhere((task) => task.finished);
    _notify();
    _persistSoon();
  }

  void clearHistory() {
    entries.clear();
    _notify();
    unawaited(history.save(const []));
  }

  /// 打开系统「下载」；由任务页的按钮调用。
  Future<void> openDownloads() => notifier.openDownloads();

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
        _persistSoon();
        unawaited(_startNotification(task));
        try {
          await runner.run(
            task,
            cancel: task.cancel,
            onUpdate: () {
              _notify();
              _notifyProgress(task);
            },
          );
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
        _persistSoon();
        await _finishNotification(task);
        _notify();
      }
    } finally {
      _busy = false;
    }
  }

  Future<void> _startNotification(MediaTask task) async {
    if (!_permissionRequested) {
      _permissionRequested = true;
      await notifier.requestPermission();
    }
    await notifier.start(
      title: task.displayTitle,
      text: '正在下载 0%',
      progress: 0,
    );
  }

  void _notifyProgress(MediaTask task) {
    final percent = (task.progress * 100).floor().clamp(0, 100);
    final last = _notifiedPercent[task.id] ?? -1;
    if (percent == last) return;
    // 通知更新按 2% 步进，避免高频跨平台调用。
    if (percent != 100 && percent - last < 2) return;
    _notifiedPercent[task.id] = percent;
    unawaited(
      notifier.update(
        title: task.displayTitle,
        text: '正在下载 $percent%',
        progress: task.progress.clamp(0, 1),
      ),
    );
  }

  Future<void> _finishNotification(MediaTask task) async {
    _notifiedPercent.remove(task.id);
    if (task.phase == TaskPhase.paused) {
      await notifier.update(
        title: task.displayTitle,
        text: '已暂停 ${(task.progress * 100).floor()}%',
        progress: task.progress.clamp(0, 1),
      );
      await notifier.finish(
        title: task.displayTitle,
        text: '已暂停 ${(task.progress * 100).floor()}%',
        ok: false,
      );
      return;
    }
    if (task.phase == TaskPhase.done) {
      await notifier.finish(
        title: task.displayTitle,
        text: '已完成 · ${task.files.length} 个文件 · ${formatTaskBytes(task.bytes)}',
        ok: true,
      );
      return;
    }
    final text = switch (task.phase) {
      TaskPhase.canceled => '已取消',
      TaskPhase.failed => '失败：${task.errorMessage ?? '未知错误'}',
      _ => '已结束',
    };
    await notifier.finish(title: task.displayTitle, text: text, ok: false);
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

  Future<void> _cleanupOrphanDirs() async {
    final appFiles = files;
    if (appFiles == null) return;
    try {
      final root = await appFiles.downloadsDir();
      final keep = {for (final task in tasks) task.id};
      final dirs = await appFiles.listSubdirs(root);
      for (final dir in dirs) {
        if (!keep.contains(dir)) await appFiles.deleteDir('$root/$dir');
      }
    } catch (_) {
      // 清理失败不影响任务恢复
    }
  }

  void _persistSoon() {
    if (sink == null || _disposed) return;
    _persistTimer?.cancel();
    _persistTimer = Timer(const Duration(milliseconds: 400), _persistNow);
  }

  void _persistNow() {
    final taskSink = sink;
    if (taskSink == null || _disposed) return;
    unawaited(taskSink.save(List<MediaTask>.unmodifiable(tasks)));
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _persistTimer?.cancel();
    _persistTimer = null;
    super.dispose();
  }
}

/// 与界面无关的字节格式，避免 `task.dart` 依赖展示层。
String formatTaskBytes(int bytes) {
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
  if (bytes < 1024 * 1024 * 1024) {
    return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
  }
  return '${(bytes / (1024 * 1024 * 1024)).toStringAsFixed(2)} GB';
}
