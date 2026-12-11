import 'package:material_ui/material_ui.dart';

import 'app/app_shell.dart';
import 'core/theme/pixel.dart';

void main() {
  runApp(const ToolboxApp());
}

class ToolboxApp extends StatelessWidget {
  const ToolboxApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: '工具箱',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        fontFamily: Pixel.fontFamily,
        scaffoldBackgroundColor: Pixel.page,
        colorScheme: const ColorScheme.dark(
          primary: Pixel.yellow,
          onPrimary: Pixel.page,
          surface: Pixel.panel,
          onSurface: Pixel.text,
        ),
        splashFactory: NoSplash.splashFactory,
      ),
      home: const AppShell(),
    );
  }
}
