import 'app_files_types.dart';

/// Web 端没有应用目录：任务与历史只在当前会话内可见。
class StubAppFiles implements AppFiles {
  @override
  Future<String> supportDir() async => '';

  @override
  Future<String> downloadsDir() async => '';

  @override
  Future<String?> readText(String path) async => null;

  @override
  Future<void> writeText(String path, String content) async {}

  @override
  Future<String> saveToDownloads(String sourcePath, String fileName) async =>
      sourcePath;

  @override
  Future<void> deleteFile(String path) async {}

  @override
  Future<void> createZip(String zipPath, Map<String, String> entries) async =>
      throw UnsupportedError('当前平台不支持 ZIP 打包');
}

AppFiles createAppFiles() => StubAppFiles();
