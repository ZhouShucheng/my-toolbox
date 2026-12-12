import '../../capabilities/download/download.dart';
import '../../capabilities/download/download_types.dart';
import '../../capabilities/files/app_files.dart';
import '../../core/media/failure.dart';
import '../../core/media/plan.dart';
import 'media_format.dart';
import 'task.dart';

/// 生产实现：只下载用户选中的资源，完成后写入系统「下载」。
///
/// 合流 / 抽轨依赖 ffmpeg，当前版本跳过没有直链的抽轨音频，并在任务里记提示。
class DefaultMediaTaskRunner implements MediaTaskRunner {
  DefaultMediaTaskRunner({Downloader? downloader, AppFiles? files})
    : _downloader = downloader ?? createDownloader(),
      _files = files ?? createAppFiles();

  final Downloader _downloader;
  final AppFiles _files;

  static const _connections = 4;
  static const _chunkMinBytes = 4 * 1024 * 1024;
  static const _maxFileBytes = 512 * 1024 * 1024;

  @override
  Future<void> run(
    MediaTask task, {
    required CancelToken cancel,
    required void Function() onUpdate,
  }) async {
    var lastPercent = -1;
    void report() {
      final percent = (task.progress * 100).floor();
      if (percent == lastPercent) return;
      lastPercent = percent;
      onUpdate();
    }

    if (task.plan.requiresMerge) {
      _warnOnce(task, '音视频合流尚未接入，本次保存的是独立流。');
    }

    final pending = <MediaAsset>[];
    for (final asset in task.plan.assets) {
      if (!task.selectedIndices.contains(asset.index)) continue;
      if (task.completedIndices.contains(asset.index)) continue;
      if (asset.needsExtract) {
        _warnOnce(task, '「${asset.label}」需要音轨处理，当前版本已跳过。');
        continue;
      }
      if (asset.downloadUrl == null) {
        _warnOnce(task, '「${asset.label}」没有可用直链，已跳过。');
        continue;
      }
      pending.add(asset);
    }

    final cover = task.selectedCover && !task.coverCompleted
        ? coverAssetFor(task.plan)
        : null;
    if (task.selectedCover && cover == null) {
      _warnOnce(task, '这个作品没有可用封面。');
    }

    final completed =
        task.completedIndices.length + (task.coverCompleted ? 1 : 0);
    final total = completed + pending.length + (cover == null ? 0 : 1);
    task.expectedFiles = total;
    if (total == 0) {
      throw MediaFailure(
        code: 'NO_MEDIA',
        message: hintFor('NO_MEDIA'),
        action: FailureAction.none,
        retryable: false,
      );
    }

    var done = completed;
    final root = await _files.downloadsDir();
    final dir = '$root/${task.id}';

    for (final asset in pending) {
      cancel.throwIfCanceled();
      final target = '$dir/${asset.fileName}';
      final result = await _download(
        asset,
        target,
        cancel: cancel,
        onProgress: (received, size) {
          task.progress = (done + (size > 0 ? received / size : 0)) / total;
          report();
        },
      );
      final saved = await _saveAndDelete(task, result.path, asset.fileName);
      task.completedIndices.add(asset.index);
      task.files.add(saved);
      task.bytes += result.bytes;
      done += 1;
      task.progress = done / total;
      onUpdate();
    }

    if (cover != null) {
      cancel.throwIfCanceled();
      final target = '$dir/${cover.fileName}';
      final result = await _download(
        cover,
        target,
        cancel: cancel,
        onProgress: (received, size) {
          task.progress = (done + (size > 0 ? received / size : 0)) / total;
          report();
        },
      );
      final saved = await _saveAndDelete(task, result.path, cover.fileName);
      task.coverCompleted = true;
      task.files.add(saved);
      task.bytes += result.bytes;
      done += 1;
      task.progress = done / total;
      onUpdate();
    }
  }

  Future<DownloadResult> _download(
    MediaAsset asset,
    String target, {
    required CancelToken cancel,
    required void Function(int received, int total) onProgress,
  }) async {
    final size = asset.size;
    if (size != null && size > _maxFileBytes) {
      throw MediaFailure(
        code: 'TOO_LARGE',
        message: hintFor('TOO_LARGE'),
        action: FailureAction.none,
        retryable: false,
      );
    }
    try {
      return await _downloader.download(
        DownloadRequest(
          url: asset.downloadUrl!,
          targetPath: target,
          headers: asset.headers,
          backupUrls: asset.backupUrls,
          expectedSize: size,
          connections: _connections,
          chunkMinBytes: _chunkMinBytes,
        ),
        cancel: cancel,
        onProgress: onProgress,
      );
    } on DownloadCanceled catch (error) {
      if (!error.paused) await _downloader.cleanup(target);
      throw CanceledException(paused: error.paused);
    } on DownloadFailure catch (failure) {
      throw MediaFailure(
        code: failure.code,
        message: failure.message,
        action: actionFor(failure.code),
        retryable: failure.retryable,
      );
    }
  }

  Future<String> _saveAndDelete(
    MediaTask task,
    String path,
    String fileName,
  ) async {
    try {
      final saved = await _files.saveToDownloads(path, fileName);
      if (saved != path) await _files.deleteFile(path);
      return saved;
    } catch (error) {
      // 保存失败时保留应用目录副本，至少文件还在
      task.warnings.add('保存到系统「下载」失败：$error');
      return path;
    }
  }

  void _warnOnce(MediaTask task, String message) {
    if (!task.warnings.contains(message)) task.warnings.add(message);
  }
}
