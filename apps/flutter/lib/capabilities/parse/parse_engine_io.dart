import 'dart:async';
import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_js/flutter_js.dart';

import '../../core/media/cancel.dart';
import '../../core/media/failure.dart';
import '../../core/media/plan.dart';
import 'parse_channels_io.dart';
import 'parse_transport_io.dart';
import 'parse_types.dart';

/// 本地 QuickJS 解析引擎：加载同一份 `parse-bundle.js`，通过异步桥完成网络请求。
///
/// 每次 `resolve` 新建一个 runtime，避免过期请求 / 定时器污染下一次解析。
class QuickJsParseEngine implements ParseEngine {
  QuickJsParseEngine({
    this.host = const ParseHostConfig(),
    this.hostProvider,
    ParseStateStore? state,
    ParseTransport? transport,
  }) : _state = state ?? MemoryParseStateStore() {
    _transport = transport;
  }

  final ParseHostConfig host;
  final ParseHostConfig Function()? hostProvider;
  final ParseStateStore _state;
  ParseTransport? _transport;

  ParseHostConfig get _host => hostProvider?.call() ?? host;

  /// 单次解析最多发起的请求数，防止死循环。
  static const _maxRequests = 600;

  /// 没有待发请求、也没有结束时最多空转的次数（约 2.4 秒）。
  static const _maxIdle = 300;

  @override
  Future<MediaPlan> resolve(
    String input, {
    ParseOptions options = const ParseOptions(),
    CancelToken? cancel,
  }) async {
    final transport =
        _transport ??
        IoParseTransport(defaultTimeoutMs: _host.resolveTimeoutMs);
    final runtime = getJavascriptRuntime(xhr: false);
    try {
      registerParseHostChannels(runtime);
      final assets = await _loadAssets();
      _evalCode(runtime, assets.shims, 'shims');
      _evalCode(runtime, assets.bundle, 'bundle');
      _evalCode(runtime, assets.host, 'host');
      _evalCode(
        runtime,
        '__toolbox.config(${jsonEncode(_configJson())})',
        'config',
      );
      _evalCode(
        runtime,
        '__toolbox.start(${jsonEncode(input)}, ${jsonEncode(options.toJson())})',
        'start',
      );

      final plan = await _pump(
        runtime,
        transport,
        options: options,
        cancel: cancel,
      );
      _saveState(runtime);
      return plan;
    } finally {
      runtime.dispose();
      if (_transport == null) await transport.close();
    }
  }

  @override
  Future<void> close() async {
    final transport = _transport;
    if (transport == null) return;
    await transport.close();
  }

  Map<String, dynamic> _configJson() => {
    ..._host.toJson(),
    'state': _state.snapshot(),
  };

  Future<MediaPlan> _pump(
    JavascriptRuntime runtime,
    ParseTransport transport, {
    required ParseOptions options,
    CancelToken? cancel,
  }) async {
    final deadline = DateTime.now().add(options.timeout);
    var idle = 0;
    var requests = 0;

    while (true) {
      if (cancel?.isCanceled ?? false) throw _canceledFailure();
      if (DateTime.now().isAfter(deadline)) {
        throw _failure('TIMEOUT', hintFor('TIMEOUT'));
      }

      runtime.executePendingJob();
      final status = _decodeMap(_evalString(runtime, '__toolbox.status()'));
      if (status['done'] == true) {
        final error = status['error'];
        if (error is Map) {
          throw _failureFromJson(error.cast<String, dynamic>());
        }
        final decoded = jsonDecode(_evalString(runtime, '__toolbox.result()'));
        if (decoded is! Map<String, dynamic>) {
          throw _failure('INTERNAL', '解析结果不是对象');
        }
        return MediaPlan.fromJson(decoded);
      }

      final decoded = jsonDecode(_evalString(runtime, '__toolbox.take()'));
      final batch = decoded is List
          ? decoded.whereType<Map<String, dynamic>>().toList(growable: false)
          : const <Map<String, dynamic>>[];
      if (batch.isEmpty) {
        idle += 1;
        if (idle >= _maxIdle) {
          throw _failure('TIMEOUT', '解析引擎长时间没有进展，请重试');
        }
        await Future<void>.delayed(const Duration(milliseconds: 8));
        continue;
      }

      idle = 0;
      requests += batch.length;
      if (requests > _maxRequests) {
        throw _failure('INTERNAL', '解析请求过多，已中止');
      }
      final pending = batch
          .map((item) => _perform(runtime, transport, item, cancel))
          .toList(growable: false);

      if (cancel != null && !cancel.isCanceled && _transport == null) {
        // 取消时让在途请求立刻失败，不必等到单个请求超时。
        unawaited(
          cancel.whenCanceled.then((_) => transport.close(), onError: (_) {}),
        );
      }
      await Future.wait(pending);
      if (cancel?.isCanceled ?? false) throw _canceledFailure();
    }
  }

