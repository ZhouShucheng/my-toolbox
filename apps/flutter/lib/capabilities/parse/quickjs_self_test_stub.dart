import 'quickjs_self_test_types.dart';

/// Web 端不跑本地 bundle（平台接口无 CORS，解析走同源 `/api/direct`）。
Future<ParseSelfTestResult> runParseEngineSelfTest() async {
  return const ParseSelfTestResult(
    ok: true,
    lines: ['当前平台不加载本地解析引擎（Web 走 /api/direct）'],
  );
}
