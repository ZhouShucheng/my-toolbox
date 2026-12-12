# 测试与 CI

## 1. 层次

| 层          | 工具                            | 覆盖                                               |
| ----------- | ------------------------------- | -------------------------------------------------- |
| 纯逻辑单测  | `dart test`                     | 书签树、回收站、JSON、格式化、文件名模板、错误映射 |
| 桥接单测    | `dart test` + 固定 JSON         | JS 桥协议编解码、状态快照                          |
| Widget 测试 | `flutter test`                  | 交互、表单、降级分支                               |
| Golden      | `flutter test --update-goldens` | 11 主题 × 5 页面 = 55 张                           |
| 集成        | `integration_test`              | 真机：解析 → 下载 → 合流 → 保存                    |
| 体积        | CI 脚本                         | APK / Web 产物体积预算                             |

**不再有 Playwright。** Flutter Web 渲染到 canvas，DOM 断言失效；改为 golden + 真机集成。

## 2. Golden 基线

- 当前：Spike C 的 2 张（设置 / 工具），在 `test/golden/goldens/`
- Phase 1 扩到：浅色、深色、8 套内置、1 套全量自定义 = 11 主题 × 5 页面 = 55
- 字体必须用 `FontLoader` 显式加载，否则图标和点阵字都会退化成方框
- 本机没有 GPU，浏览器截图不可用（WebGL 上下文会丢），一律走 golden
- 渲染条件固定：`390×844`，`devicePixelRatio: 2`，固定字体加载完成后再截
- 对比阈值：像素差异 ≤ 0.1% 视为抗锯齿噪声
- 更新流程：`flutter test --update-goldens` → **人工看图** → 提交

## 3. 测试与真实平台解耦

- 下载器单测用本地 `HttpServer`（支持 Range），不依赖平台与网络
- 单测只用固定 HTML / JSON 样本
- 解析桥测试用一个本地 mock HTTP（Dart 起 `HttpServer`），不访问平台
- 真实链接验证手工做，不进常规测试

## 4. CI

`.github/workflows/flutter.yml`，三个 job 并行：

| Job       | Runner | 内容                                                                                                                |
| --------- | ------ | ------------------------------------------------------------------------------------------------------------------- |
| `quality` | Linux  | `dart format --set-exit-if-changed`、`flutter analyze`、`flutter test`、`flutter build web --release`（共享层护栏） |
| `quickjs` | Linux  | 装 `qjs`，跑 `node scripts/check_quickjs.mjs`：QuickJS 的解析结果必须与 Node 逐字段一致                             |
| `apk`     | Linux  | JDK 17 + Android SDK，`flutter build apk --release --split-per-abi`，打印并上传 APK                                 |

Trigger：push 到 `main` / `feat/flutter-rewrite`，以及改了 `apps/flutter`、`media-resolver`、`contract` 的 PR。

要点：

- QuickJS 用 `qjs` CLI 验证，不用 `flutter test`：flutter_js 在 Linux 上走 `DynamicLibrary.process()`，测试进程里没有链接 QuickJS
- Android 原生库来自 JitPack AAR，CI **不需要 NDK / CMake**
- iOS 构建需要 macOS runner，等 Phase 6 再加，不跑每次提交

本机不跑 Gradle。APK 从 CI 下载，安装前核对签名与 versionCode。

## 5. 体积检查

```text
apk  arm64  ≤ 20 MB
web  gzip   ≤ 2 MB
```

超预算让 CI 失败，不允许「先合并再优化」。

## 6. 真机验收

每个 Phase 收尾在 Android 真机走一遍：

- 覆盖安装，数据保留
- 三个平台各一条链接：解析 → 下载 → 合流 / 抽轨 → 保存 → 通知
- 8 套主题逐一切换，观察抖动、字体、按钮按压
- 切后台 / 锁屏 / 杀进程后恢复

## 7. 文档

每个 Phase 结束更新一次本文与 `plan.md` 的阶段状态，记录当前能力，不写变更日志。
