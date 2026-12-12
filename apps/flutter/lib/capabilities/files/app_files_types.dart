/// 应用文件系统的最小接口：只暴露任务需要的四个操作。
///
/// `features` 不直接碰 `dart:io`；目录来自 `path_provider`，写入走临时文件 + rename。
abstract interface class AppFiles {
  Future<String> supportDir();
  Future<String> downloadsDir();
  Future<String?> readText(String path);
  Future<void> writeText(String path, String content);
}
