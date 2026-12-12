import 'package:material_ui/material_ui.dart';

import '../app_theme.dart';

/// 像素（深）：黑底、8px 棋盘格、2px 描边、硬投影、点阵字。
class PixelDarkTheme implements AppTheme {
  const PixelDarkTheme();

  @override
  String get id => 'pixel';

  @override
  String get name => '像素（深）';

  @override
  ThemeTokens get tokens => _tokens;
}

const _family = 'FusionPixel';
const _text = Color(0xFFDCDCF0);
const _muted = Color(0xFF8E8EA8);
const _label = Color(0xFFB4B4CC);

const _tokens = ThemeTokens(
  colors: AppColors(
    page: Color(0xFF000000),
    pageDot: Color(0xFF0F0F19),
    panel: Color(0xFF14141D),
    panelDot: Color(0xFF1A1A26),
    sunk: Color(0xFF0B0B12),
    sunkDot: Color(0xFF14141F),
    frame: Color(0xFF6A6A99),
    shade: Color(0xFF26263C),
    accent: Color(0xFFFFD23F),
    accentDark: Color(0xFFF4C437),
    success: Color(0xFF5CFF8F),
    danger: Color(0xFFFF5A5F),
    text: _text,
    muted: _muted,
    label: _label,
    field: Color(0xFF20202E),
    fieldDot: Color(0xFF272738),
    focus: Color(0xFF38E8FF),
  ),
  type: AppType(
    family: _family,
    display: TextStyle(
      fontFamily: _family,
      fontSize: 28,
      height: 1.2,
      letterSpacing: 3,
      fontWeight: FontWeight.w700,
      color: _text,
    ),
    heading: TextStyle(
      fontFamily: _family,
      fontSize: 15,
      height: 1.2,
      letterSpacing: 1.2,
      fontWeight: FontWeight.w700,
      color: _text,
    ),
    body: TextStyle(
      fontFamily: _family,
      fontSize: 12,
      height: 1.5,
      color: _text,
    ),
    caption: TextStyle(
      fontFamily: _family,
      fontSize: 12,
      height: 1.6,
      color: _muted,
    ),
    label: TextStyle(
      fontFamily: _family,
      fontSize: 12,
      height: 1.4,
      letterSpacing: 0.5,
      color: _label,
    ),
    button: TextStyle(
      fontFamily: _family,
      fontSize: 11,
      height: 1.2,
      color: _label,
    ),
    micro: TextStyle(
      fontFamily: _family,
      fontSize: 10,
      height: 1.2,
      color: _muted,
    ),
  ),
  metrics: AppMetrics(
    border: 2,
    shadow: 4,
    bracket: 10,
    cell: 8,
    xs: 4,
    sm: 6,
    md: 10,
    lg: 16,
    xl: 22,
    pagePadding: EdgeInsets.fromLTRB(16, 24, 20, 120),
    buttonHeight: 36,
    fieldHeight: 32,
    iconSmall: 14,
    icon: 18,
    progressHeight: 8,
    coverThumb: 88,
    historyThumb: 56,
    tabBarHeight: 60,
    quickButton: 40,
    selectAllButton: 68,
  ),
  patterns: AppPatterns(
    page: AppPattern(base: Color(0xFF000000), dot: Color(0xFF0F0F19)),
    panel: AppPattern(base: Color(0xFF14141D), dot: Color(0xFF1A1A26)),
    sunk: AppPattern(base: Color(0xFF0B0B12), dot: Color(0xFF14141F)),
    field: AppPattern(base: Color(0xFF20202E), dot: Color(0xFF272738)),
  ),
);
