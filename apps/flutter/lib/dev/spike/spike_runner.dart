// Phase 0 Spike A 的解析运行时入口。
// Web 用浏览器引擎验证 bundle；native 端在 Phase 2 接 flutter_js。
export 'spike_runner_stub.dart'
    if (dart.library.js_interop) 'spike_runner_web.dart';
