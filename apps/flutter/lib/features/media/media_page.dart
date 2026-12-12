import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../capabilities/files/app_files.dart';
import '../../core/theme/pixel.dart';
import '../../core/widgets/pixel_controls.dart';
import '../../core/widgets/pixel_panel.dart';
import 'task.dart';
import 'task_runner.dart';

/// 解析页：粘贴链接 → 解析 → 按顺序下载可直连的资源。
///
/// 文件写进系统「下载」；合流 / 抽轨在后续多媒体功能里接入。
class MediaPage extends StatefulWidget {
  const MediaPage({super.key});

  @override
  State<MediaPage> createState() => _MediaPageState();
}

class _MediaPageState extends State<MediaPage> {
  final _input = TextEditingController();
  late final MediaTaskStore _store;

  @override
  void initState() {
    super.initState();
    _store = MediaTaskStore(
      runner: DefaultMediaTaskRunner(),
      history: JsonMediaHistorySink(createAppFiles()),
    )..addListener(_onStore);
    unawaited(_store.init());
  }

  @override
  void dispose() {
    _store
      ..removeListener(_onStore)
      ..dispose();
    _input.dispose();
    super.dispose();
  }

  void _onStore() {
    if (mounted) setState(() {});
  }

  Future<void> _paste() async {
    try {
      final data = await Clipboard.getData(Clipboard.kTextPlain);
      final text = data?.text?.trim();
      if (text == null || text.isEmpty || !mounted) return;
      _input.text = text;
      setState(() {});
    } catch (_) {
      // 剪贴板不可用时让用户手动粘贴
    }
  }

  void _submit() {
    final text = _input.text.trim();
    if (text.isEmpty) return;
    _store.submit(text);
    _input.clear();
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final finished = _store.tasks.any((task) => task.finished);
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 24, 20, 120),
      children: [
        const Text('解析', style: Pixel.title),
        const SizedBox(height: 6),
        Text(
          '粘贴抖音 / 快手 / B 站分享链接，解析后按顺序下载。',
          style: Pixel.small.copyWith(height: 1.6),
        ),
        const SizedBox(height: 18),
        PixelPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('分享链接', style: Pixel.fieldLabel),
              const SizedBox(height: 6),
              PixelWell(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                child: TextField(
                  controller: _input,
                  minLines: 1,
                  maxLines: 3,
                  style: Pixel.body,
                  cursorColor: Pixel.yellow,
                  keyboardType: TextInputType.url,
                  textInputAction: TextInputAction.done,
                  onSubmitted: (_) => _submit(),
                  decoration: InputDecoration(
                    isDense: true,
                    border: InputBorder.none,
                    hintText: 'https://v.douyin.com/…',
                    hintStyle: Pixel.small,
                  ),
                ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: PixelButton(
                      label: '解析并下载',
                      primary: true,
                      expanded: true,
                      onTap: _submit,
                    ),
                  ),
                  const SizedBox(width: 8),
                  PixelButton(label: '粘贴', onTap: _paste),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                '下载的是平台提供的干净源；完成后保存到系统「下载」目录。',
                style: Pixel.small.copyWith(height: 1.6),
              ),
            ],
          ),
        ),
        if (_store.tasks.isNotEmpty) const SizedBox(height: 16),
        for (final task in _store.tasks) ...[
          _TaskCard(
            task: task,
            onCancel: task.active ? () => _store.cancel(task.id) : null,
          ),
          const SizedBox(height: 12),
        ],
        if (finished)
          Align(
            alignment: Alignment.centerRight,
            child: PixelButton(label: '清空已完成', onTap: _store.removeFinished),
          ),
        const SizedBox(height: 16),
        PixelPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Icon(Icons.history, size: 16, color: Pixel.label),
                  const SizedBox(width: 6),
                  Text('历史', style: Pixel.section),
                ],
              ),
              const SizedBox(height: 10),
              if (_store.entries.isEmpty)
                Text('还没有下载记录。', style: Pixel.small)
              else
                for (var index = 0; index < _store.entries.length; index += 1)
                  _HistoryRow(
                    entry: _store.entries[index],
                    last: index == _store.entries.length - 1,
                  ),
            ],
          ),
        ),
      ],
    );
  }
}

class _TaskCard extends StatelessWidget {
  const _TaskCard({required this.task, this.onCancel});

  final MediaTask task;
  final VoidCallback? onCancel;

