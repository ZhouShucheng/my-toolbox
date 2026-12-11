import 'package:material_ui/material_ui.dart';

import '../core/theme/pixel.dart';
import '../core/widgets/pixel_pattern.dart';
import '../features/settings/settings_page.dart';
import '../features/tools/tools_page.dart';

/// 四个底部标签的外壳。解析与书签在 Spike C 里只占位。
class AppShell extends StatefulWidget {
  const AppShell({super.key, this.initialIndex = 3});

  /// 截图与测试用；正常启动时由 `?tab=` 覆盖。
  final int initialIndex;

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  late int _index;

  @override
  void initState() {
    super.initState();
    final requested = int.tryParse(Uri.base.queryParameters['tab'] ?? '');
    _index = requested != null && requested >= 0 && requested <= 3
        ? requested
        : widget.initialIndex;
  }

  static const _tabs = [
    (icon: Icons.link, label: '解析'),
    (icon: Icons.bookmark_border, label: '书签'),
    (icon: Icons.handyman_outlined, label: '工具'),
    (icon: Icons.tune, label: '设置'),
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Pixel.page,
      body: Stack(
        children: [
          const Positioned.fill(child: CheckerBackground()),
          SafeArea(
            bottom: false,
            child: Column(
              children: [
                Expanded(
                  child: IndexedStack(
                    index: _index,
                    children: const [
                      _PlaceholderPage(
                        icon: Icons.link,
                        title: '解析',
                        note: 'Spike C 暂未实现',
                      ),
                      _PlaceholderPage(
                        icon: Icons.bookmark_border,
                        title: '书签',
                        note: 'Spike C 暂未实现',
                      ),
                      ToolsPage(),
                      SettingsPage(),
                    ],
                  ),
                ),
                _TabBar(
                  index: _index,
                  onChanged: (value) => setState(() => _index = value),
                ),
              ],
            ),
          ),
          if (_index != 3)
            Positioned(
              right: 12,
              bottom: 60 + MediaQuery.paddingOf(context).bottom + 16,
              child: const _QuickThemeButton(),
            ),
        ],
      ),
    );
  }
}

class _TabBar extends StatelessWidget {
  const _TabBar({required this.index, required this.onChanged});

  final int index;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        border: Border(top: BorderSide(color: Pixel.frame, width: 2)),
        boxShadow: const [
          BoxShadow(color: Color(0x88000000), offset: Offset(0, -2)),
        ],
      ),
      child: CustomPaint(
        painter: const CheckerPainter(
          base: Pixel.panel,
          dot: Pixel.panelDot,
          cell: Pixel.cell,
        ),
        child: Padding(
          padding: EdgeInsets.only(
            bottom: MediaQuery.paddingOf(context).bottom,
          ),
          child: SizedBox(
            height: 60,
            child: Row(
              children: [
                for (var i = 0; i < _AppShellState._tabs.length; i += 1)
                  Expanded(
                    child: GestureDetector(
                      onTap: () => onChanged(i),
                      behavior: HitTestBehavior.opaque,
                      child: Center(
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 3,
                          ),
                          decoration: i == index
                              ? BoxDecoration(
                                  border: Border.all(
                                    color: Pixel.yellow,
                                    width: 1.5,
                                  ),
                                )
                              : null,
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                _AppShellState._tabs[i].icon,
                                size: 20,
                                color: i == index ? Pixel.yellow : Pixel.muted,
                              ),
                              const SizedBox(height: 2),
                              Text(
                                _AppShellState._tabs[i].label,
                                style: Pixel.button.copyWith(
                                  fontSize: 10,
                                  color: i == index
                                      ? Pixel.yellow
                                      : Pixel.muted,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _QuickThemeButton extends StatelessWidget {
  const _QuickThemeButton();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 40,
      height: 40,
      decoration: BoxDecoration(
        color: Pixel.yellow,
        border: Border.all(color: Pixel.page, width: 2),
      ),
      child: const Icon(Icons.palette_outlined, size: 20, color: Pixel.page),
    );
  }
}

class _PlaceholderPage extends StatelessWidget {
  const _PlaceholderPage({
    required this.icon,
    required this.title,
    required this.note,
  });

  final IconData icon;
  final String title;
  final String note;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 24, color: Pixel.muted),
          const SizedBox(height: 8),
          Text(title, style: Pixel.section),
          const SizedBox(height: 4),
          Text(note, style: Pixel.small),
        ],
      ),
    );
  }
}
