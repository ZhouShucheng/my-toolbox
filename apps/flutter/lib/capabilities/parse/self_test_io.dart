import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_js/flutter_js.dart';

import '../../core/media/plan.dart';
import '../merge/merge.dart';
import 'parse_channels_io.dart';
import 'parse_engine_io.dart';
import 'parse_types.dart';
import 'self_test_types.dart';

/// 真机自检：先验证引擎与 bundle，再用固定样本跑完整解析链路（不访问外网）。
Future<ParseSelfTestResult> runParseSelfTest() async {
  final stages = <SelfTestStage>[await _engineProbe()];
  if (stages.last.ok) stages.add(await _bridgeProbe());
  stages.add(await _ffmpegProbe());
  return ParseSelfTestResult(stages);
}

Future<SelfTestStage> _ffmpegProbe() async {
  final merger = createMediaMerger();
  if (!merger.supported) {
    return const SelfTestStage(
      title: 'ffmpeg',
      ok: true,
      lines: ['当前平台不支持本地音视频处理'],
    );
  }
  try {
    final version = await merger.version();
    final ok = version.toLowerCase().contains('ffmpeg version');
    return SelfTestStage(
      title: 'ffmpeg',
      ok: ok,
      lines: [version],
      error: ok ? null : 'ffmpeg 版本输出不正确',
    );
  } catch (error) {
    return SelfTestStage(title: 'ffmpeg', ok: false, error: _trim('$error'));
  }
}

const _probe = r'''
(function () {
  var out = {};
  try {
    var u = new URL('https://www.bilibili.com/video/BV1test?p=2');
    out.urlHost = u.hostname;
    out.searchP = u.searchParams.get('p');
    out.hasParseInput = typeof ToolboxParse.parseInput === 'function';
    out.hasNaming = typeof ToolboxParse.nameMediaAssets === 'function';
    out.hasPlan = typeof ToolboxParse.toMediaPlan === 'function';
    out.hasHost = typeof __toolbox === 'object' && typeof __toolbox.start === 'function';
    var sample = {
      platform: 'bilibili',
      kind: 'video',
      title: '固定样本',
      author: '作者',
      publishedAt: 1700000000000,
      cover: 'https://i0.hdslb.com/sample.jpg',
      items: [
        {
          index: 0,
          kind: 'video',
          label: '1920×1080',
          fileNameBase: 'base',
          source: 'https://example.com/video.mp4'
        }
      ]
    };
    var named = ToolboxParse.nameMediaAssets(
      sample,
      ToolboxParse.DEFAULT_FILE_NAME_TEMPLATES
    );
    out.firstName = named && named.names ? named.names.get(0) : null;
    out.coverName = ToolboxParse.nameCoverFileName(sample);
    out.hash = sendMessage(
      'toolbox-hash',
      JSON.stringify({ algorithm: 'md5', value: 'abc' })
    );
  } catch (error) {
    out.error = String(error && error.message ? error.message : error);
  }
  return JSON.stringify(out);
})()
''';

Future<SelfTestStage> _engineProbe() async {
  final lines = <String>[];
  JavascriptRuntime? runtime;
  final started = DateTime.now();
  try {
    final shims = await rootBundle.loadString('assets/js/quickjs-shims.js');
    final bundle = await rootBundle.loadString('assets/js/parse-bundle.js');
    final host = await rootBundle.loadString('assets/js/quickjs-host.js');
    lines.add('parse bundle ${(bundle.length / 1024).toStringAsFixed(1)} KB');

    runtime = getJavascriptRuntime(xhr: false);
    registerParseHostChannels(runtime);
    for (final entry in {
      'shims': shims,
      'bundle': bundle,
      'host': host,
    }.entries) {
      final result = runtime.evaluate(entry.value);
      if (result.isError) {
        return SelfTestStage(
          title: '引擎与 bundle',
          ok: false,
          lines: lines,
          error: '${entry.key}：${_trim(result.stringResult)}',
        );
      }
    }
    final probeResult = runtime.evaluate(_probe);
    if (probeResult.isError) {
      return SelfTestStage(
        title: '引擎与 bundle',
        ok: false,
        lines: lines,
        error: _trim(probeResult.stringResult),
      );
    }

    final data = jsonDecode(
      probeResult.stringResult.isEmpty ? '{}' : probeResult.stringResult,
    );
    if (data is! Map<String, dynamic>) {
      return const SelfTestStage(
        title: '引擎与 bundle',
        ok: false,
        error: '自检结果不是对象',
      );
    }
    if (data['error'] != null) {
      return SelfTestStage(
        title: '引擎与 bundle',
        ok: false,
        lines: lines,
        error: '${data['error']}',
      );
    }

    final urlHost = data['urlHost'] as String?;
    final searchP = data['searchP'] as String?;
    final firstName = data['firstName'] as String?;
    final coverName = data['coverName'] as String?;
    final hash = data['hash'] as String?;
    final checks = {
      'JS 引擎': true,
      'URL shim': urlHost == 'www.bilibili.com' && searchP == '2',
      'parseInput': data['hasParseInput'] == true,
      'nameMediaAssets': data['hasNaming'] == true,
      'toMediaPlan': data['hasPlan'] == true,
      '宿主适配器': data['hasHost'] == true,
      'md5 通道': hash == '900150983cd24fb0d6963f7d28e17f72',
      '命名结果': firstName?.isNotEmpty ?? false,
      '封面命名': coverName?.endsWith('_封面.jpg') ?? false,
    };
    lines
      ..add('URL shim：${urlHost ?? '缺失'} / p=$searchP')
      ..add('命名：${firstName ?? '空'}')
      ..add('封面：${coverName ?? '空'}')
      ..add('md5：${hash ?? '缺失'}')
      ..add('耗时 ${DateTime.now().difference(started).inMilliseconds} ms');

    final failed = checks.entries
        .where((entry) => !entry.value)
        .map((entry) => entry.key)
        .toList();
    return SelfTestStage(
      title: '引擎与 bundle',
      ok: failed.isEmpty,
      lines: lines,
      error: failed.isEmpty ? null : '校验未通过：${failed.join('、')}',
    );
  } catch (error) {
    return SelfTestStage(
      title: '引擎与 bundle',
      ok: false,
      lines: lines,
      error: _trim('$error'),
    );
  } finally {
    runtime?.dispose();
  }
}

