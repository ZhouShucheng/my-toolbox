import 'package:material_ui/material_ui.dart';

/// 像素（深）主题的固定色板与文本样式。
///
/// 取值来自旧实现导出的 `docs/reference/theme-tokens.json`；Flutter 没有 CSS，
/// 所以这里用常量 + Widget 组合，而不是变量表。
class Pixel {
  const Pixel._();

  // 调色板
  static const page = Color(0xFF000000);
  static const pageDot = Color(0xFF0F0F19);
  static const panel = Color(0xFF14141D);
  static const panelDot = Color(0xFF1A1A26);
  static const sunk = Color(0xFF0B0B12);
  static const sunkDot = Color(0xFF14141F);
  static const frame = Color(0xFF6A6A99);
  static const shade = Color(0xFF26263C);
  static const yellow = Color(0xFFFFD23F);
  static const yellowDark = Color(0xFFF4C437);
  static const green = Color(0xFF5CFF8F);
  static const danger = Color(0xFFFF5A5F);
  static const text = Color(0xFFDCDCF0);
  static const muted = Color(0xFF8E8EA8);
  static const label = Color(0xFFB4B4CC);
  static const field = Color(0xFF20202E);
  static const fieldDot = Color(0xFF272738);
  static const focus = Color(0xFF38E8FF);

  static const fontFamily = 'FusionPixel';
  static const cell = 8.0;

  // 排版：点阵字体按 12 的整数倍使用，避免插值发虚
  static const title = TextStyle(
    fontFamily: fontFamily,
    fontSize: 28,
    height: 1.2,
    letterSpacing: 3,
    fontWeight: FontWeight.w700,
    color: text,
  );
  static const section = TextStyle(
    fontFamily: fontFamily,
    fontSize: 15,
    height: 1.2,
    letterSpacing: 1.2,
    fontWeight: FontWeight.w700,
    color: text,
  );
  static const body = TextStyle(
    fontFamily: fontFamily,
    fontSize: 12,
    height: 1.5,
    color: text,
  );
  static const small = TextStyle(
    fontFamily: fontFamily,
    fontSize: 12,
    height: 1.6,
    color: muted,
  );
  static const fieldLabel = TextStyle(
    fontFamily: fontFamily,
    fontSize: 12,
    height: 1.4,
    letterSpacing: 0.5,
    color: label,
  );
  static const button = TextStyle(
    fontFamily: fontFamily,
    fontSize: 11,
    height: 1.2,
    color: label,
  );
}
