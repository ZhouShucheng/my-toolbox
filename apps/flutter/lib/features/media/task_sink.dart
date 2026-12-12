import 'dart:convert';

import '../../capabilities/files/app_files.dart';
import 'task.dart';

/// 未结束任务的落盘接口。
abstract interface class MediaTaskSink {
  Future<List<MediaTask>> load();
  Future<void> save(List<MediaTask> tasks);
}

/// `<support>/tasks.json`：只保存进行中 / 已暂停任务，方便重启后继续。
///
/// 不写分享链接之外的隐私数据；`plan` 里已有平台直链，文件留在应用私有目录。
class JsonMediaTaskSink implements MediaTaskSink {
  JsonMediaTaskSink(this.files);

  final AppFiles files;
  String? _path;

  Future<String> _filePath() async =>
      _path ??= '${await files.supportDir()}/tasks.json';

  @override
  Future<List<MediaTask>> load() async {
    try {
      final text = await files.readText(await _filePath());
      if (text == null || text.isEmpty) return const [];
      final decoded = jsonDecode(text);
      final raw = decoded is Map ? decoded['tasks'] : decoded;
      if (raw is! List) return const [];
      final tasks = <MediaTask>[];
      for (final item in raw.whereType<Map>()) {
        try {
          tasks.add(MediaTask.fromJson(item.cast<String, dynamic>()));
        } catch (_) {
          // 单条损坏不影响其他任务
        }
      }
      return tasks;
    } catch (_) {
      return const [];
    }
  }

  @override
  Future<void> save(List<MediaTask> tasks) async {
    try {
      await files.writeText(
        await _filePath(),
        jsonEncode({
          'version': 1,
          'tasks': tasks
              .where((task) => task.persisted)
              .map((task) => task.toJson())
              .toList(),
        }),
      );
    } catch (_) {
      // 落盘失败不影响当前任务
    }
  }
}
