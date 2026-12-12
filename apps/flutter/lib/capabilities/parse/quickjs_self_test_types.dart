/// 解析引擎自检结果，供设置页展示。
class ParseSelfTestResult {
  const ParseSelfTestResult({
    required this.ok,
    required this.lines,
    this.error,
  });

  final bool ok;
  final List<String> lines;
  final String? error;

  String get headline => ok ? '通过' : '失败';
}
