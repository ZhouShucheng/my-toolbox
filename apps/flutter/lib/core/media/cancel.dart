import 'dart:async';

enum StopReason { canceled, paused }

/// 协作式停止标记。下载支持暂停与取消，解析只用取消。
class CancelToken {
  final Completer<void> _completer = Completer<void>();
  StopReason? _reason;

  bool get isCanceled => _reason == StopReason.canceled;

  bool get isPaused => _reason == StopReason.paused;

  bool get isStopped => _reason != null;

  /// 停止时完成；用于让在途请求立刻结束。
  Future<void> get whenStopped => _completer.future;

  /// 解析侧沿用「取消」语义。
  Future<void> get whenCanceled => whenStopped;

  void cancel() => _stop(StopReason.canceled);

  void pause() => _stop(StopReason.paused);

  void throwIfCanceled() {
    final reason = _reason;
    if (reason != null) {
      throw CanceledException(paused: reason == StopReason.paused);
    }
  }

  void _stop(StopReason reason) {
    if (_reason != null) return;
    _reason = reason;
    _completer.complete();
  }
}

class CanceledException implements Exception {
  const CanceledException({this.paused = false});

  final bool paused;

  @override
  String toString() => paused ? '已暂停' : '已取消';
}
