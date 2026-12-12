import 'package:flutter/services.dart';

import 'notify_types.dart';

/// Android 原生通知通道：`toolbox/notify`。
///
/// 原生侧维护单条下载通知和一个前台服务；队列并发为 1，所以只用一个通知 id。
class IoTaskNotifier implements TaskNotifier {
  const IoTaskNotifier();

  static const _channel = MethodChannel('toolbox/notify');

  @override
  Future<void> requestPermission() async {
    try {
      await _channel.invokeMethod<void>('requestPermission');
    } catch (_) {
      // 没有原生实现或用户拒绝都不影响下载
    }
  }

  @override
  Future<void> start({
    required String title,
    required String text,
    required double progress,
  }) async {
    try {
      await _channel.invokeMethod<void>('start', {
        'title': title,
        'text': text,
        'progress': progress,
      });
    } catch (_) {
      // 通知失败不影响下载
    }
  }

  @override
  Future<void> update({
    required String title,
    required String text,
    required double progress,
  }) async {
    try {
      await _channel.invokeMethod<void>('update', {
        'title': title,
        'text': text,
        'progress': progress,
      });
    } catch (_) {
      // 通知失败不影响下载
    }
  }

  @override
  Future<void> finish({
    required String title,
    required String text,
    required bool ok,
  }) async {
    try {
      await _channel.invokeMethod<void>('finish', {
        'title': title,
        'text': text,
        'ok': ok,
      });
    } catch (_) {
      // 通知失败不影响下载
    }
  }

  @override
  Future<void> stop() async {
    try {
      await _channel.invokeMethod<void>('stop');
    } catch (_) {
      // 通知失败不影响下载
    }
  }

  @override
  Future<void> openDownloads() async {
    try {
      await _channel.invokeMethod<void>('openDownloads');
    } catch (_) {
      // 桌面 / Web 没有系统下载
    }
  }
}

TaskNotifier createTaskNotifier() => const IoTaskNotifier();
