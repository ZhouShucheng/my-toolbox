import 'package:flutter_test/flutter_test.dart';
import 'package:toolbox_app/capabilities/files/app_files.dart';
import 'package:toolbox_app/core/media/cancel.dart';
import 'package:toolbox_app/core/media/failure.dart';
import 'package:toolbox_app/core/media/plan.dart';
import 'package:toolbox_app/features/media/task.dart';

void main() {
  test('任务完成后写历史且进度收尾到 1', () async {
    final sink = _MemorySink();
    final store = MediaTaskStore(
      runner: _FakeRunner((task, cancel, update) async {
        task.files.add('/tmp/a.mp4');
        task.bytes = 100;
        update();
      }),
      history: sink,
    );
    await store.init();

    final task = store.submit(_plan('固定样本'), {0});
    await _wait(() => task.finished);

    expect(task.phase, TaskPhase.done);
    expect(task.progress, 1);
    expect(task.files, hasLength(1));
    expect(sink.entries, hasLength(1));
    expect(sink.entries.single.title, '固定样本');
    expect(sink.entries.single.state, TaskPhase.done);
    expect(sink.entries.single.bytes, 100);
    store.dispose();
  });

  test('失败任务保留错误码、文案与提示', () async {
    final sink = _MemorySink();
    final store = MediaTaskStore(
      runner: _FakeRunner((task, cancel, update) async {
        throw const MediaFailure(
          code: 'RESOLVE_FAILED',
          message: '作品不存在',
          action: FailureAction.retry,
          retryable: true,
        );
      }),
      history: sink,
    );
    await store.init();

    final task = store.submit(_plan('失败样本'), {0});
    await _wait(() => task.finished);

    expect(task.phase, TaskPhase.failed);
    expect(task.errorCode, 'RESOLVE_FAILED');
    expect(task.errorMessage, '作品不存在');
    expect(task.errorHint, hintFor('RESOLVE_FAILED'));
    expect(sink.entries.single.state, TaskPhase.failed);
    store.dispose();
  });

  test('队列并发固定为 1，按提交顺序执行', () async {
    final order = <String>[];
    final runner = _FakeRunner((task, cancel, update) async {
      order.add(task.displayTitle);
      await Future<void>.delayed(const Duration(milliseconds: 20));
    });
    final store = MediaTaskStore(runner: runner, history: _MemorySink());
    await store.init();

    final first = store.submit(_plan('one'), {0});
    final second = store.submit(_plan('two'), {0});
    await _wait(() => first.finished && second.finished);

    expect(runner.maxActive, 1);
    expect(order, ['one', 'two']);
    expect(first.phase, TaskPhase.done);
    expect(second.phase, TaskPhase.done);
    store.dispose();
  });

  test('暂停后可恢复，恢复时换新的停止标记', () async {
    var calls = 0;
    final store = MediaTaskStore(
      runner: _FakeRunner((task, cancel, update) async {
        calls += 1;
        if (calls == 1) {
          await cancel.whenStopped;
          throw CanceledException(paused: cancel.isPaused);
        }
      }),
      history: _MemorySink(),
    );
    await store.init();

    final task = store.submit(_plan('暂停样本'), {0});
    await _wait(() => task.phase == TaskPhase.downloading);
    store.pause(task.id);
    await _wait(() => task.phase == TaskPhase.paused);

    final oldToken = task.cancel;
    store.resume(task.id);
    await _wait(() => task.finished);

    expect(task.phase, TaskPhase.done);
    expect(identical(task.cancel, oldToken), isFalse);
    store.dispose();
  });

  test('取消在途任务', () async {
    final store = MediaTaskStore(
      runner: _FakeRunner((task, cancel, update) async {
        await cancel.whenStopped;
        throw CanceledException(paused: cancel.isPaused);
      }),
      history: _MemorySink(),
    );
    await store.init();

    final task = store.submit(_plan('取消样本'), {0});
    store.cancel(task.id);
    await _wait(() => task.finished);

    expect(task.phase, TaskPhase.canceled);
    store.dispose();
  });

  test('历史 JSON 往返不丢字段', () async {
    final files = _MemoryFiles();
    final sink = JsonMediaHistorySink(files);
    final entry = MediaHistoryEntry(
      title: '固定样本',
      platform: 'bilibili',
      kind: 'video',
      state: TaskPhase.done,
      createdAt: DateTime.parse('2026-12-12T08:00:00.000'),
      files: 2,
      bytes: 2048,
    );
    await sink.save([entry]);

    final loaded = await sink.load();
    expect(loaded, hasLength(1));
    expect(loaded.single.title, '固定样本');
    expect(loaded.single.platform, 'bilibili');
    expect(loaded.single.files, 2);
    expect(loaded.single.bytes, 2048);
    expect(loaded.single.createdAt, entry.createdAt);
  });
}

MediaPlan _plan(String title) => MediaPlan(
  platform: 'bilibili',
  kind: MediaPlanKind.video,
  title: title,
  format: 'progressive',
  requiresMerge: false,
  authRequired: false,
  notices: const [],
  assets: const [
    MediaAsset(
      index: 0,
      role: MediaAssetRole.video,
      label: '720p',
      fileName: 'video.mp4',
      url: 'https://cdn/video.mp4',
    ),
  ],
);

Future<void> _wait(bool Function() predicate) async {
  final deadline = DateTime.now().add(const Duration(seconds: 3));
  while (!predicate()) {
    if (DateTime.now().isAfter(deadline)) fail('等待任务结束超时');
    await Future<void>.delayed(const Duration(milliseconds: 5));
  }
}

class _FakeRunner implements MediaTaskRunner {
  @override
  bool get supportsAudioExtraction => true;

  _FakeRunner(this.body);

  final Future<void> Function(
    MediaTask task,
    CancelToken cancel,
    void Function() update,
  )
  body;

  int active = 0;
  int maxActive = 0;

  @override
  Future<void> run(
    MediaTask task, {
    required CancelToken cancel,
    required void Function() onUpdate,
  }) async {
    active += 1;
    if (active > maxActive) maxActive = active;
    try {
      await body(task, cancel, onUpdate);
    } finally {
      active -= 1;
    }
  }
}

class _MemorySink implements MediaHistorySink {
  List<MediaHistoryEntry> entries = const [];

  @override
  Future<List<MediaHistoryEntry>> load() async => entries;

  @override
  Future<void> save(List<MediaHistoryEntry> value) async =>
      entries = [...value];
}

class _MemoryFiles implements AppFiles {
  final Map<String, String> files = {};

  @override
  Future<String> supportDir() async => '/tmp/toolbox-test';

  @override
  Future<String> downloadsDir() async => '/tmp/toolbox-test/downloads';

  @override
  Future<String?> readText(String path) async => files[path];

  @override
  Future<void> writeText(String path, String content) async {
    files[path] = content;
  }

  @override
  Future<String> saveToDownloads(String sourcePath, String fileName) async =>
      'Download/$fileName';

  @override
  Future<void> deleteFile(String path) async {}

  @override
  Future<void> createZip(String zipPath, Map<String, String> entries) async =>
      files[zipPath] = entries.keys.join(',');
}
