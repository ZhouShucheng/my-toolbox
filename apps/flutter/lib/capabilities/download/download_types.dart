/// 下载能力的三端通用类型。
class DownloadRequest {
  const DownloadRequest({
    required this.url,
    required this.targetPath,
    this.headers = const {},
    this.backupUrls = const [],
    this.expectedSize,
    this.connections = 4,
    this.chunkMinBytes = 4 * 1024 * 1024,
  });

  final String url;
  final String targetPath;
  final Map<String, String> headers;

  /// 主地址失败时按顺序重试。
  final List<String> backupUrls;
  final int? expectedSize;

  /// 分块并发数；1 表示不分块。
  final int connections;

  /// 小于该体积不分块。
  final int chunkMinBytes;
}

class DownloadResult {
  const DownloadResult({required this.path, required this.bytes});

  final String path;
  final int bytes;
}

/// 用户取消。
class DownloadCanceled implements Exception {
  const DownloadCanceled();
}

/// 下载失败：`code` 与解析错误码同构，便于 UI 统一处理。
class DownloadFailure implements Exception {
  const DownloadFailure(this.code, this.message, {this.retryable = true});

  final String code;
  final String message;
  final bool retryable;

  @override
  String toString() => 'DownloadFailure($code): $message';
}

class CancelToken {
  bool _canceled = false;

  bool get isCanceled => _canceled;

  void cancel() => _canceled = true;

  void throwIfCanceled() {
    if (_canceled) throw const DownloadCanceled();
  }
}

typedef DownloadProgress = void Function(int received, int total);

abstract interface class Downloader {
  Future<DownloadResult> download(
    DownloadRequest request, {
    DownloadProgress? onProgress,
    CancelToken? cancel,
  });

  /// 清理上次失败的临时文件。
  Future<void> cleanup(String targetPath);
}
