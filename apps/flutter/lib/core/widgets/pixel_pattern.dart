import 'package:material_ui/material_ui.dart';

/// 8px 棋盘格抖动。整屏、面板、输入框各用一档对比度。
class CheckerPainter extends CustomPainter {
  const CheckerPainter({required this.base, required this.dot, this.cell = 8});

  final Color base;
  final Color dot;
  final double cell;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = base);
    final paint = Paint()..color = dot;
    final columns = (size.width / cell).ceil();
    final rows = (size.height / cell).ceil();
    for (var row = 0; row < rows; row += 1) {
      for (var column = 0; column < columns; column += 1) {
        if ((row + column).isEven) continue;
        canvas.drawRect(
          Rect.fromLTWH(column * cell, row * cell, cell, cell),
          paint,
        );
      }
    }
  }

  @override
  bool shouldRepaint(CheckerPainter old) =>
      old.base != base || old.dot != dot || old.cell != cell;
}

/// 整屏背景。
class CheckerBackground extends StatelessWidget {
  const CheckerBackground({super.key});

  @override
  Widget build(BuildContext context) {
    return const RepaintBoundary(
      child: CustomPaint(
        painter: CheckerPainter(base: PixelPage.base, dot: PixelPage.dot),
        size: Size.infinite,
      ),
    );
  }
}

/// 面板角落的像素括角：四段直角，2px 粗。
class BracketsPainter extends CustomPainter {
  const BracketsPainter({
    required this.color,
    this.length = 10,
    this.thickness = 2,
  });

  final Color color;
  final double length;
  final double thickness;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = color;
    final horizontal = length;
    final vertical = length;

    // 左上
    canvas.drawRect(Rect.fromLTWH(0, 0, horizontal, thickness), paint);
    canvas.drawRect(Rect.fromLTWH(0, 0, thickness, vertical), paint);
    // 右上
    canvas.drawRect(
      Rect.fromLTWH(size.width - horizontal, 0, horizontal, thickness),
      paint,
    );
    canvas.drawRect(
      Rect.fromLTWH(size.width - thickness, 0, thickness, vertical),
      paint,
    );
    // 左下
    canvas.drawRect(
      Rect.fromLTWH(0, size.height - thickness, horizontal, thickness),
      paint,
    );
    canvas.drawRect(
      Rect.fromLTWH(0, size.height - vertical, thickness, vertical),
      paint,
    );
    // 右下
    canvas.drawRect(
      Rect.fromLTWH(
        size.width - horizontal,
        size.height - thickness,
        horizontal,
        thickness,
      ),
      paint,
    );
    canvas.drawRect(
      Rect.fromLTWH(
        size.width - thickness,
        size.height - vertical,
        thickness,
        vertical,
      ),
      paint,
    );
  }

  @override
  bool shouldRepaint(BracketsPainter old) => old.color != color;
}

/// 只在本文件内部使用的背景色常量，避免与 Pixel 主题类循环依赖。
class PixelPage {
  const PixelPage._();
  static const base = Color(0xFF000000);
  static const dot = Color(0xFF0F0F19);
}
