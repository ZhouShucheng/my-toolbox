import 'package:material_ui/material_ui.dart';

import 'dart:async';

import '../capabilities/files/app_files.dart';
import '../capabilities/sync/sync.dart';
import '../capabilities/vault/vault.dart';
import '../core/theme/app_theme.dart';
import '../core/widgets/pixel_pattern.dart';
import '../features/bookmarks/bookmark_store.dart';
import '../features/bookmarks/bookmarks_page.dart';
import '../features/media/media_page.dart';
import '../features/settings/account_store.dart';
import '../features/settings/media_settings.dart';
import '../features/settings/settings_page.dart';
import '../features/themes/theme_controller.dart';
import '../features/tools/tools_page.dart';

/// 四个底部标签的外壳。书签仍是占位。
class AppShell extends StatefulWidget {
  const AppShell({super.key, this.initialIndex = 3, this.theme});

  /// 截图与测试用；正常启动时由 `?tab=` 覆盖。
  final int initialIndex;

  /// 主题控制器由根节点注入；单独渲染时自建一个内存实例。
  final ThemeController? theme;

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  late int _index;
  late final AppFiles _files;
  late final MediaSettingsStore _settings;
  late final BookmarkStore _bookmarks;
  late final AccountStore _account;
  late final ThemeController _theme;
  late final bool _ownsTheme;

  @override
  void initState() {
    super.initState();
    final requested = int.tryParse(Uri.base.queryParameters['tab'] ?? '');
    _index = requested != null && requested >= 0 && requested <= 3
        ? requested
        : widget.initialIndex;
    _files = createAppFiles();
    _ownsTheme = widget.theme == null;
    _theme = widget.theme ?? ThemeController(files: _files);
    if (_ownsTheme) unawaited(_theme.init());
    final vault = createCredentialVault();
    _settings = MediaSettingsStore(
      sink: JsonMediaSettingsSink(_files),
      vault: vault,
    );
    unawaited(_settings.init());
    _bookmarks = BookmarkStore(
      sink: JsonBookmarkSink(_files),
      trashSink: JsonBookmarkTrashSink(_files),
    );
    unawaited(_bookmarks.init());
    _account = AccountStore(
      files: _files,
      vault: vault,
      api: createSyncApi(),
      bookmarks: _bookmarks,
      settings: _settings,
    );
    unawaited(_account.init());
  }

  @override
  void dispose() {
    _settings.dispose();
    _bookmarks.dispose();
    _account.dispose();
    if (_ownsTheme) _theme.dispose();
    super.dispose();
  }

  static const _tabs = [
    (icon: Icons.link, label: '解析'),
    (icon: Icons.bookmark_border, label: '书签'),
    (icon: Icons.handyman_outlined, label: '工具'),
    (icon: Icons.tune, label: '设置'),
  ];

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Scaffold(
      backgroundColor: t.colors.page,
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
                    children: [
                      MediaPage(settings: _settings),
                      BookmarksPage(store: _bookmarks, files: _files),
                      const ToolsPage(),
                      SettingsPage(
                        settings: _settings,
                        theme: _theme,
                        account: _account,
                        files: _files,
                      ),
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
              right: t.metrics.md + 2,
              bottom:
                  t.metrics.tabBarHeight +
                  MediaQuery.paddingOf(context).bottom +
                  t.metrics.lg,
              child: _QuickThemeButton(theme: _theme),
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
    final t = context.tokens;
    final pattern = t.patterns.panel;
    return Container(
      decoration: BoxDecoration(
        border: Border(
          top: BorderSide(color: t.colors.frame, width: t.metrics.border),
        ),
        boxShadow: [
          BoxShadow(
            color: t.colors.page.withValues(alpha: 0.55),
            offset: Offset(0, -t.metrics.border),
          ),
        ],
      ),
      child: CustomPaint(
        painter: CheckerPainter(
          base: pattern.base,
          dot: pattern.dot,
          cell: pattern.cell,
        ),
        child: Padding(
          padding: EdgeInsets.only(
            bottom: MediaQuery.paddingOf(context).bottom,
          ),
          child: SizedBox(
            height: t.metrics.tabBarHeight,
            child: Row(
              children: [
                for (var i = 0; i < _AppShellState._tabs.length; i += 1)
                  Expanded(
                    child: GestureDetector(
                      onTap: () => onChanged(i),
                      behavior: HitTestBehavior.opaque,
                      child: Center(
                        child: Container(
                          padding: EdgeInsets.symmetric(
                            horizontal: t.metrics.md,
                            vertical: t.metrics.xs - 1,
                          ),
                          decoration: i == index
                              ? BoxDecoration(
                                  border: Border.all(
                                    color: t.colors.accent,
                                    width: t.metrics.border - 0.5,
                                  ),
                                )
                              : null,
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                _AppShellState._tabs[i].icon,
                                size: t.metrics.icon + 2,
                                color: i == index
                                    ? t.colors.accent
                                    : t.colors.muted,
                              ),
                              const SizedBox(height: 2),
                              Text(
                                _AppShellState._tabs[i].label,
                                style: t.type.button.copyWith(
                                  fontSize: t.type.micro.fontSize,
                                  color: i == index
                                      ? t.colors.accent
                                      : t.colors.muted,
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
  const _QuickThemeButton({required this.theme});

  final ThemeController theme;

  void _cycle() {
    final themes = theme.themes;
    final index = themes.indexWhere((item) => item.id == theme.currentId);
    final next = themes[(index + 1) % themes.length];
    unawaited(theme.select(next.id));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return Semantics(
      button: true,
      label: '切换主题，当前 ${theme.current.name}',
      child: GestureDetector(
        onTap: _cycle,
        behavior: HitTestBehavior.opaque,
        child: Container(
          width: t.metrics.quickButton,
          height: t.metrics.quickButton,
          decoration: BoxDecoration(
            color: t.colors.accent,
            border: Border.all(color: t.colors.page, width: t.metrics.border),
          ),
          child: Icon(
            Icons.palette_outlined,
            size: t.metrics.icon + 2,
            color: t.colors.page,
          ),
        ),
      ),
    );
  }
}
