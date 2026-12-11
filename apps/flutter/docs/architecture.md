# 架构

## 1. 分层

```text
┌─────────────────────────────────────────────┐
│ lib/app      路由、AppShell、底部导航        │
├─────────────────────────────────────────────┤
│ lib/features 页面与交互（禁止平台判断）      │
├─────────────────────────────────────────────┤
│ lib/core     主题、存储、组件、格式化、错误  │
├─────────────────────────────────────────────┤
│ lib/capabilities  平台能力（差异唯一容身处） │
└─────────────────────────────────────────────┘
          ↓ Dart                 ↓ 原生 / JS
   dart:io / HttpClient     MethodChannel / flutter_js
```

**依赖方向只向下**。`core` 不认识 `features`；`features` 不认识具体平台。

## 2. 能力层

每个能力一个抽象接口 + 按目标编译的实现：

```dart
// capabilities/merge.dart
export 'merge_stub.dart'
  if (dart.library.io) 'merge_io.dart';
```

`merge_io.dart` 内部再按 `Platform.isIOS` 选择 ffmpeg 或 AVFoundation。**平台判断只允许出现在这里。**

能力清单与差异矩阵见 `capabilities.md`。

## 3. 解析运行时

### 3.1 谁在哪里跑

| 平台    | 引擎                  | 方式                                                       |
| ------- | --------------------- | ---------------------------------------------------------- |
| Android | QuickJS（flutter_js） | 内嵌，约 1 MB                                              |
| iOS     | JavaScriptCore        | 系统提供，0 增量                                           |
| Web     | 云端 `/api/direct`    | 平台接口无 CORS，浏览器不能直连；走同源代理，不加载 bundle |

> 平台接口（B 站 / 抖音 / 快手）不返回 `Access-Control-Allow-Origin`，浏览器直连必然失败。Web 端的 `ParseRuntime` 实现是 HTTP 客户端，调用同源 `/api/direct`；Android / iOS 才是本地引擎。

三端跑的是**同一份 `parse-bundle.js`**，语义一致。

### 3.2 JS 侧宿主适配器

解析代码只认 `MediaHost`。JS 侧提供一份适配器：

```js
globalThis.__host = {
  userAgent, bilibiliUserAgent,
  resolveTimeoutMs, directTimeoutMs, directProbeOrigin,
  now: () => Date.now(),
  state: { get(k) {...}, set(k, v) {...} },   // 内存快照
  hash: (alg, v) => md5OrSha256(v),          // 纯 JS 实现
  getCredential: (p) => __credentials[p] ?? null,
  getThirdParty: () => __thirdParty,
  request: (url, init) => __bridge.request(url, init)  // 唯一跨端调用
};
```

**只有 `request` 跨端。** 其余同步方法在 JS 内部解决：

| 方法                              | 方案                                             | 原因                     |
| --------------------------------- | ------------------------------------------------ | ------------------------ |
| `state.get/set`                   | 启动时 Dart 注入快照；解析结束后 Dart 取回并落盘 | flutter_js 无同步回调    |
| `hash`                            | 纯 JS 的 md5 / sha256（约 6 KB）                 | 同上；只在实况签名用一次 |
| `getCredential` / `getThirdParty` | 启动时注入；用户改设置时重新注入                 | 数据量小                 |
| `now`                             | `Date.now()`                                     | 无需桥                   |

这样 **bundle 源码一行不改**。

### 3.3 异步桥协议

```text
JS  __bridge.request(url, init)
      ├─ seq = n++
      ├─ pending.set(n, {resolve, reject})
      └─ __toolboxSend(JSON.stringify({ id: n, url, init }))
                         ↓  flutter_js message channel
Dart 收到 → HttpClient 发请求（超时 / 取消 / 并发上限）
      → engine.evaluate("__bridge.resolve(n, <payload>)")
                         ↓
JS  取出 pending[n] → resolve({ status, ok, url, headers, text() })
```

要点：

- 请求在 Dart 侧执行，JS 不碰 TLS、不碰 Cookie
- 并发上限 4，超时沿用解析侧配置
- 取消：Dart 侧 AbortController 等价物，回写 `__bridge.reject(id, 'ABORTED')`
- 响应体一次性传入（解析响应都是 JSON / HTML，体积可控）；下载字节**不走这条桥**

### 3.4 线程

`flutter_js` 与 UI 同线程。Phase 0 用真实网络 + 大 HTML 压测；若卡顿明显，把引擎放进后台 isolate，桥协议不变（只换执行位置）。

## 4. 状态管理

不引入状态管理框架。约定：

- 每个 feature 一个 `Store extends ChangeNotifier`
- 页面用 `ListenableBuilder`，跨页共享用 `InheritedNotifier`
- 异步结果一律 `AsyncValue<T>`（`idle / loading / data / error`）
- 写入磁盘走 `core/storage`，统一原子写（临时文件 + rename）

## 5. 错误模型

对齐现有服务端错误约定，Dart 侧统一结构：

```dart
class AppFailure {
  final String code;        // UNSUPPORTED_PLATFORM / DOWNLOAD_FAILED / ...
  final String message;
  final String? action;     // 去设置 / 配置 Cookie / 改画质 / 重新解析
  final bool retryable;
  final String? hint;
}
```

UI 只根据 `action` 渲染动作按钮，不解析文案。

## 6. 存储布局

```text
<appSupport>/toolbox/
  settings.json
  bookmarks.json
  trash.json
  history.json
  state/ttwid.json          # 解析会话快照
  themes/packs/             # 已装主题包（目录，非 zip）
  themes/fonts/             # 全局字体表
  downloads/                # 临时与产物
  backups/                  # 导出备份
```

凭据不进这里：Android 走 Keystore 包装，iOS 走 Keychain。

## 7. 任务与下载

- 全局并发 1（与旧版一致）
- 大于阈值用 Range 分块（4 路），否则单流
- 写 `.part` + `.part.json` 检查点；失败从已写 offset 继续
- 取消清理 `.part`；启动时清理残留
- 合流 / 抽轨在 `MediaMerger` 内串行执行，限时
- Android 用前台服务保活，通知显示进度；iOS 用 URLSession 后台任务

## 8. 数据契约

- `packages/contract` 的 JSON Schema 仍是唯一事实来源
- Dart 侧手写模型 + 一个校验函数（由 schema 派生的固定样本做单测），不引入代码生成
- `MediaPlan` 字段变化时，服务端、schema、Dart 模型三处一起改
