# 长期架构与执行计划

- 状态：P0–P3.6、云端解析、公网 Web、CI 质量门已上线；当前阶段是 P4「本地解析瘦身」。
- 目标：Web 免费直链；Android / iOS 在设备本地完成完整功能；解析只维护一份 TypeScript 适配器。

## 0. 当前计划：P4 本地解析瘦身

App 里的解析逻辑约 3800 行 TS，打包后 1.8 MB；APK 42 MB 的大头是 118 MB 的 `libnode.so`。目标是换掉运行时，保留设备本地解析。

已确认的路线：共享 TypeScript 解析器 + 每端一个薄宿主层（不是原生重写三份）。

| 入口     | 解析在哪         | 运行时                      |
| -------- | ---------------- | --------------------------- |
| Web      | 云端 Render      | Node                        |
| Android  | 设备本地         | QuickJS + OkHttp 宿主       |
| iOS      | 设备本地（以后） | JavaScriptCore + URLSession |
| 本机服务 | `127.0.0.1:8787` | Node                        |

- 同一份适配器编译成一个 parse bundle，三端共用；适配器不直接 import `node:*`，网络、哈希、状态读写通过 `MediaHost` 注入。
- 云端解析器保留：Web 必需，App 只作为需要用户同意的兜底。
- 不做 lite APK：只维护一个完整功能产物，本地解析不降级。

### M1 抽 `MediaHost`（3–5 天）

- [ ] 新增 `apps/services/media-resolver/src/host.ts`：`request()`（follow / manual 重定向、超时、headers、body）、`hash()`、`state.get/set`、`now()`。
- [ ] 新增 `src/host-node.ts`：`fetch` + `node:crypto` + `data/state/*.json`；超时收进宿主，适配器不再各自拼 `AbortSignal`。
- [ ] 平台适配器的 `fetch`、`createHash`、`ttwid` / `buvid` 状态读写改走宿主；`download.ts` 暂保留 Node 专用。
- [ ] 单测：Node 宿主 + 固定样本，行为与现在一致。

验收：`pnpm -C apps/services/media-resolver test` 全绿；`grep -rn "node:" douyin kuaishou bilibili` 只剩 `download.ts`。

### M2 解析与下载解耦（3–5 天）

- [ ] 解析入口只返回媒体摘要（标题、作者、封面、轨道候选），不下载、不落盘。
- [ ] `/api/resolve` 在 Node 侧把摘要交给 downloader；`/api/direct`、`/api/plan` 复用同一份摘要。
- [ ] 单测：解析路径不引用 `fs` / `child_process`。

验收：直链、计划、完整下载三处结果与现状一致。

### M3 打包可移植 bundle（2–3 天）

- [ ] `src/parse-entry.ts` 作为唯一入口，esbuild `--platform=neutral --format=esm`。
- [ ] `scripts/check-parse-bundle.mjs` 检查产物不含 `node:` / `require(` / `process.`。
- [ ] 宿主注入 `URL`、`URLSearchParams`、`TextDecoder`、`AbortController`、`AbortSignal.timeout`（QuickJS 不内置）。
- [ ] 用 bundle 跑 `test/plan.test.ts` 的固定样本，结果与 Node 直跑一致。

验收：bundle ≤ 2 MB；缺少任一宿主全局时启动即报错，不静默降级。

### M4 Android spike（1–2 天）

- [ ] QuickJS（约 1 MB）编进 APK，OkHttp 实现 `request()`，`MessageDigest` 实现 `hash()`，SharedPreferences 存 `ttwid`。
- [ ] 只接 B 站，真机验证短链、`view`、DASH `playurl`、412 指纹重试。

验收：真机对一条 B 站链接得到与云端一致的 `MediaPlan`。兼容层到处漏时停下评估 Rust 核心（uniffi），不退回原生重写三份。

### M5 Android 全量（1–2 周）

