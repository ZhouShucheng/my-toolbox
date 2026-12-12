import 'dart:io';

import 'package:path_provider/path_provider.dart';

import 'app_files_types.dart';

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
  Future<void> writeText(String path, String content) async {
    final file = File(path);
    await file.parent.create(recursive: true);
    final temp = File('$path.tmp');
    await temp.writeAsString(content, flush: true);
    await temp.rename(path);
  }
}

AppFiles createAppFiles() => IoAppFiles();