Future<SelfTestStage> _bridgeProbe() async {
  final transport = _FixtureTransport();
  final engine = QuickJsParseEngine(
    transport: transport,
    state: MemoryParseStateStore(),
  );
  final started = DateTime.now();
  try {
    final plan = await engine.resolve(
      'https://www.bilibili.com/video/BV1test',
      options: const ParseOptions(plan: true),
    );
    final asset = plan.assets.isEmpty ? null : plan.assets.first;
    final referer = asset?.headers['referer'] ?? '';
    final ok =
        plan.platform == 'bilibili' &&
        plan.kind == MediaPlanKind.video &&
        plan.format == 'progressive' &&
        plan.assets.isNotEmpty &&
        (asset?.downloadUrl?.startsWith('https://') ?? false) &&
        (asset?.fileName.endsWith('.mp4') ?? false) &&
        referer.contains('bilibili.com');

    return SelfTestStage(
      title: '解析链路（固定样本）',
      ok: ok,
      lines: [
        '计划：${plan.platform} / ${plan.kind.name} / ${plan.assets.length} 个资源',
        '格式：${plan.format}，需要合流：${plan.requiresMerge}',
        '网络请求：${transport.requests} 次',
        '文件名：${asset?.fileName ?? '空'}',
        'Referer：${referer.isEmpty ? '无' : referer}',
        '耗时 ${DateTime.now().difference(started).inMilliseconds} ms',
      ],
      error: ok ? null : '解析链路校验未通过',
    );
  } catch (error) {
    return SelfTestStage(
      title: '解析链路（固定样本）',
      ok: false,
      error: _trim('$error'),
    );
  } finally {
    await engine.close();
  }
}

/// 与 `scripts/quickjs_harness.js` 相同的固定样本；不访问真实平台。
class _FixtureTransport implements ParseTransport {
  int requests = 0;

  @override
  Future<ParseHttpResponse> send(ParseHttpRequest request) async {
    requests += 1;
    final uri = Uri.parse(request.url);
    if (uri.path.contains('/x/frontend/finger/spi')) {
      return _json(request.url, {
        'code': 0,
        'data': {'b_3': 'test-buvid3', 'b_4': 'test-buvid4'},
      });
    }
    if (uri.path.contains('/x/web-interface/view')) {
      return _json(request.url, {
        'code': 0,
        'data': {
          'bvid': 'BV1test',
          'aid': 1,
          'title': '固定样本',
          'pic': '',
          'duration': 60,
          'pubdate': 1700000000,
          'owner': {'name': '作者'},
          'pages': [
            {
              'cid': 123,
              'duration': 60,
              'dimension': {'width': 1920, 'height': 1080},
            },
          ],
        },
      });
    }
    if (uri.path.contains('/x/player/playurl')) {
      return _json(request.url, {
        'code': 0,
        'data': {
          'quality': 64,
          'durl': [
            {
              'url': 'https://upos-sz-mirrorcos.bilivideo.com/sample.m4s',
              'backup_url': <String>[],
            },
          ],
        },
      });
    }
    throw StateError('未覆盖的请求：${uri.host}${uri.path}');
  }

  @override
  Future<void> close() async {}

  ParseHttpResponse _json(String url, Map<String, dynamic> payload) =>
      ParseHttpResponse(
        status: 200,
        url: url,
        headers: const {'content-type': 'application/json; charset=utf-8'},
        body: jsonEncode(payload),
      );
}

String _trim(String value) {
  final text = value.replaceAll('\n', ' ');
  return text.length > 240 ? '${text.substring(0, 240)}…' : text;
}
