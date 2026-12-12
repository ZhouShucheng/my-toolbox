import '../../capabilities/download/download.dart';
import '../../capabilities/download/download_types.dart';
import '../../capabilities/files/app_files.dart';
import '../../capabilities/parse/parse_engine.dart';
import '../../core/media/failure.dart';
import 'task.dart';

/// 生产实现：解析一次，然后把所有有直链的资源按顺序下载到应用目录。
///
/// 合流 / 抽轨依赖 ffmpeg，当前只跳过没有直链的抽轨音频；视频与图片照常下载。
class DefaultMediaTaskRunner implements MediaTaskRunner {
  DefaultMediaTaskRunner({
    ParseEngine? engine,
    Downloader? downloader,
    AppFiles? files,
  }) : _engine = engine ?? createParseEngine(),
       _downloader = downloader ?? createDownloader(),
       _files = files ?? createAppFiles();

  final ParseEngine _engine;
  final Downloader _downloader;
  final AppFiles _files;

  static const _connections = 4;
  static const _chunkMinBytes = 4 * 1024 * 1024;

  /// 与旧服务 `MAX_FILE_MB=512` 对齐，避免一个超大文件把手机存满。
  static const _maxFileBytes = 512 * 1024 * 1024;

  @override
  Future<void> run(
    MediaTask task, {
    required CancelToken cancel,
    required void Function() onUpdate,
  }) async {
    var lastPercent = -1;
    void reportProgress() {
      final percent = (task.progress * 100).floor();
      if (percent == lastPercent) return;
      lastPercent = percent;
      onUpdate();
    }

    final plan = await _engine.resolve(
      task.input,
      options: const ParseOptions(),
      cancel: cancel,
    );
    task.plan = plan;
    onUpdate();

    final assets = plan.assets
        .where((asset) => asset.downloadUrl != null)
        .toList(growable: false);
    task.expectedFiles = assets.length;
    if (assets.isEmpty) {
      throw MediaFailure(
        code: 'NO_MEDIA',
        message: hintFor('NO_MEDIA'),
        action: FailureAction.none,
        retryable: false,
      );
    }

    final root = await _files.downloadsDir();
    final dir = '$root/${task.id}';
    task.phase = TaskPhase.downloading;
    onUpdate();

    for (var index = 0; index < assets.length; index += 1) {
      cancel.throwIfCanceled();
      final asset = assets[index];
      final size = asset.size;
      if (size != null && size > _maxFileBytes) {
        throw MediaFailure(
          code: 'TOO_LARGE',
          message: hintFor('TOO_LARGE'),
          action: FailureAction.none,
          retryable: false,
        );
      }
      final target = '$dir/${asset.fileName}';
      try {
        final result = await _downloader.download(
          DownloadRequest(
            url: asset.downloadUrl!,
            targetPath: target,
            headers: asset.headers,
            backupUrls: asset.backupUrls,
            expectedSize: asset.size,
            connections: _connections,
            chunkMinBytes: _chunkMinBytes,
          ),
          cancel: cancel,
          onProgress: (received, total) {
            final fraction = total > 0 ? received / total : 0;
            task.progress = (index + fraction) / assets.length;
            reportProgress();
          },
        );
        var savedPath = result.path;
        try {
          savedPath = await _files.saveToDownloads(result.path, asset.fileName);
          if (savedPath != result.path) {
            await _files.deleteFile(result.path);
          }
        } catch (error) {
          // 保存失败时保留应用目录里的副本，至少文件还在
          task.warnings.add('保存到系统「下载」失败：$error');
          savedPath = result.path;
        }
        task.files.add(savedPath);
        task.bytes += result.bytes;
      } on DownloadCanceled {
        throw const CanceledException();
      } on DownloadFailure catch (failure) {
        throw MediaFailure(
          code: failure.code,
          message: failure.message,
          action: actionFor(failure.code),
          retryable: failure.retryable,
        );
      }
      task.progress = (index + 1) / assets.length;
      onUpdate();
    }
  }
}
