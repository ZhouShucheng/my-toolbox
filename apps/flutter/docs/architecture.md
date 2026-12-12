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

当前 `merge_io.dart` 通过 `toolbox/ffmpeg` 通道执行 Android 原生 ffmpeg；iOS 的 AVFoundation 实现到 Phase 6 再加，`merge_stub.dart` 返回不支持。**平台判断只允许出现在能力层。**

能力清单与差异矩阵见 `capabilities.md`。

## 3. 解析运行时

### 3.1 谁在哪里跑

| 平台    | 引擎                  | 方式                                                     |
| ------- | --------------------- | -------------------------------------------------------- |
| Android | QuickJS（flutter_js） | 内嵌，约 1 MB                                            |
| iOS     | JavaScriptCore        | 系统提供，0 增量                                         |
| Web     | 计划：`/api/direct`   | 平台接口无 CORS，走同源代理，不加载 bundle；Phase 7 接入 |

> 平台接口（B 站 / 抖音 / 快手）不返回 `Access-Control-Allow-Origin`，浏览器直连必然失败。Android / iOS 是本地引擎；Web 端计划用 HTTP 客户端调用同源 `/api/direct`（Phase 7），当前 `ParseEngine` 是「不支持」桩。

Android / iOS 跑的是**同一份 `parse-bundle.js`**，语义一致；Web 不加载 bundle。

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
  request: hostRequest                                  // 唯一跨端调用
};
```

**只有 `request` 跨端。** 其余同步方法在 JS 内部解决：

| 方法                              | 方案                                             | 原因                                     |
| --------------------------------- | ------------------------------------------------ | ---------------------------------------- |
| `state.get/set`                   | 启动时 Dart 注入快照；解析结束后 Dart 取回并落盘 | flutter_js 无同步回调                    |
| `hash`                            | Dart 侧 `crypto`，经同步通道返回值               | 只在实况签名用一次；不维护第二份哈希实现 |
| `getCredential` / `getThirdParty` | 启动时注入；用户改设置时重新注入                 | 数据量小                                 |
| `now`                             | `Date.now()`                                     | 无需桥                                   |

这样 **bundle 源码一行不改**。

### 3.3 异步桥协议

```text
JS  host.request(url, init)
      ├─ id = ++seq
      ├─ pending[id] = { resolve, reject }
      └─ queue.push({ id, url, method, headers, body, redirect, timeoutMs })

Dart 泵循环（每次解析新建一个 QuickJS runtime）
      ├─ executePendingJob()             # 跑掉已完成的 Promise 续体
      ├─ __toolbox.status()              # done / error
      ├─ __toolbox.take()                # 取走队列（一次一批）
      ├─ HttpClient 发请求（单请求超时 / 重定向策略）
      └─ __toolbox.settle(id, payload)   # 回填 Promise，下一轮继续