- [ ] 三个平台迁移到 bundle；下载、合流、抽轨、抽帧改 Kotlin（OkHttp + MediaMuxer / MediaExtractor，ffmpeg 只做兜底）。
- [ ] UI 改 `WebViewAssetLoader` 加载，Token 走 JS bridge；去掉内置 Node 和内置静态文件服务。
- [ ] 删除 `libnode.so`、`NodeService`、JNI bridge 与内置 `server.mjs`。

验收：解析、下载、合流、抽音频、封面、实况、历史、账号同步与现版一致；APK 目标 ≤ 20 MB。

### M6 iOS（以后）

- [ ] JavaScriptCore + URLSession 宿主，复用同一份 parse bundle。
- [ ] AVFoundation 合流 / 抽轨 / 封面，Keychain 存 Cookie。

## 1. 已确认的决策

1. 云端解析只返回地址，不代理媒体字节。
2. Web 只做直链；完整功能只在软件里。
3. 一个共享核心 + 两个前端入口，不维护两套完整前端。
4. 解析只维护一份 TypeScript 适配器；Android / iOS 用 JS 引擎在设备本地跑同一份 bundle，不复制解析器。
5. 保留云端解析器：Web 必需，App 只作为需要用户同意的兜底。
6. iOS 用 JSC + URLSession + AVFoundation，不嵌入 Node / ffmpeg 可执行文件。
7. 契约优先：`MediaPlan` 是三个客户端的统一输入。
8. 不发布 lite APK；不做端到端加密和 CRDT；继续用 Render / Turso 免费额度。

## 2. 目标架构

```text
                 共享解析适配器（TypeScript，一份）
                 douyin / kuaishou / bilibili
                              │ parse bundle
        ┌─────────────────────┼─────────────────────┬──────────────┐
        ▼                     ▼                     ▼              ▼
     Node 宿主            QuickJS 宿主          JSC 宿主       （云端兜底）
   Render / 本机          Android（本地）       iOS（本地）    App 可选
   下载 / 合流            原生下载 / 合流       原生下载 / 合流
                              │
                              ▼
                        平台 CDN（媒体字节不过服务器）
```

职责边界：

- **解析**：只有服务端一份 TypeScript 适配器，通过 `MediaHost` 访问网络与状态。
- **媒体**：各平台原生实现，不共享代码。
- **界面**：Web、Android、iOS 各自实现，不共用页面。
- **契约**：`MediaPlan`、错误码、文件名由服务端统一输出。

## 3. 目录结构

```text
apps/
  web/                         Web 入口：直链 + JSON / 书签 + App 下载入口
  android/ui/                   Android 完整功能前端（Vue 3 + Vite，端口 5174）
  android/                     Android 壳（WebView + 内置 Node，内部端口 18787）
  ios/                         iOS 方案占位，无 Xcode 工程
  services/media-resolver/     解析服务（本机 / 云端同一份代码）
  services/data/               Token、临时文件、会话状态、平台凭据（不进 git）
  services/.tools/             yt-dlp 等二进制（不进 git）
packages/
  contract/                    MediaPlan JSON Schema + 契约校验
  media-core/                  共享类型、错误、格式化、HttpResolverApi
  toolbox-core/                书签 / 回收站 / JSON 纯函数
docs/
  roadmap.md                   本计划
  accounts-sync.md             账号与数据同步
```

当前缺口：

- 没有 `MediaHost`，`fetch` / `crypto` / 状态文件仍写死在适配器里。
- App 仍内置 Node；APK 42 MB。
- iOS 只有方案占位。

## 4. MediaPlan 契约

```json
{
  "planVersion": 1,
  "platform": "bilibili",
  "kind": "video",
  "title": "示例视频",
  "author": "示例作者",
  "cover": "https://example.com/cover.jpg",
  "publishedAt": 1796242781624,
  "durationMs": 120000,
  "fileName": "B站_作者_标题_20261206_1080p.mp4",
  "archiveBase": null,
  "format": "dash",
  "requiresMerge": true,
  "authRequired": false,
  "expiresAt": 1796499999,
  "notices": [],
  "assets": [
    {
      "role": "video",
      "url": "https://example.com/video.m4s",
      "codec": "avc1",
      "width": 1920,
      "height": 1080,
      "headers": { "referer": "https://www.bilibili.com/" }
    },
    {
      "role": "audio",
      "url": "https://example.com/audio.m4s",
      "codec": "mp4a"
    }
  ]
}
```

