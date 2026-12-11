import 'package:material_ui/material_ui.dart';

import '../../core/theme/pixel.dart';
import '../../core/widgets/pixel_controls.dart';
import '../../core/widgets/pixel_panel.dart';

/// Spike C：工具页的视觉样张。
class ToolsPage extends StatelessWidget {
  const ToolsPage({super.key});

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 24, 20, 120),
      children: [
        const Text('工具', style: Pixel.title),
        const SizedBox(height: 6),
        Text('离线可用的小工具，数据只在设备上处理。', style: Pixel.small.copyWith(height: 1.6)),
        const SizedBox(height: 22),
        PixelPanel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 36,
                    height: 36,
                    decoration: BoxDecoration(
                      border: Border.all(color: Pixel.frame, width: 2),
                    ),
                    child: const Icon(
                      Icons.data_object,
                      size: 18,
                      color: Pixel.yellow,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('JSON 格式化', style: Pixel.section),
                        const SizedBox(height: 4),
                        Text(
                          '格式化、压缩、校验 JSON，支持键名排序、草稿和错误行列定位。',
                          style: Pixel.small.copyWith(height: 1.6),
                        ),
                      ],
                    ),
                  ),
                  const Icon(Icons.chevron_right, size: 18, color: Pixel.muted),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: const [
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
        const SizedBox(height: 16),
        DashedBox(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    border: Border.all(color: Pixel.frame, width: 2),
                  ),
                  child: const Icon(Icons.add, size: 18, color: Pixel.muted),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '更多工具',
                        style: Pixel.section.copyWith(color: Pixel.label),
                      ),
                      const SizedBox(height: 4),
                      Text('后续还会把 Web 上的工具继续搬进来。', style: Pixel.small),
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
