import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_theme.dart';
import '../../core/widgets/pixel_controls.dart';
import '../../core/widgets/pixel_panel.dart';
import '../../core/widgets/pixel_pattern.dart';
import 'media_format.dart';
import 'parse_session.dart';

/// 解析历史页：只展示解析过的作品，点击可带回解析页重新解析。
class ParseHistoryPage extends StatefulWidget {
  const ParseHistoryPage({super.key, required this.store});

  final ParseHistoryStore store;

  @override
  State<ParseHistoryPage> createState() => _ParseHistoryPageState();
}

class _ParseHistoryPageState extends State<ParseHistoryPage> {
  bool _confirmClear = false;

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
              listenable: widget.store,
              builder: (context, _) {
                final entries = widget.store.entries;
                return ListView(
                  padding: t.metrics.pagePadding,
                  children: [
                    Row(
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
                        Text('解析历史', style: t.type.heading),
                        const Spacer(),
                        if (entries.isNotEmpty)
                          PixelButton(
                            label: _confirmClear ? '确认清空' : '清空',
                            onTap: () {
                              if (!_confirmClear) {
                                setState(() => _confirmClear = true);
                                return;
                              }
                              widget.store.clear();
                              setState(() => _confirmClear = false);
                            },
                          ),
                      ],
                    ),
                    SizedBox(height: t.metrics.sm),
                    Text(
                      '最近 ${ParseHistoryStore.limit} 条解析记录；点击任意一条回到解析页。',
                      style: t.type.caption,
                    ),
                    SizedBox(height: t.metrics.lg + 2),
                    if (entries.isEmpty)
                      Text('还没有解析记录。', style: t.type.caption)
                    else
                      PixelPanel(
                        child: Column(
                          children: [
                            for (
                              var index = 0;
                              index < entries.length;
                              index += 1
                            )
                              _HistoryEntryRow(
                                entry: entries[index],
                                last: index == entries.length - 1,
                                onTap: () =>
                                    Navigator.of(context)
                                        .pop(entries[index].input),
                              ),
                          ],
                        ),
                      ),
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

class _HistoryEntryRow extends StatelessWidget {
  const _HistoryEntryRow({
    required this.entry,
    required this.last,
    required this.onTap,
  });

  final ParseHistoryEntry entry;
  final bool last;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: Container(
        padding: EdgeInsets.symmetric(vertical: t.metrics.md - 2),
        decoration: BoxDecoration(
          border: last
              ? null
              : Border(bottom: BorderSide(color: t.colors.shade)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: t.metrics.historyThumb,
              height: t.metrics.historyThumb,
              decoration: BoxDecoration(
                color: t.colors.sunk,
                border: Border.all(
                  color: t.colors.frame,
                  width: t.metrics.border / 2,
                ),
              ),
              child: entry.cover == null
                  ? Icon(Icons.image_outlined, color: t.colors.muted)
                  : Image.network(
                      entry.cover!,
                      headers: entry.coverHeaders,
                      fit: BoxFit.cover,
                      errorBuilder: (_, _, _) => Icon(
                        Icons.broken_image_outlined,
                        color: t.colors.muted,
                      ),
                    ),
            ),
            SizedBox(width: t.metrics.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    entry.title.isEmpty ? '未命名作品' : entry.title,
                    style: t.type.body,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  SizedBox(height: t.metrics.xs / 2),
                  Text(
                    '${platformLabel(entry.platform)} · ${kindLabel(entry.kind)} · ${formatTime(entry.at)}',
                    style: t.type.caption,
                  ),
                  SizedBox(height: t.metrics.xs / 2),
                  Text(
                    entry.input,
                    style: t.type.caption.copyWith(color: t.colors.muted),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
