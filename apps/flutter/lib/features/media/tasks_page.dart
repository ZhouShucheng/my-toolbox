import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_theme.dart';
import '../../core/widgets/pixel_controls.dart';
import '../../core/widgets/pixel_panel.dart';
import '../../core/widgets/pixel_pattern.dart';
import 'media_format.dart';
import 'task.dart';

/// 下载任务页：正在下载 / 已暂停 / 已完成。
class TasksPage extends StatelessWidget {
  const TasksPage({super.key, required this.store});

  final MediaTaskStore store;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Scaffold(
      backgroundColor: t.colors.page,
      body: Stack(
        children: [
          const Positioned.fill(child: CheckerBackground()),
          SafeArea(
            child: ListenableBuilder(
              listenable: store,
              builder: (context, _) {
                final live = store.tasks
                    .where((task) => task.active || task.paused)
                    .toList(growable: false);
                return ListView(
                  padding: t.metrics.pagePadding,
                  children: [
                    _Header(
                      title: '下载任务',
                      onOpenDownloads: store.openDownloads,
                    ),
                    SizedBox(height: t.metrics.sm),
                    Text('下载任务在本机执行；暂停会保留已下载的分块，恢复时继续。', style: t.type.caption),
                    SizedBox(height: t.metrics.lg + 2),
                    if (live.isEmpty && store.entries.isEmpty)
                      Text('还没有下载任务。', style: t.type.caption)
                    else ...[
                      if (live.isNotEmpty) ...[
                        Text('进行中', style: t.type.heading),
                        SizedBox(height: t.metrics.md),
                        for (final task in live) ...[
                          _TaskCard(
                            task: task,
                            onPause: task.phase == TaskPhase.paused
                                ? null
                                : () => store.pause(task.id),
                            onResume: task.phase == TaskPhase.paused
                                ? () => store.resume(task.id)
                                : null,
                            onCancel: () => store.cancel(task.id),
                          ),
                          SizedBox(height: t.metrics.md + 2),
                        ],
                      ],
                      if (store.entries.isNotEmpty) ...[
                        SizedBox(height: t.metrics.sm),
                        Row(
                          children: [
                            Text('已结束', style: t.type.heading),
                            const Spacer(),
                            PixelButton(
                              label: '清空历史',
                              onTap: store.clearHistory,
                            ),
                          ],
                        ),
                        SizedBox(height: t.metrics.md),
                        PixelPanel(
                          child: Column(
                            children: [
                              for (
                                var index = 0;
                                index < store.entries.length;
                                index += 1
                              )
                                _HistoryRow(
                                  entry: store.entries[index],
                                  last: index == store.entries.length - 1,
                                ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.title, required this.onOpenDownloads});

  final String title;
  final Future<void> Function() onOpenDownloads;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Row(
      children: [
        GestureDetector(
          onTap: () => Navigator.of(context).pop(),
          behavior: HitTestBehavior.opaque,
          child: Container(
            width: t.metrics.buttonHeight,
            height: t.metrics.buttonHeight,
            decoration: BoxDecoration(
              color: t.colors.sunk,
              border: Border.all(
                color: t.colors.frame,
                width: t.metrics.border,
              ),
            ),
            child: Icon(
              Icons.arrow_back,
              size: t.metrics.icon,
              color: t.colors.accent,
            ),
          ),
        ),
        SizedBox(width: t.metrics.md),
        Expanded(child: Text(title, style: t.type.heading)),
        PixelButton(label: '打开下载', onTap: () => onOpenDownloads()),
      ],
    );
  }
}

class _TaskCard extends StatelessWidget {
  const _TaskCard({
    required this.task,
    required this.onCancel,
    this.onPause,
    this.onResume,
  });

  final MediaTask task;
  final VoidCallback onCancel;
  final VoidCallback? onPause;
  final VoidCallback? onResume;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final color = switch (task.phase) {
      TaskPhase.done => t.colors.success,
      TaskPhase.failed => t.colors.danger,
      TaskPhase.paused => t.colors.accent,
      _ => t.colors.label,
    };
    return PixelPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            task.displayTitle,
            style: t.type.heading,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
          SizedBox(height: t.metrics.xs),
          Text(
            '${platformLabel(task.plan.platform)} · ${kindLabel(task.plan.kind.name)} · ${task.selectedIndices.length} 项'
            '${task.selectedCover ? ' · 封面' : ''}',
            style: t.type.caption,
          ),
          SizedBox(height: t.metrics.md),
          _Progress(value: task.progress),
          SizedBox(height: t.metrics.sm),
          Text(_phaseLine(task), style: t.type.caption.copyWith(color: color)),
          if (task.errorHint != null) ...[
            SizedBox(height: t.metrics.xs),
            Text(
              task.errorHint!,
              style: t.type.caption.copyWith(color: t.colors.danger),
            ),
          ],
          for (final warning in task.warnings) ...[
            SizedBox(height: t.metrics.xs),
            Text(
              warning,
              style: t.type.caption.copyWith(color: t.colors.label),
            ),
          ],
          if (task.files.isNotEmpty) ...[
            SizedBox(height: t.metrics.sm),
            Text(
              '已保存 ${task.files.length} 个文件 · ${formatBytes(task.bytes)}',
              style: t.type.caption.copyWith(color: t.colors.success),
            ),
            for (final file in task.files) Text(file, style: t.type.caption),
          ],
          SizedBox(height: t.metrics.md),
          Row(
            children: [
              if (onPause != null) ...[
                PixelButton(label: '暂停', onTap: onPause),
                SizedBox(width: t.metrics.sm),
              ],
              if (onResume != null) ...[
                PixelButton(label: '继续', primary: true, onTap: onResume),
                SizedBox(width: t.metrics.sm),
              ],
              PixelButton(label: '取消', onTap: onCancel),
            ],
          ),
        ],
      ),
    );
  }

  String _phaseLine(MediaTask task) => switch (task.phase) {
    TaskPhase.queued => '排队中',
    TaskPhase.downloading => '下载中 ${(task.progress * 100).floor()}%',
    TaskPhase.paused => '已暂停 ${(task.progress * 100).floor()}%',
    TaskPhase.done => '已完成',
    TaskPhase.failed => '失败：${task.errorMessage ?? '未知错误'}',
    TaskPhase.canceled => '已取消',
  };
}

class _Progress extends StatelessWidget {
  const _Progress({required this.value});

  final double value;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final fraction = value.clamp(0.0, 1.0);
    return LayoutBuilder(
      builder: (context, constraints) => Container(
        height: t.metrics.progressHeight,
        decoration: BoxDecoration(
          color: t.colors.sunk,
          border: Border.all(
            color: t.colors.frame,
            width: t.metrics.border / 2,
          ),
        ),
        child: Stack(
          children: [
            if (fraction > 0)
              Container(
                width: constraints.maxWidth * fraction,
                height: t.metrics.progressHeight,
                color: t.colors.accent,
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
    final t = context.tokens;
    final ok = entry.state == TaskPhase.done;
    return Container(
      padding: EdgeInsets.symmetric(vertical: t.metrics.md - 2),
      decoration: BoxDecoration(
        border: last ? null : Border(bottom: BorderSide(color: t.colors.shade)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            ok ? Icons.check_circle_outline : Icons.error_outline,
            size: t.metrics.iconSmall,
            color: ok ? t.colors.success : t.colors.danger,
          ),
          SizedBox(width: t.metrics.sm),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  entry.title.isEmpty ? '未命名' : entry.title,
                  style: t.type.body,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                Text(
                  [
                    platformLabel(entry.platform),
                    '${entry.files} 个文件',
                    formatBytes(entry.bytes),
                    formatTime(entry.createdAt),
                  ].join(' · '),
                  style: t.type.caption,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
