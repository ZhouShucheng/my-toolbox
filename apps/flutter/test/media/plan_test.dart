import 'package:flutter_test/flutter_test.dart';
import 'package:toolbox_app/core/media/plan.dart';

const _valid = {
  'planVersion': 1,
  'platform': 'bilibili',
  'kind': 'video',
  'title': '固定样本',
  'format': 'dash',
  'requiresMerge': true,
  'authRequired': false,
  'archiveBase': null,
  'notices': ['匿名最高 720P'],
  'cover': 'https://example.com/cover.jpg',
  'coverFileName': 'B站_作者_固定样本_20231114_封面.jpg',
  'assets': [
    {
      'index': 0,
      'role': 'video',
      'label': '1280×720',
      'fileName': '固定样本.mp4',
      'url': 'https://example.com/video.m4s',
      'fetchUrl': 'https://example.com/video.m4s',
      'size': 1024,
      'width': 1280,
      'height': 720,
      'headers': {'referer': 'https://www.bilibili.com/'},
    },
    {
      'index': 1,
      'role': 'audio',
      'label': '音频（AAC）',
      'fileName': '固定样本_音频.m4a',
      'url': null,
      'extractFromIndex': 0,
    },
  ],
};

void main() {
  test('解析 MediaPlan', () {
    final plan = MediaPlan.fromJson(Map<String, dynamic>.from(_valid));
    expect(plan.platform, 'bilibili');
    expect(plan.kind, MediaPlanKind.video);
    expect(plan.requiresMerge, isTrue);
    expect(plan.assets, hasLength(2));
    expect(plan.coverFileName, 'B站_作者_固定样本_20231114_封面.jpg');
    expect(plan.assets.first.headers['referer'], contains('bilibili'));

    final audio = plan.assets.last;
    expect(audio.needsExtract, isTrue);
    expect(audio.available, isFalse);
    expect(plan.needsMerger, isTrue);
  });

  test('拒绝未知版本与缺字段', () {
    expect(
      () => MediaPlan.fromJson({..._valid, 'planVersion': 2}),
      throwsA(isA<FormatException>()),
    );
    expect(
      () => MediaPlan.fromJson({'planVersion': 1}),
      throwsA(isA<FormatException>()),
    );
  });
}
