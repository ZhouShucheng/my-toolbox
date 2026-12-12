import 'dart:io';

import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

import 'app_files_types.dart';

/// 原生保存通道：Android 写 MediaStore.Downloads；iOS / 桌面暂未实现。
const MethodChannel _channel = MethodChannel('toolbox/files');

class IoAppFiles implements AppFiles {
  String? _support;

  @override
  Future<String> supportDir() async {
    final cached = _support;
    if (cached != null) return cached;
    final dir = await getApplicationSupportDirectory();
    _support = dir.path;
    return dir.path;
  }

  @override
  Future<String> downloadsDir() async => '${await supportDir()}/downloads';

  @override
  Future<String?> readText(String path) async {
    try {
      final file = File(path);
      if (!await file.exists()) return null;
      return await file.readAsString();
    } catch (_) {
      return null;
    }
  }

  @override
  Future<String> saveToDownloads(String sourcePath, String fileName) async {
    try {
      final saved = await _channel.invokeMethod<String>('saveToDownloads', {
        'path': sourcePath,
        'fileName': fileName,
      });
      if (saved != null && saved.isNotEmpty) return saved;
    } on MissingPluginException {
      // iOS / 桌面还没有原生实现，先保留应用目录里的文件
    }
    return sourcePath;
  }

  @override
  Future<void> deleteFile(String path) async {
    try {
      final file = File(path);
      if (await file.exists()) await file.delete();
    } catch (_) {
      // 清理失败不影响已保存的文件
    }
  }

  @override
  Future<void> writeText(String path, String content) async {
    final file = File(path);
    await file.parent.create(recursive: true);
    final temp = File('$path.tmp');
    await temp.writeAsString(content, flush: true);
    await temp.rename(path);
  }
}

AppFiles createAppFiles() => IoAppFiles();
