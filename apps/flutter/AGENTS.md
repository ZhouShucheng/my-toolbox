# AGENTS.md

Flutter 重写版客户端，Android 优先，随后 iOS 与 Web。**不承载旧 Vue 工程的运行时或页面。**

## 当前状态

- 目前只有文档与规范，Dart 工程尚未生成（Phase 0 未开始）。
- 旧实现（`apps/web`、`apps/android/ui`、`apps/android`、`apps/services/media-resolver`）**冻结**：只做发版级修复，不接新功能。冻结解除条件见 `docs/plan.md` 的 Phase 5。

## 硬约束（不可协商）

### 1. 禁止 WebView

不引入 `webview_flutter` / `flutter_inappwebview`；不用隐藏 WebView 执行 JS；不嵌 HTML 渲染任何界面。

- Android / iOS：解析走 `flutter_js`（Android 内嵌 QuickJS，约 1 MB；iOS 用系统 JavaScriptCore，体积增量 0）
- Web：平台接口没有 CORS，**不跑本地 bundle**；解析走同源 `/api/direct`，由 `ParseRuntime` 的能力实现吸收（详见 `docs/compatibility.md`）
- 某个平台 flutter_js 跑不通时先停下来问用户，不要临时换方案

### 2. 依赖要报批

新增任何依赖前，先说明四项：用途 / 体积 / 替代方案 / 能否手写，得到用户同意后再改 `pubspec.yaml`。

禁止：UI 组件库、状态管理框架、代码生成框架（`build_runner` 等）、HTML 渲染库、任何 WebView 相关包。

### 3. 平台差异只允许出现在 `lib/capabilities/`

`lib/features/` 与 `lib/core/` 里出现 `Platform.isAndroid`、`dart:io`、`dart:html` 均视为错误。差异通过抽象接口 + 条件导入收敛。

### 4. 不引用旧工程代码

不 import 旧工程的运行时源码。允许的跨目录输入只有两个构建输入：

- `packages/contract` 的 JSON Schema（数据契约）
- `apps/services/media-resolver/dist/parse-bundle.js`（构建产物，构建时生成，不提交）

### 5. 数据与隐私

- 数据只存本机文件；所有读写包 `try/catch`
- 凭据进 Android Keystore / iOS Keychain，明文不落盘
- 日志不打印完整分享链接、Cookie、Token
- 不代理媒体字节，只消费平台 CDN 直链

### 6. 主题沙箱

主题包只能修改白名单 token 与白名单样式属性，不执行任意 CSS / JS / Dart。详见 `docs/theming.md`。

## 结构

```text
lib/
  app/             # 路由、AppShell、四个 tab
  core/            # 主题、存储、通用组件、格式化（禁止 dart:io）
  features/        # media / bookmarks / json / settings / themes（禁止平台判断）
  capabilities/    # download / merge / notify / vault / files / parse
assets/
  js/              # parse-bundle.js（构建产物，不提交）
  fonts/           # 点阵字体与授权
  themes/          # 内置主题包定义
docs/              # 计划、架构、能力矩阵、主题、测试、决策
```

## 依赖白名单

| 依赖            | 用途                                | 体积（估）                          | 状态               |
| --------------- | ----------------------------------- | ----------------------------------- | ------------------ |
| `flutter_js`    | 解析 bundle 运行时                  | Android ≈1 MB；iOS 0（系统 JSC）    | 已批准             |
| `archive`       | `.tooltheme` zip 读写               | ≈100 KB，纯 Dart                    | 已批准             |
| `path_provider` | 应用目录                            | ≈30 KB                              | 已批准             |
| `crypto`        | md5 / sha256                        | ≈30 KB，纯 Dart                     | 已批准             |
| `web`           | Web 端 js_interop 辅助              | 运行时 0                            | 已批准             |
| `material_ui`   | Flutter 3.50 起 Material 官方独立包 | 与框架同源，未用图标会被 tree-shake | 已批准（模板默认） |
| 其他            | —                                   | —                                   | 未批准             |

明确不用：

- `dio` / `http` —— `dart:io HttpClient` 足够
- `shared_preferences` —— 自己写 JSON 文件，便于导出与迁移
- `permission_handler` —— 手写 MethodChannel
- `intl` —— 日期时间自己格式化
- `flutter_local_notifications` / `file_picker` —— 优先手写 channel，评估后再议

## 体积预算

| 项                          | 上限    |
| --------------------------- | ------- |
| arm64 release APK           | ≤ 20 MB |
| 每 ABI 增量                 | ≤ 8 MB  |
| Web 首屏（JS + wasm，gzip） | ≤ 2 MB  |

超预算先报告，不接受「先加上、以后再优化」的依赖。

## 常用命令

Phase 0 生成工程后可用：

```bash
./scripts/sync_parse_bundle.sh   # 构建前同步 bundle（产物不提交）
flutter analyze
flutter test
flutter test --update-goldens      # 重出视觉基线，需人工看图
flutter build web
flutter build apk --release --split-per-abi
flutter run -d web-server --web-port 5199   # 本机唯一的开发预览方式
```

APK 由 CI 构建，**不在手机上跑 Gradle**。

## 文档地图

| 要改什么                               | 先读                    |
| -------------------------------------- | ----------------------- |
| 阶段拆解、验收标准、风险、变更控制     | `docs/plan.md`          |
| 分层、数据流、异步桥、状态与错误模型   | `docs/architecture.md`  |
| 平台能力矩阵、降级规则、接口签名       | `docs/capabilities.md`  |
| 主题 token、主题包格式、CSS 迁移策略   | `docs/theming.md`       |
| 单元 / golden / 集成测试、CI、基线更新 | `docs/testing.md`       |
| 关键决策记录（为什么这么选）           | `docs/decisions.md`     |
| Phase 0 兼容性结论、已知约束           | `docs/compatibility.md` |

## 完成标准

每个 Phase 收尾按顺序：

```text
dart format --output=none --set-exit-if-changed .
flutter analyze              # 0 error
dart test                    # 纯 Dart 单测
flutter test                 # widget + golden
flutter build web            # 护栏：共享层不许混入平台 API
```

改 UI 追加：golden 对比 + 真机（或 CI APK）安装验证。
文档在 Phase 收尾统一更新一次，记录当前状态，不写变更日志。
