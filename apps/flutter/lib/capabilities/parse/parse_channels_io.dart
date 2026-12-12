import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter_js/flutter_js.dart';

/// 把 `hash` 注册成同步 JS→Dart 通道。
///
/// 只有抖音实况签名用 `md5`；放在 Dart 侧是为了复用 `crypto` 包，
/// 不在 JS 里再维护一份哈希实现。
void registerParseHostChannels(JavascriptRuntime runtime) {
  final channels = JavascriptRuntime
      .channelFunctionsRegistered[runtime.getEngineInstanceId()];
  if (channels == null) {
    throw StateError('flutter_js 通道未初始化');
  }
  channels['toolbox-hash'] = (dynamic args) {
    final map = args is Map ? args : const <String, dynamic>{};
    final algorithm = '${map['algorithm'] ?? ''}';
    final value = '${map['value'] ?? ''}';
    final bytes = utf8.encode(value);
    return switch (algorithm) {
      'md5' => md5.convert(bytes).toString(),
      'sha256' => sha256.convert(bytes).toString(),
      _ => throw ArgumentError('不支持的哈希算法：$algorithm'),
    };
  };
}
