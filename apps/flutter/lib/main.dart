import 'package:material_ui/material_ui.dart';

import 'app/app_shell.dart';
import 'core/theme/app_theme.dart';
import 'core/theme/themes/registry.dart';

void main() {
  runApp(const ToolboxApp());
}

class ToolboxApp extends StatelessWidget {
  const ToolboxApp({super.key});

  @override
  Widget build(BuildContext context) {
    return const AppThemeScope(theme: defaultTheme, child: _App());
  }
}

class _App extends StatelessWidget {
  const _App();

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    return MaterialApp(
      title: '工具箱',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        fontFamily: t.type.family,
        scaffoldBackgroundColor: t.colors.page,
        colorScheme: ColorScheme.dark(
          primary: t.colors.accent,
          onPrimary: t.colors.page,
          surface: t.colors.panel,
          onSurface: t.colors.text,
        ),
        splashFactory: NoSplash.splashFactory,
      ),
      home: const AppShell(),
    );
  }
}
