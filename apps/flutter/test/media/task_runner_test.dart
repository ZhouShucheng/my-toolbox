import 'package:flutter_test/flutter_test.dart';
import 'package:toolbox_app/capabilities/download/download_types.dart';
import 'package:toolbox_app/capabilities/files/app_files.dart';
import 'package:toolbox_app/capabilities/parse/parse_engine.dart';
import 'package:toolbox_app/core/media/failure.dart';
import 'package:toolbox_app/core/media/plan.dart';
import 'package:toolbox_app/features/media/task.dart';
import 'package:toolbox_app/features/media/task_runner.dart';

void main() {
  test('解析后只下载有直链的资源，保存到下载并清理副本', () async {
    final files = _FakeFiles();
    final downloader = _FakeDownloader();
    final runner = DefaultMediaTaskRunner(
      engine: _FakeEngine(_plan()),
      downloader: downloader,
      files: files,
    );
    final task = MediaTask(id: 't1', input: 'input', createdAt: DateTime.now());

    await runner.run(task, cancel: task.cancel, onUpdate: () {});

    expect(task.plan, isNotNull);
    expect(downloader.requests, hasLength(1));
    expect(downloader.requests.single.headers['referer'], 'https://b.com/');
    expect(downloader.requests.single.backupUrls, ['https://cdn/v2.mp4']);
    expect(task.files, ['Download/video.mp4']);
    expect(files.deleted, ['/base/t1/video.mp4']);
    expect(task.progress, 1);
    expect(task.warnings, isEmpty);
  });

  test('保存到下载失败时保留应用目录副本并记一条警告', () async {
    final files = _FakeFiles()..failSave = true;
    final runner = DefaultMediaTaskRunner(
      engine: _FakeEngine(_plan()),
      downloader: _FakeDownloader(),
      files: files,
    );
    final task = MediaTask(id: 't2', input: 'input', createdAt: DateTime.now());

    await runner.run(task, cancel: task.cancel, onUpdate: () {});

    expect(task.files, ['/base/t2/video.mp4']);
    expect(files.deleted, isEmpty);
    expect(task.warnings.single, contains('保存到系统「下载」失败'));
  });

  test('没有可直连资源时报 NO_MEDIA', () async {
    final runner = DefaultMediaTaskRunner(
      engine: _FakeEngine(_audioOnlyPlan()),
      downloader: _FakeDownloader(),
      files: _FakeFiles(),
    );
    final task = MediaTask(id: 't3', input: 'input', createdAt: DateTime.now());

    await expectLater(
      runner.run(task, cancel: task.cancel, onUpdate: () {}),
      throwsA(
        isA<MediaFailure>().having(
          (failure) => failure.code,
          'code',
          'NO_MEDIA',
        ),
      ),
    );
  });
}

MediaPlan _plan() => const MediaPlan(
  platform: 'bilibili',
  kind: MediaPlanKind.video,
  title: '固定样本',
  format: 'progressive',
  requiresMerge: false,
  authRequired: false,
  notices: [],
  assets: [
    MediaAsset(
      index: 0,
      role: MediaAssetRole.video,
      label: '720p',
      fileName: 'video.mp4',
      url: 'https://cdn/video.mp4',
      backupUrls: ['https://cdn/v2.mp4'],
      headers: {'referer': 'https://b.com/'},
      size: 1234,
    ),
    MediaAsset(
      index: 1,
      role: MediaAssetRole.audio,
      label: '音频（AAC_抽轨）',
      fileName: 'audio.m4a',
      extractFromIndex: 0,
    ),
  ],
);

MediaPlan _audioOnlyPlan() => const MediaPlan(
  platform: 'bilibili',
  kind: MediaPlanKind.video,
  title: '只有抽轨音频',
  format: 'dash',
  requiresMerge: true,
  authRequired: false,
  notices: [],
  assets: [
    MediaAsset(
      index: 0,
      role: MediaAssetRole.audio,
      label: '音频（AAC_抽轨）',
      fileName: 'audio.m4a',
      extractFromIndex: 0,
    ),
  ],
);

class _FakeEngine implements ParseEngine {
  _FakeEngine(this.plan);

  final MediaPlan plan;

  @override
  Future<MediaPlan> resolve(
    String input, {
    ParseOptions options = const ParseOptions(),
    CancelToken? cancel,
  }) async => plan;

  @override
  Future<void> close() async {}
}

class _FakeDownloader implements Downloader {
  final List<DownloadRequest> requests = [];

  @override
  Future<DownloadResult> download(
    DownloadRequest request, {
    DownloadProgress? onProgress,
    CancelToken? cancel,
  }) async {
    requests.add(request);
    onProgress?.call(600, 1234);
    onProgress?.call(1234, 1234);
    return DownloadResult(path: request.targetPath, bytes: 1234);
  }

  @override
  Future<void> cleanup(String targetPath) async {}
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
