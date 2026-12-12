import 'probe_types.dart';

/// Web 端平台图片没有 CORS，封面大小 / 尺寸不探测；界面只显示已有字段。
class StubCoverProbe implements CoverProbe {
  const StubCoverProbe();

  @override
  Future<CoverInfo?> probe(
    String url, {
    Map<String, String> headers = const {},
  }) async => null;
}

CoverProbe createCoverProbe() => const StubCoverProbe();
