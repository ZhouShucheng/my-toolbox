import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_js/flutter_js.dart';

import 'quickjs_self_test_types.dart';

/// 同步探针：只验证引擎、shim、bundle 与 bundle 暴露的同步函数。
///
/// 异步请求桥（JS Promise ↔ Dart HTTP）不在这一步，等解析桥实现后单独验。
const _probe = r'''
(function () {
  var out = {};
  try {
    var u = new URL('https://www.bilibili.com/video/BV1test?p=2');
    out.urlHost = u.hostname;
    out.searchP = u.searchParams.get('p');
    out.hasParseInput = typeof ToolboxParse.parseInput === 'function';
    out.hasNaming = typeof ToolboxParse.nameMediaAssets === 'function';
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
  } catch (error) {
    out.error = String(error && error.message ? error.message : error);
  }
  return JSON.stringify(out);
})()
''';

Future<ParseSelfTestResult> runParseEngineSelfTest() async {
  final lines = <String>[];
  JavascriptRuntime? runtime;
  final started = DateTime.now();
  try {
    final shims = await rootBundle.loadString('assets/js/quickjs-shims.js');
    final bundle = await rootBundle.loadString('assets/js/parse-bundle.js');
    lines.add('parse bundle ${(bundle.length / 1024).toStringAsFixed(1)} KB');

    runtime = getJavascriptRuntime(xhr: false);
    lines.add('JS 引擎已启动');

    final result = runtime.evaluate('$shims\n$bundle\n$_probe');
    if (result.isError) {
      return ParseSelfTestResult(
        ok: false,
        lines: lines,
        error: result.stringResult,
      );
    }

    final data = jsonDecode(result.stringResult) as Map<String, dynamic>;
    if (data['error'] != null) {
      return ParseSelfTestResult(
        ok: false,
        lines: lines,
        error: '${data['error']}',
      );
    }

    final urlHost = data['urlHost'] as String?;
    final searchP = data['searchP'] as String?;
    final hasParseInput = data['hasParseInput'] == true;
    final hasNaming = data['hasNaming'] == true;
    final firstName = data['firstName'] as String?;
    final coverName = data['coverName'] as String?;

    lines
      ..add('URL shim：${urlHost ?? '缺失'} / p=$searchP')
      ..add('parseInput：${hasParseInput ? '可用' : '缺失'}')
      ..add('nameMediaAssets：${hasNaming ? '可用' : '缺失'}')
      ..add('命名结果：${firstName ?? '空'}')
      ..add('封面命名：${coverName ?? '空'}');

    final ok =
        urlHost == 'www.bilibili.com' &&
        searchP == '2' &&
        hasParseInput &&
        hasNaming &&
        (firstName?.isNotEmpty ?? false) &&
        (coverName?.endsWith('_封面.jpg') ?? false);

    lines.add('耗时 ${DateTime.now().difference(started).inMilliseconds} ms');
    return ParseSelfTestResult(
      ok: ok,
      lines: lines,
      error: ok ? null : '校验未通过',
    );
  } catch (error) {
    return ParseSelfTestResult(ok: false, lines: lines, error: '$error');
  } finally {
    runtime?.dispose();
  }
}
