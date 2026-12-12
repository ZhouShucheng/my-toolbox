import '../../core/media/cancel.dart';
import '../../core/media/failure.dart';
import '../../core/media/plan.dart';
import 'parse_types.dart';

/// Web 端不加载本地解析引擎：平台接口没有 CORS，解析走同源 `/api/direct`。
class UnsupportedParseEngine implements ParseEngine {
  const UnsupportedParseEngine();

  @override
  Future<MediaPlan> resolve(
    String input, {
    ParseOptions options = const ParseOptions(),
    CancelToken? cancel,
  }) async {
    throw const MediaFailure(
      code: 'UNSUPPORTED_PLATFORM',
      message: '当前平台不加载本地解析引擎',
      action: FailureAction.none,
      retryable: false,
    );
  }

  @override
  Future<void> close() async {}
}

ParseEngine createParseEngine({ParseHostConfig Function()? hostProvider}) =>
    const UnsupportedParseEngine();
