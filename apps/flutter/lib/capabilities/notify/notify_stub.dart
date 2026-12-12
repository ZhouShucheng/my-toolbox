import 'notify_types.dart';

/// 不支持系统通知的平台：全部降级为无操作。
TaskNotifier createTaskNotifier() => const NoopTaskNotifier();
