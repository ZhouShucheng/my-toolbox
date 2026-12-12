import 'self_test_types.dart';

/// Web 端不加载本地解析引擎（解析走同源 `/api/direct`）。
Future<ParseSelfTestResult> runParseSelfTest() async {
  return const ParseSelfTestResult([
    SelfTestStage(
      title: '解析引擎',
      ok: true,
      lines: ['当前平台不加载本地解析引擎（Web 走 /api/direct）'],
    ),
  ]);
}
