import 'download_types.dart';

/// Web 端没有文件系统与后台下载：由浏览器自己处理（<a download> / 新标签）。
class UnsupportedDownloader implements Downloader {
  const UnsupportedDownloader();

  @override
  Future<DownloadResult> download(
    DownloadRequest request, {
    DownloadProgress? onProgress,
    CancelToken? cancel,
  }) {
    throw const DownloadFailure('DOWNLOAD_FAILED', '当前平台不支持应用内下载，请用浏览器打开');
  }

  @override
  Future<void> cleanup(String targetPath) async {}
}

Downloader createDownloader() => const UnsupportedDownloader();
