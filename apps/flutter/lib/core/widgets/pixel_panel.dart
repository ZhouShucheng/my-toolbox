import 'package:material_ui/material_ui.dart';

import '../theme/pixel.dart';
import 'pixel_pattern.dart';

/// 像素面板：2px 描边 + 抖动底 + 角落括角 + 硬投影。
class PixelPanel extends StatelessWidget {
  const PixelPanel({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(14),
    this.bracket = Pixel.frame,
    this.shadow = true,
  });

  final Widget child;
  final EdgeInsets padding;
  final Color bracket;
  final bool shadow;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: Pixel.panel,
        border: Border.all(color: Pixel.frame, width: 2),
        boxShadow: shadow
            ? const [BoxShadow(color: Pixel.shade, offset: Offset(4, 4))]
            : null,
      ),
      child: CustomPaint(
        painter: const CheckerPainter(base: Pixel.panel, dot: Pixel.panelDot),
        foregroundPainter: BracketsPainter(color: bracket),
        child: Padding(padding: padding, child: child),
      ),
    );
  }
}

/// 凹陷区域（输入框、分段控件）：更深一档的抖动，没有投影。
class PixelWell extends StatelessWidget {
  const PixelWell({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
  });

  final Widget child;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        border: Border.all(color: Pixel.frame, width: 2),
        boxShadow: const [
          BoxShadow(color: Color(0x66000000), offset: Offset(2, 2)),
        ],
      ),
      child: CustomPaint(
        painter: const CheckerPainter(base: Pixel.field, dot: Pixel.fieldDot),
        child: Padding(padding: padding, child: child),
      ),
    );
  }
}

/// 虚线框：用于「更多工具」占位卡。
class DashedBox extends StatelessWidget {
  const DashedBox({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return CustomPaint(
      painter: const _DashedPainter(color: Pixel.frame),
      child: CustomPaint(
        painter: const CheckerPainter(base: Pixel.sunk, dot: Pixel.sunkDot),
        child: child,
      ),
    );
  }
}

class _DashedPainter extends CustomPainter {
  const _DashedPainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;
    const dash = 6.0;
    const gap = 4.0;
    final rect = Offset.zero & size;
    _dashedLine(canvas, paint, rect.topLeft, rect.topRight, dash, gap);
    _dashedLine(canvas, paint, rect.bottomLeft, rect.bottomRight, dash, gap);
    _dashedLine(canvas, paint, rect.topLeft, rect.bottomLeft, dash, gap);
    _dashedLine(canvas, paint, rect.topRight, rect.bottomRight, dash, gap);
  }

  void _dashedLine(
    Canvas canvas,
    Paint paint,
    Offset from,
    Offset to,
    double dash,
    double gap,
  ) {
    final total = (to - from).distance;
    final direction = (to - from) / total;
    var drawn = 0.0;
    while (drawn < total) {
      final end = (drawn + dash).clamp(0.0, total);
      canvas.drawLine(from + direction * drawn, from + direction * end, paint);
      drawn = end + gap;
    }
  }

  @override
  bool shouldRepaint(_DashedPainter old) => old.color != color;
}