约定：

- `format`：`progressive` / `dash` / `image` / `live`。
- `assets[].role`：`video` / `audio` / `image`。
- `fetchUrl` 只对浏览器有意义；原生客户端只读 `url` 和 `headers`。
- 文件名、`archiveBase` 由服务端生成，客户端不实现模板。
- `/api/direct` 与 `/api/plan` 共用 `src/naming.ts` 的命名映射，但各自解析：直链强制匿名并保留 `openUrl`，计划可带凭据。不把 `/api/direct` 整体改成由 `MediaPlan` 映射。

## 5. 已完成

P0 结构占位、P1 契约与 `/api/plan`、P2 前端拆分、P3 共享客户端与本机 / 云端验证、P3.6 账号与数据同步、P7 CI 质量门均已完成。当前状态记在各子项目文档：

- 云端解析：`https://my-toolbox-resolver.onrender.com`，`ALLOW_SERVER_DOWNLOAD=0`，三个平台可用；B 站签名地址已跨 IP 验证，不绑解析服务器 IP。
- 公网 Web：`https://my-toolbox-dm8.pages.dev`，Pages Worker 同源转发 `/api/*`。
- 账号：`AUTH_ENABLED=1`，Turso（Singapore），邀请码注册；书签与平台 Cookie 同步可用。

## 6. 后续

### 发布与 CI

- [ ] Android APK 自动构建 / GitHub Releases：Node、ffmpeg 二进制共 126 MB，不进 git；需先决定上传 Release 或改用 CI 缓存，并把 `build-apk.sh` 的 qemu 依赖改成 x86 runner 可用。
- [ ] iOS TestFlight（等 iOS 工程创建后）。

### 账号

- [ ] 删除账号与级联清理（`sessions` / `user_data`）。
- 不做找回密码、邮箱验证、端到端加密。

### iOS（P5 / P6，当前不做）

- [ ] 建 SwiftUI 最小工程。
- [ ] URLSession 调 `/api/plan` 作为兜底；本地解析走 JSC。
- [ ] AVFoundation 合流 B 站 DASH，保存到「文件」/「照片」。
- [ ] 真机验证抖音、快手、B 站 720P / 1080P、封面、音频、实况。

## 7. 关键风险

1. **JS 引擎兼容层语义漂移**：`fetch` 的 redirect / stream / header 大小写、`AbortSignal` 取消、证书校验，每个差异都可能变成「某个平台偶发失败」。用 Node 与移动宿主跑同一套固定样本，作为一致性门槛。
2. **App Store 2.5.2**：parse bundle 必须随包内置，不能运行时下载可执行代码。
3. **QuickJS 没有 JIT**：解析是 I/O 密集型，JSON 1–2 MB 级别够用；下载和合流不经过 JS。
4. **Android 10**：QuickJS 保住 minSdk 29；Jetpack `JavaScriptEngine` 要 API 30，不能用来替代。
5. **Cookie 隐私**：平台 Cookie 默认留设备；上云必须显式同意且加密存储。
6. **云端滥用**：解析接口要 Token / 限流；媒体仍然直连。
7. **两套 UI 漂移**：共享核心、不共享页面；用契约测试和 smoke 防回归。
8. **iOS 合流**：AVFoundation 对平台 fMP4 的支持要真机验证；不行再用 LGPL 动态库，不执行二进制。

## 8. 验收标准（整体）

- Web 只直链；`ALLOW_SERVER_DOWNLOAD=0` 时无法调用 `/api/resolve`。
- App 不要求用户填服务地址 / Token，解析在设备本地完成。
- Android、iOS 只依赖同一份解析 bundle + 平台宿主，不复制适配器。
- 服务端不转发媒体字节。
- `pnpm format:check` / `lint` / `typecheck` / `test` / `build` / `smoke` 通过。
- 文档与目录一致。