  @override
  Widget build(BuildContext context) {
    final plan = task.plan;
    final failed = task.phase == TaskPhase.failed;
    final color = switch (task.phase) {
      TaskPhase.done => Pixel.green,
      TaskPhase.failed => Pixel.danger,
      TaskPhase.canceled => Pixel.muted,
      _ => Pixel.label,
    };
    final skipped = plan == null
        ? 0
        : plan.assets.where((asset) => asset.downloadUrl == null).length;

    return PixelPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  task.displayTitle,
                  style: Pixel.section,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              if (onCancel != null) ...[
                const SizedBox(width: 8),
                PixelButton(label: '取消', onTap: onCancel),
              ],
            ],
          ),
          if (plan != null) ...[
            const SizedBox(height: 4),
            Text(
              '${_platformLabel(plan.platform)} · ${_kindLabel(plan.kind.name)} · ${plan.assets.length} 个资源',
              style: Pixel.small,
            ),
          ],
          const SizedBox(height: 10),
          _ProgressBar(value: task.progress),
          const SizedBox(height: 8),
          Text(_phaseLine(task), style: Pixel.small.copyWith(color: color)),
          if (failed && task.errorHint != null) ...[
            const SizedBox(height: 4),
            Text(
              task.errorHint!,
              style: Pixel.small.copyWith(color: Pixel.danger),
            ),
          ],
          if (plan?.requiresMerge == true) ...[
            const SizedBox(height: 4),
            Text('音视频合流需要 ffmpeg，当前会先下载两条流。', style: Pixel.small),
          ],
          if (skipped > 0) ...[
            const SizedBox(height: 4),
            Text('$skipped 个资源需要 ffmpeg 处理，已跳过。', style: Pixel.small),
          ],
          for (final warning in task.warnings) ...[
            const SizedBox(height: 4),
            Text(warning, style: Pixel.small.copyWith(color: Pixel.danger)),
          ],
          if (task.files.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              '已保存 ${task.files.length} 个文件 · ${_formatBytes(task.bytes)}',
              style: Pixel.small.copyWith(color: Pixel.green),
            ),
            for (final file in task.files)
              Text(file, style: Pixel.small.copyWith(color: Pixel.muted)),
          ],
        ],
      ),
    );
  }

  String _phaseLine(MediaTask task) => switch (task.phase) {
    TaskPhase.queued => '排队中',
    TaskPhase.parsing => '解析中…',
    TaskPhase.downloading => '下载中 ${(task.progress * 100).floor()}%',
    TaskPhase.done => '已完成',
    TaskPhase.failed => '失败：${task.errorMessage ?? '未知错误'}',
    TaskPhase.canceled => '已取消',
  };
}

class _ProgressBar extends StatelessWidget {
  const _ProgressBar({required this.value});

  final double value;

  @override
  Widget build(BuildContext context) {
    final fraction = value.clamp(0.0, 1.0);
    return LayoutBuilder(
      builder: (context, constraints) => Container(
        height: 8,
        decoration: BoxDecoration(
          color: Pixel.sunk,
          border: Border.all(color: Pixel.frame, width: 1),
        ),
        child: Stack(
          children: [
            if (fraction > 0)
              Container(
                width: constraints.maxWidth * fraction,
                height: 8,
                color: Pixel.yellow,
              ),
          ],
        ),
      ),
    );
  }
}

class _HistoryRow extends StatelessWidget {
  const _HistoryRow({required this.entry, required this.last});

  final MediaHistoryEntry entry;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final ok = entry.state == TaskPhase.done;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: BoxDecoration(
        border: last
            ? null
            : const Border(bottom: BorderSide(color: Pixel.shade)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            ok ? Icons.check_circle_outline : Icons.error_outline,
            size: 14,
            color: ok ? Pixel.green : Pixel.danger,
          ),
          const SizedBox(width: 6),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  entry.title.isEmpty ? '未命名' : entry.title,
                  style: Pixel.body,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                Text(
                  [
                    _platformLabel(entry.platform),
                    '${entry.files} 个文件',
                    _formatBytes(entry.bytes),
                    _formatTime(entry.createdAt),
                  ].join(' · '),
                  style: Pixel.small.copyWith(color: Pixel.muted),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

String _platformLabel(String platform) => switch (platform) {
  'douyin' => '抖音',
  'kuaishou' => '快手',
  'bilibili' => 'B 站',
  _ => platform.isEmpty ? '未知平台' : platform,
};

String _kindLabel(String kind) => switch (kind) {
  'video' => '视频',
  'images' => '图文',
  'live' => '实况',
  _ => kind,
};

String _formatBytes(int bytes) {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
  if (bytes < 1024 * 1024 * 1024) {
    return '${(bytes / 1024 / 1024).toStringAsFixed(1)} MB';
  }
  return '${(bytes / 1024 / 1024 / 1024).toStringAsFixed(2)} GB';
}

String _formatTime(DateTime time) {
  final local = time.toLocal();
  String pad(int value) => value.toString().padLeft(2, '0');
  return '${pad(local.month)}-${pad(local.day)} ${pad(local.hour)}:${pad(local.minute)}';
}
