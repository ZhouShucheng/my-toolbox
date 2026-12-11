import 'package:flutter_test/flutter_test.dart';
import 'package:toolbox_app/dev/spike/spike_runner.dart';

void main() {
  test('native 平台尚未实现解析运行时', () {
    expect(() => runParseSpike(), throwsUnsupportedError);
  });
}
