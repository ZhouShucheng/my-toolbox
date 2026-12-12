import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:toolbox_app/app/app_shell.dart';
import 'package:toolbox_app/core/theme/pixel.dart';

/// Spike C 的视觉基线：390×844，1x，像素主题。
///
/// 用 golden 而不是浏览器截图：这台机器没有 GPU，headless Chromium 的 WebGL
/// 上下文会反复丢失；golden 走软件光栅化，结果稳定。
void main() {
  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
    final pixel = FontLoader(Pixel.fontFamily)
      ..addFont(
        rootBundle.load('assets/fonts/fusion-pixel-12px-proportional-sc.ttf'),
      );
    final icons = FontLoader('MaterialIcons')
      ..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
    await Future.wait([pixel.load(), icons.load()]);
  });

  Future<void> render(WidgetTester tester, int tab) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          useMaterial3: true,
          fontFamily: Pixel.fontFamily,
          scaffoldBackgroundColor: Pixel.page,
          splashFactory: NoSplash.splashFactory,
        ),
        home: AppShell(initialIndex: tab),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('设置页', (tester) async {
    await render(tester, 3);
    await expectLater(
      find.byType(AppShell),
      matchesGoldenFile('goldens/settings.png'),
    );
  });

  testWidgets('工具页', (tester) async {
    await render(tester, 2);
    await expectLater(
      find.byType(AppShell),
      matchesGoldenFile('goldens/tools.png'),
    );
  });

  testWidgets('解析页', (tester) async {
    await render(tester, 0);
    await expectLater(
      find.byType(AppShell),
      matchesGoldenFile('goldens/media.png'),
    );
  });
}
