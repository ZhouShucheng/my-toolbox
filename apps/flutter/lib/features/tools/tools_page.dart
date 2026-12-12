import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_theme.dart';
import '../../core/widgets/pixel_controls.dart';
import '../../core/widgets/pixel_panel.dart';
import 'json_page.dart';

/// 工具页：当前是视觉样张，工具入口在后续阶段接入。
class ToolsPage extends StatelessWidget {
  const ToolsPage({super.key});

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return ListView(
      padding: t.metrics.pagePadding,
      children: [
        Text('工具', style: t.type.display),
        SizedBox(height: t.metrics.sm),
        Text('离线可用的小工具，数据只在设备上处理。', style: t.type.caption),
        SizedBox(height: t.metrics.xl),
        GestureDetector(
          onTap: () => Navigator.of(context)
              .push(MaterialPageRoute<void>(builder: (_) => const JsonPage())),
          behavior: HitTestBehavior.opaque,
          child: PixelPanel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: t.metrics.buttonHeight,
                      height: t.metrics.buttonHeight,
                      decoration: BoxDecoration(
                        border: Border.all(
                          color: t.colors.frame,
                          width: t.metrics.border,
                        ),
                      ),
                      child: Icon(
                        Icons.data_object,
                        size: t.metrics.icon,
                        color: t.colors.accent,
                      ),
                    ),
                    SizedBox(width: t.metrics.md),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('JSON 格式化', style: t.type.heading),
                          SizedBox(height: t.metrics.xs),
                          Text(
                            '格式化、压缩、校验 JSON，支持键名排序、草稿和错误行列定位。',
                            style: t.type.caption,
                          ),
                        ],
                      ),
                    ),
                    Icon(
                      Icons.chevron_right,
                      size: t.metrics.icon,
                      color: t.colors.muted,
                    ),
                  ],
                ),
                SizedBox(height: t.metrics.md),
                const Row(
                  children: [
                    PixelChip(label: '格式化'),
                    SizedBox(width: 6),
                    PixelChip(label: '压缩'),
                    SizedBox(width: 6),
                    PixelChip(label: '校验'),
                  ],
                ),
              ],
            ),
          ),
        ),
        SizedBox(height: t.metrics.lg),
        DashedBox(
          child: Padding(
            padding: EdgeInsets.all(t.metrics.md + 2),
            child: Row(
              children: [
                Container(
                  width: t.metrics.buttonHeight,
                  height: t.metrics.buttonHeight,
                  decoration: BoxDecoration(
                    border: Border.all(
                      color: t.colors.frame,
                      width: t.metrics.border,
                    ),
                  ),
                  child: Icon(
                    Icons.add,
                    size: t.metrics.icon,
                    color: t.colors.muted,
                  ),
                ),
                SizedBox(width: t.metrics.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '更多工具',
                        style: t.type.heading.copyWith(color: t.colors.label),
                      ),
                      SizedBox(height: t.metrics.xs),
                      Text('书签、主题包等工具会继续搬进来。', style: t.type.caption),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