```

要点：

- **JS 只排队，不阻塞**；`flutter_js` 的 QuickJS 是同步 FFI，Dart 不能在 JS 执行期间 await HTTP
- 一批请求并发发出，完成一个回填一个；`Promise.all` 语义不受影响
- 取消：`CancelToken` 触发后关闭 `HttpClient`，在途请求立刻失败，泵循环以 `CANCELED` 结束
- 兜底上限：空转 2.4 秒、总时限 45 秒、单次解析 600 个请求
- 响应正文一次性传入（JSON / HTML，单条上限 8 MB）；媒体字节**不走这条桥**

### 3.4 线程

`flutter_js` 与 UI 同线程。当前每次解析新建 runtime（加载 bundle 约 20 ms，真机自检实测）；若后续大 HTML 造成卡顿，把引擎放进后台 isolate，桥协议不变（只换执行位置）。

### 3.5 解析 → 选择 → 下载

解析页不再「解析即下载」：

1. `ParseSession` 只负责 `输入 → MediaPlan`，结果展示标题、作者、封面、类型、资源列表
2. 用户在结果卡片里选择视频 / 图片（单选、多选）/ 音频 / 封面
3. 下载项每项一行（`视频 · 1080p · 4.8 MB`、`封面 · 1696×2560 · 600 KB`）；「已选 n 项 / 全选 / 开始下载」在第一个下载项之前
4. 封面尺寸 / 大小不在 MediaPlan 里：解析完成后 `CoverProbe` 只读图片开头 64 KB，从 `Content-Range` / `Content-Length` 和文件头拿到大小与宽高
5. 「全选」控制所有可下载项（含封面），全部选中后变为「全不选」；图片分组的勾选框单独控制全选 / 全不选
6. 视频 / 图文 / 实况都可以有音频项；抽轨音频只在 ffmpeg 可用时可勾选
7. `MediaTaskStore.submit(plan, selectedIndices, cover:)` 创建下载任务，队列并发 1
8. 任务支持暂停 / 继续：`CancelToken.pause()` 保留 `.part`，恢复换新的 token 并从已完成资源之后继续
9. 下载项超过 2 个时（封面算一项）打包成一个 ZIP，ZIP 内文件直接存储、不再压缩；打包失败退回逐个保存

解析历史独立落盘（`parse-history.json`），任务历史落盘（`media-history.json`），互不混用。

## 4. 状态管理

不引入状态管理框架。约定：

- 每个 feature 一个 `Store extends ChangeNotifier`
- 页面用 `ListenableBuilder`，跨页共享用 `InheritedNotifier`
- 异步结果规划统一为 `AsyncValue<T>`（`idle / loading / data / error`）；当前 media 页用 `ParsePhase` / store 字段表达
- 写入磁盘走 `core/storage`，统一原子写（临时文件 + rename）

### 4.1 主题与样式

所有样式通过 `ThemeTokens` 取，主题实现集中在 `lib/core/theme/themes/`，见 `theming.md` 第 0 节。页面不直接写颜色 / 字号 / 间距；新增页面先接 `context.tokens`。

## 5. 错误模型

对齐现有服务端错误约定，Dart 侧统一结构：

```dart
class MediaFailure {
  final String code;        // UNSUPPORTED_PLATFORM / DOWNLOAD_FAILED / ...
  final String message;
  final FailureAction action; // 去设置 / 配置 Cookie / 改画质 / 重新解析
  final bool retryable;
  final String? hint;
}
```

UI 只根据 `action` 渲染动作按钮，不解析文案。

## 6. 存储布局

```text
<appSupport>/              # path_provider 给出的应用目录
  parse-history.json       # 解析历史：链接 / 标题 / 封面，最多 50 条
  media-history.json       # 下载历史：标题 / 平台 / 文件数 / 大小，不含分享链接
  downloads/<taskId>/      # 下载产物与 .part / .part.json 检查点，按任务隔离
```

后续阶段的 `settings.json` / 书签 / 主题包 / `state/` 会话快照尚未落盘；解析状态目前是进程内快照，重启后重新获取。

凭据不进这里：Android 走 Keystore 包装，iOS 走 Keychain。

## 7. 任务与下载

- `MediaTaskStore`：全局并发 1，新任务进队列，按提交顺序执行
- 任务只下载用户选中的资源；解析在 `ParseSession` 里先完成
- 暂停 / 继续：`CancelToken.pause()` 保留 `.part`，恢复时换新的 token 并从已完成资源之后继续
- 进度按资源数等分，单资源内按字节；通知按 1% 节流
- 终态（成功 / 失败 / 取消）写入 `media-history.json`，最多 50 条
- 下载沿用 `Downloader`：大于阈值用 Range 分块（4 路），否则单流；写 `.part` 检查点
- 单文件上限 512 MB（与旧服务 `MAX_FILE_MB` 一致），超出直接报 `TOO_LARGE`
- 下载先写应用目录；完成后经 `toolbox/files` 通道写入 `MediaStore.Downloads`（`Download/`），再删除副本
- 保存失败时保留应用目录副本，并在任务里记一条可见的警告；不会把成功的下载判成失败
- 多图结果在图块上按显示尺寸解码（`cacheWidth`），图片不会占满 image cache；任务进度也不再触发解析页整页重建
- 抽轨 / 合流通过 `nativeLibraryDir/libffmpeg.so` 执行；失败时保留独立流并记警告
- ffmpeg 构建保留默认组件（编解码 / 滤镜 / 解析器 / 容器），只关网络与采集层
- 通知 / 前台服务待接入；当前依赖应用进程存活

## 8. 数据契约

- `packages/contract` 的 JSON Schema 仍是唯一事实来源
- Dart 侧手写模型 + 一个校验函数（由 schema 派生的固定样本做单测），不引入代码生成
- `MediaPlan` 字段变化时，服务端、schema、TypeScript 类型、Dart 模型与接口文档一起改
- 文件名（`assets[].fileName` / `coverFileName` / `archiveBase`）由服务端生成，Dart 侧只兜底旧服务缺失 `coverFileName` 的情况
