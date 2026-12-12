import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../../capabilities/files/app_files.dart';
import '../../capabilities/parse/parse_engine.dart';
import '../../capabilities/probe/probe.dart';
import '../../core/media/cancel.dart';
import '../../core/media/failure.dart';
import '../../core/media/plan.dart';
import 'media_format.dart';

enum ParsePhase { idle, parsing, ready, failed }

class ParseHistoryEntry {
  const ParseHistoryEntry({
    required this.input,
    required this.title,
    required this.platform,
    required this.kind,
    required this.at,
    this.cover,
    this.coverHeaders = const {},
  });

  final String input;
  final String title;
  final String platform;
  final String kind;
  final DateTime at;
  final String? cover;
  final Map<String, String> coverHeaders;

  Map<String, dynamic> toJson() => {
    'input': input,
    'title': title,
    'platform': platform,
    'kind': kind,
    'at': at.toIso8601String(),
    'cover': cover,
    'coverHeaders': coverHeaders,
  };

  factory ParseHistoryEntry.fromJson(Map<String, dynamic> json) {
    final headers = json['coverHeaders'];
    return ParseHistoryEntry(
      input: '${json['input'] ?? ''}',
      title: '${json['title'] ?? ''}',
      platform: '${json['platform'] ?? ''}',
      kind: '${json['kind'] ?? ''}',
      at: DateTime.tryParse('${json['at'] ?? ''}') ?? DateTime.now(),
      cover: json['cover'] as String?,
      coverHeaders: headers is Map
          ? {
              for (final entry in headers.entries)
                if (entry.key is String && entry.value is String)
                  entry.key as String: entry.value as String,
            }
          : const {},
    );
  }
}

abstract interface class ParseHistorySink {
  Future<List<ParseHistoryEntry>> load();
  Future<void> save(List<ParseHistoryEntry> entries);
}

/// `<support>/parse-history.json`。分享链接只留在本机，用于重新解析。
class JsonParseHistorySink implements ParseHistorySink {
  JsonParseHistorySink(this.files);

  final AppFiles files;
  String? _path;

  Future<String> _filePath() async =>
      _path ??= '${await files.supportDir()}/parse-history.json';

  @override
  Future<List<ParseHistoryEntry>> load() async {
    try {
      final text = await files.readText(await _filePath());
      if (text == null || text.isEmpty) return const [];
      final decoded = jsonDecode(text);
      final raw = decoded is Map ? decoded['entries'] : decoded;
      if (raw is! List) return const [];
      return raw
          .whereType<Map>()
          .map(
            (item) => ParseHistoryEntry.fromJson(item.cast<String, dynamic>()),
          )
          .toList(growable: false);
    } catch (_) {
      return const [];
    }
  }

  @override
  Future<void> save(List<ParseHistoryEntry> entries) async {
    try {
      await files.writeText(
        await _filePath(),
        jsonEncode({
          'version': 1,
          'entries': entries.map((entry) => entry.toJson()).toList(),
        }),
      );
    } catch (_) {
      // 历史写失败不影响解析
    }
  }
}

class ParseHistoryStore extends ChangeNotifier {
  ParseHistoryStore(this.sink);

  static const limit = 50;

  final ParseHistorySink sink;
  final List<ParseHistoryEntry> entries = [];
  bool _disposed = false;

  Future<void> init() async {
    final loaded = await sink.load();
    if (_disposed) return;
    if (entries.isEmpty) {
      entries.addAll(loaded.take(limit));
      notifyListeners();
    }
  }

  void upsert(ParseHistoryEntry entry) {
    entries.removeWhere((item) => item.input == entry.input);
    entries.insert(0, entry);
    if (entries.length > limit) entries.removeRange(limit, entries.length);
    notifyListeners();
    unawaited(sink.save(List<ParseHistoryEntry>.unmodifiable(entries)));
  }

  void remove(String input) {
    entries.removeWhere((item) => item.input == input);
    notifyListeners();
    unawaited(sink.save(List<ParseHistoryEntry>.unmodifiable(entries)));
  }

  void clear() {
    entries.clear();
    notifyListeners();
    unawaited(sink.save(const []));
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}

/// 解析会话：只负责「输入 → 计划」，不创建下载任务。
class ParseSession extends ChangeNotifier {
  ParseSession({required this.engine, required this.history, CoverProbe? probe})
    : probe = probe ?? createCoverProbe();

  final ParseEngine engine;
  final ParseHistoryStore history;
  final CoverProbe probe;

  ParsePhase phase = ParsePhase.idle;
  MediaPlan? plan;
  MediaFailure? failure;
  CoverInfo? coverInfo;
  String input = '';

  CancelToken? _cancel;
  bool _disposed = false;

  Future<void> parse(
    String value, {
    ParseOptions options = const ParseOptions(),
  }) async {
    final text = value.trim();
    if (text.isEmpty) return;
    _cancel?.cancel();
    final token = CancelToken();
    _cancel = token;
    input = text;
    plan = null;
    failure = null;
    coverInfo = null;
    phase = ParsePhase.parsing;
    notifyListeners();
    try {
      final result = await engine.resolve(
        text,
        options: options,
        cancel: token,
      );
      if (!_isCurrent(token)) return;
      plan = result;
      phase = ParsePhase.ready;
      unawaited(_probeCover(result));
      history.upsert(
        ParseHistoryEntry(
          input: text,
          title: result.title,
          platform: result.platform,
          kind: result.kind.name,
          at: DateTime.now(),
          cover: result.cover,
          coverHeaders: imageHeadersFor(result),
        ),
      );
    } on MediaFailure catch (error) {
      if (!_isCurrent(token)) return;
      failure = error;
      phase = ParsePhase.failed;
    } on CanceledException {
      if (!_isCurrent(token)) return;
      phase = ParsePhase.idle;
    } catch (error) {
      if (!_isCurrent(token)) return;
      failure = MediaFailure(
        code: 'INTERNAL',
        message: '$error',
        action: FailureAction.retry,
        retryable: true,
      );
      phase = ParsePhase.failed;
    } finally {
      if (identical(_cancel, token)) _cancel = null;
      if (!_disposed) notifyListeners();
    }
  }

  void cancel() => _cancel?.cancel();

  /// 封面尺寸 / 大小不在 MediaPlan 里：解析完成后异步探测一次，
  /// 结果只用于下载项的一行说明，失败或平台不支持时保持「封面」。
  Future<void> _probeCover(MediaPlan target) async {
    final url = target.cover;
    if (url == null || !url.startsWith('http')) return;
    final info = await probe.probe(url, headers: imageHeadersFor(target));
    if (info == null || info.isEmpty || _disposed) return;
    if (!identical(plan, target) || phase != ParsePhase.ready) return;
    coverInfo = info;
    notifyListeners();
  }

  bool _isCurrent(CancelToken token) => !_disposed && identical(_cancel, token);

  @override
  void dispose() {
    _disposed = true;
    _cancel?.cancel();
    unawaited(engine.close());
    super.dispose();
  }
}
