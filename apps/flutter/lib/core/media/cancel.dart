import 'dart:async';

/// 协作式取消标记。下载与解析共用。
class CancelToken {
  final Completer<void> _completer = Completer<void>();
  bool _canceled = false;

  bool get isCanceled => _canceled;

  /// 取消时完成；用于让在途请求立刻结束。
  Future<void> get whenCanceled => _completer.future;

  void cancel() {
    if (_canceled) return;
    _canceled = true;
    _completer.complete();
  }

  void throwIfCanceled() {
    if (_canceled) throw const CanceledException();
  }
}

class CanceledException implements Exception {
  const CanceledException();

  @override
  String toString() => '已取消';
}
