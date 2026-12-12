import 'package:flutter_test/flutter_test.dart';
import 'package:toolbox_app/capabilities/download/download_types.dart';
import 'package:toolbox_app/capabilities/files/app_files.dart';
import 'package:toolbox_app/core/media/plan.dart';
import 'package:toolbox_app/features/media/task.dart';
import 'package:toolbox_app/features/media/task_runner.dart';

void main() {
  test('只下载选中的资源，保存到下载并清理副本', () async {
    final files = _FakeFiles();
    final downloader = _FakeDownloader();
    final runner = DefaultMediaTaskRunner(downloader: downloader, files: files);
    final task = _task(selected: {0, 2});

    await runner.run(task, cancel: task.cancel, onUpdate: () {});

    expect(downloader.requests, hasLength(2));
    expect(downloader.requests.first.headers['referer'], 'https://b.com/');
    expect(task.completedIndices, {0, 2});
    expect(task.files, ['Download/video.mp4', 'Download/image.jpg']);
    expect(files.deleted, hasLength(2));
    expect(task.progress, 1);
    expect(task.warnings, isEmpty);
  });

  test('抽轨音频跳过并记一条警告', () async {
    final downloader = _FakeDownloader();
    final runner = DefaultMediaTaskRunner(
      downloader: downloader,
      files: _FakeFiles(),
    );
    final task = _task(selected: {0, 3});

    await runner.run(task, cancel: task.cancel, onUpdate: () {});

    expect(downloader.requests, hasLength(1));
    expect(task.warnings.single, contains('音轨处理'));
  });

  test('封面作为独立资源下载', () async {
    final downloader = _FakeDownloader();
    final runner = DefaultMediaTaskRunner(
      downloader: downloader,
      files: _FakeFiles(),
    );
    final task = _task(selected: {0}, cover: true);

    await runner.run(task, cancel: task.cancel, onUpdate: () {});

    expect(downloader.requests, hasLength(2));
    expect(downloader.requests.last.url, 'https://i0.hdslb.com/cover.jpg');
    expect(task.coverCompleted, isTrue);
    expect(task.files.last, 'Download/固定样本_封面.jpg');
  });

  test('保存失败时保留应用目录副本并记警告', () async {
    final files = _FakeFiles()..failSave = true;
    final runner = DefaultMediaTaskRunner(
      downloader: _FakeDownloader(),
      files: files,
    );
    final task = _task(selected: {0});

    await runner.run(task, cancel: task.cancel, onUpdate: () {});

    expect(task.files, ['/base/t1/video.mp4']);
    expect(files.deleted, isEmpty);
    expect(task.warnings.single, contains('保存到系统「下载」失败'));
  });

  test('暂停时保留分块、不做清理', () async {
    final downloader = _FakeDownloader()..pauseOnCall = true;
    final runner = DefaultMediaTaskRunner(
      downloader: downloader,
      files: _FakeFiles(),
    );
    final task = _task(selected: {0});

    await expectLater(
      runner.run(task, cancel: task.cancel, onUpdate: () {}),
      throwsA(
        isA<CanceledException>().having(
          (error) => error.paused,
          'paused',
          isTrue,
        ),
      ),
    );
    expect(downloader.cleanups, 0);
  });

  test('取消时清理未完成的分块', () async {
    final downloader = _FakeDownloader()..cancelOnCall = true;
    final runner = DefaultMediaTaskRunner(
      downloader: downloader,
      files: _FakeFiles(),
    );
    final task = _task(selected: {0});

    await expectLater(
      runner.run(task, cancel: task.cancel, onUpdate: () {}),
      throwsA(
        isA<CanceledException>().having(
          (error) => error.paused,
          'paused',
          isFalse,
        ),
      ),
    );
    expect(downloader.cleanups, 1);
  });
}

MediaTask _task({required Set<int> selected, bool cover = false}) {
  final now = DateTime.now();
  return MediaTask(
    id: 't1',
    plan: _plan(),
    selectedIndices: selected,
    selectedCover: cover,
    createdAt: now,
  );
}

MediaPlan _plan() => const MediaPlan(
  platform: 'bilibili',
  kind: MediaPlanKind.video,
  title: '固定样本',
  format: 'dash',
  requiresMerge: false,
  authRequired: false,
  notices: [],
  cover: 'https://i0.hdslb.com/cover.jpg',
  assets: [
    MediaAsset(
      index: 0,
      role: MediaAssetRole.video,
      label: '720p',
      fileName: 'video.mp4',
      url: 'https://cdn/video.mp4',
      headers: {'referer': 'https://b.com/'},
      size: 1000,
    ),
    MediaAsset(
      index: 1,
      role: MediaAssetRole.audio,
      label: '音频（AAC）',
      fileName: 'audio.m4a',
      url: 'https://cdn/audio.m4a',
    ),
    MediaAsset(
      index: 2,
      role: MediaAssetRole.image,
      label: '图片 1',
      fileName: 'image.jpg',
      url: 'https://cdn/image.jpg',
      headers: {'referer': 'https://b.com/'},
    ),
    MediaAsset(
      index: 3,
      role: MediaAssetRole.audio,
      label: '音频（AAC_抽轨）',
      fileName: 'audio.m4a',
      extractFromIndex: 0,
    ),
  ],
);

class _FakeDownloader implements Downloader {
  final List<DownloadRequest> requests = [];
  bool pauseOnCall = false;
  bool cancelOnCall = false;
  int cleanups = 0;

  @override
  Future<DownloadResult> download(
    DownloadRequest request, {
    DownloadProgress? onProgress,
    CancelToken? cancel,
  }) async {
    requests.add(request);
    if (pauseOnCall) {
      cancel?.pause();
      throw const DownloadCanceled(paused: true);
    }
    if (cancelOnCall) {
      cancel?.cancel();
      throw const DownloadCanceled();
    }
    onProgress?.call(600, 1000);
    onProgress?.call(1000, 1000);
    return DownloadResult(path: request.targetPath, bytes: 1000);
  }

  @override
  Future<void> cleanup(String targetPath) async => cleanups += 1;
}

class _FakeFiles implements AppFiles {
  bool failSave = false;
  final List<String> deleted = [];

  @override
  Future<String> supportDir() async => '/base';

  @override
  Future<String> downloadsDir() async => '/base';

  @override
  Future<String?> readText(String path) async => null;

  @override
  Future<void> writeText(String path, String content) async {}

  @override
  Future<String> saveToDownloads(String sourcePath, String fileName) async {
    if (failSave) throw StateError('磁盘已满');
    return 'Download/$fileName';
  }

  @override
  Future<void> deleteFile(String path) async => deleted.add(path);
}
