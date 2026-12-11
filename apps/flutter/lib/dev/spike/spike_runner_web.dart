import 'dart:js_interop';

@JS('__runSpike')
external JSPromise<JSString> _runSpike();

/// Web 端直接调用浏览器 JS 引擎里的 parse bundle（不内嵌 wasm）。
Future<String> runParseSpike() async {
  final result = await _runSpike().toDart;
  return result.toDart;
}