  Future<void> _perform(
    JavascriptRuntime runtime,
    ParseTransport transport,
    Map<String, dynamic> item,
    CancelToken? cancel,
  ) async {
    if (cancel?.isCanceled ?? false) return;
    final id = (item['id'] as num?)?.toInt() ?? 0;
    Map<String, dynamic> payload;
    try {
      final response = await transport.send(
        ParseHttpRequest(
          url: '${item['url']}',
          method: '${item['method'] ?? 'GET'}',
          headers: _stringMap(item['headers']),
          body: item['body'] as String?,
          redirect: item['redirect'] == 'manual'
              ? ParseRedirect.manual
              : ParseRedirect.follow,
          timeoutMs:
              (item['timeoutMs'] as num?)?.toInt() ?? _host.resolveTimeoutMs,
        ),
      );
      payload = response.toJson();
    } on TimeoutException catch (error) {
      payload = {
        'error': true,
        'code': 'TIMEOUT',
        'name': 'TimeoutError',
        'message': '$error',
      };
    } catch (error) {
      payload = {
        'error': true,
        'code': 'RESOLVE_FAILED',
        'name': 'Error',
        'message': '$error',
      };
    }
    if (cancel?.isCanceled ?? false) return;
    _evalString(runtime, '__toolbox.settle($id, ${jsonEncode(payload)})');
  }

  void _saveState(JavascriptRuntime runtime) {
    try {
      final decoded = jsonDecode(_evalString(runtime, '__toolbox.state()'));
      if (decoded is Map<String, dynamic>) _state.update(decoded);
    } catch (_) {
      // 状态快照失败不影响解析结果
    }
  }

  MediaFailure _failure(String code, String? message) => MediaFailure(
    code: code,
    message: message ?? hintFor(code),
    action: actionFor(code),
    retryable: retryableFor(code),
  );

  MediaFailure _canceledFailure() => MediaFailure(
    code: 'CANCELED',
    message: hintFor('CANCELED'),
    action: FailureAction.none,
    retryable: false,
  );

  MediaFailure _failureFromJson(Map<String, dynamic> json) =>
      MediaFailure.fromJson(json, status: (json['status'] as num?)?.toInt());

  static String _evalString(JavascriptRuntime runtime, String code) {
    final result = runtime.evaluate(code);
    if (result.isError) {
      throw MediaFailure(
        code: 'INTERNAL',
        message: '解析引擎执行失败：${_trim(result.stringResult)}',
        action: FailureAction.retry,
        retryable: true,
      );
    }
    return result.stringResult;
  }

  static void _evalCode(JavascriptRuntime runtime, String code, String stage) {
    final result = runtime.evaluate(code);
    if (result.isError) {
      throw MediaFailure(
        code: 'INTERNAL',
        message: '解析引擎加载失败（$stage）：${_trim(result.stringResult)}',
        action: FailureAction.retry,
        retryable: true,
      );
    }
  }

  static Map<String, dynamic> _decodeMap(String json) {
    final decoded = jsonDecode(json);
    return decoded is Map<String, dynamic> ? decoded : const {};
  }

  static Map<String, String> _stringMap(Object? value) {
    if (value is! Map) return const {};
    return {
      for (final entry in value.entries) '${entry.key}': '${entry.value}',
    };
  }

  static String _trim(String value) {
    final text = value.replaceAll('\n', ' ');
    return text.length > 240 ? '${text.substring(0, 240)}…' : text;
  }
}

class _Assets {
  const _Assets(this.shims, this.bundle, this.host);

  final String shims;
  final String bundle;
  final String host;
}

Future<_Assets>? _assetsFuture;

Future<_Assets> _loadAssets() {
  final cached = _assetsFuture;
  if (cached != null) return cached;
  final future = _readAssets();
  _assetsFuture = future;
  return future.catchError((Object error) {
    _assetsFuture = null;
    throw error;
  });
}

Future<_Assets> _readAssets() async {
  final shims = await rootBundle.loadString('assets/js/quickjs-shims.js');
  final bundle = await rootBundle.loadString('assets/js/parse-bundle.js');
  final host = await rootBundle.loadString('assets/js/quickjs-host.js');
  return _Assets(shims, bundle, host);
}

ParseEngine createParseEngine({ParseHostConfig Function()? hostProvider}) =>
    QuickJsParseEngine(hostProvider: hostProvider);
