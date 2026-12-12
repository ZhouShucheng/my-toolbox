/// 应用文件系统的最小接口：只暴露任务需要的四个操作。
///
/// `features` 不直接碰 `dart:io`；目录来自 `path_provider`，写入走临时文件 + rename。
abstract interface class AppFiles {
  Future<String> supportDir();
  Future<String> downloadsDir();
  Future<String?> readText(String path);
  Future<void> writeText(String path, String content);

  /// 把应用目录里的文件写入系统「下载」，返回展示用路径（如 `Download/xxx.mp4`）。
  /// 平台没有实现时退回源路径。
  Future<String> saveToDownloads(String sourcePath, String fileName);

  Future<void> deleteFile(String path);

  /// 把多个文件写进一个 ZIP（`source path -> 归档内文件名`）。
  /// 平台不支持时抛出 `UnsupportedError`，调用方退回逐个文件保存。
  Future<void> createZip(String zipPath, Map<String, String> entries);
}
