import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:toolbox_app/app/app_shell.dart';
import 'package:toolbox_app/core/theme/app_theme.dart';
import 'package:toolbox_app/core/theme/themes/pixel_dark.dart';
import 'package:toolbox_app/core/media/cancel.dart';
import 'package:toolbox_app/core/media/plan.dart';
import 'package:toolbox_app/core/theme/themes/registry.dart';
import 'package:toolbox_app/features/media/parse_history_page.dart';
import 'package:toolbox_app/features/media/parse_session.dart';
import 'package:toolbox_app/features/media/task.dart';
import 'package:toolbox_app/features/media/tasks_page.dart';

/// Spike C 的视觉基线：390×844，1x，像素主题。
///
/// 用 golden 而不是浏览器截图：这台机器没有 GPU，headless Chromium 的 WebGL
/// 上下文会反复丢失；golden 走软件光栅化，结果稳定。
void main() {
  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
    final pixel = FontLoader(const PixelDarkTheme().tokens.type.family)
      ..addFont(
        rootBundle.load('assets/fonts/fusion-pixel-12px-proportional-sc.ttf'),
      );
    final icons = FontLoader('MaterialIcons')
      ..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
    await Future.wait([pixel.load(), icons.load()]);
  });

  Future<void> renderPage(WidgetTester tester, Widget page) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final tokens = defaultTheme.tokens;
    await tester.pumpWidget(
      AppThemeScope(
        theme: defaultTheme,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: ThemeData(
            useMaterial3: true,
            fontFamily: tokens.type.family,
            scaffoldBackgroundColor: tokens.colors.page,
            splashFactory: NoSplash.splashFactory,
          ),
          home: page,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> render(WidgetTester tester, int tab) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final tokens = defaultTheme.tokens;
    await tester.pumpWidget(
      AppThemeScope(
        theme: defaultTheme,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: ThemeData(
            useMaterial3: true,
            fontFamily: tokens.type.family,
            scaffoldBackgroundColor: tokens.colors.page,
            splashFactory: NoSplash.splashFactory,
          ),
          home: AppShell(initialIndex: tab),
        ),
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

  testWidgets('下载任务页', (tester) async {
    final store = MediaTaskStore(
      runner: _NoopRunner(),
      history: _NullMediaHistory(),
    );
    store.tasks.add(
      MediaTask(
          id: 't1',
          plan: _samplePlan,
          selectedIndices: {0},
          createdAt: DateTime(2026, 12, 12, 8, 30),
        )
        ..phase = TaskPhase.paused
        ..progress = 0.42
        ..files.add('Download/示例作品.mp4')
        ..bytes = 8 * 1024 * 1024,
    );
    store.entries.add(
      MediaHistoryEntry(
        title: '示例作品',
        platform: 'bilibili',
        kind: 'video',
        state: TaskPhase.done,
        createdAt: DateTime(2026, 12, 12, 7, 10),
        files: 1,
        bytes: 1024 * 1024,
      ),
    );
    await renderPage(tester, TasksPage(store: store));
    await expectLater(
      find.byType(TasksPage),
      matchesGoldenFile('goldens/tasks.png'),
    );
  });

  testWidgets('解析历史页', (tester) async {
    final store = ParseHistoryStore(_NullParseHistory());
    store.entries.addAll([
      ParseHistoryEntry(
        input: 'https://www.bilibili.com/video/BV1test',
        title: '示例作品',
        platform: 'bilibili',
        kind: 'video',
        at: DateTime(2026, 12, 12, 8, 30),
      ),
      ParseHistoryEntry(
        input: 'https://v.douyin.com/abcdef/',
        title: '另一条作品',
        platform: 'douyin',
        kind: 'images',
        at: DateTime(2026, 12, 11, 21, 5),
      ),
    ]);
    await renderPage(tester, ParseHistoryPage(store: store));
    await expectLater(
      find.byType(ParseHistoryPage),
      matchesGoldenFile('goldens/parse_history.png'),
    );
  });
}

const _samplePlan = MediaPlan(
  platform: 'bilibili',
  kind: MediaPlanKind.video,
  title: '示例作品',
  format: 'progressive',
  requiresMerge: false,
  authRequired: false,
  notices: [],
  assets: [
    MediaAsset(
      index: 0,
      role: MediaAssetRole.video,
      label: '720p',
      fileName: '示例作品.mp4',
      url: 'https://cdn.example.com/video.mp4',
    ),
  ],
);

class _NoopRunner implements MediaTaskRunner {
  @override
  bool get supportsAudioExtraction => true;

  @override
  Future<void> run(
    MediaTask task, {
    required CancelToken cancel,
    required void Function() onUpdate,
  }) async {}
}

class _NullMediaHistory implements MediaHistorySink {
  @override
  Future<List<MediaHistoryEntry>> load() async => const [];

  @override
  Future<void> save(List<MediaHistoryEntry> entries) async {}
}

class _NullParseHistory implements ParseHistorySink {
  @override
  Future<List<ParseHistoryEntry>> load() async => const [];

  @override
  Future<void> save(List<ParseHistoryEntry> entries) async {}
}
