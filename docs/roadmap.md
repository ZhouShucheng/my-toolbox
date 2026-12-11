# 长期架构与执行计划

- 状态：P0–P4、云端解析、公网 Web、CI 质量门已完成；只剩 iOS、APK 自动构建与账号删除等收尾。
- 目标：Web 免费直链；Android / iOS 在设备本地完成完整功能；解析只维护一份 TypeScript 适配器。

## 0. 当前架构

| 入口     | 解析在哪         | 运行时                             | 下载 / 合流            |
| -------- | ---------------- | ---------------------------------- | ---------------------- |
| Web      | 云端 Render      | Node                               | 浏览器直连 CDN         |
| Android  | 设备本地         | WebView + parse bundle + Java 原语 | Java HTTP / ffmpeg     |
| iOS      | 设备本地（以后） | JavaScriptCore + URLSession        | AVFoundation           |
| 本机服务 | `127.0.0.1:8787` | Node                               | Node 分块下载 / ffmpeg |

- 同一份适配器编译成一个 parse bundle，三端共用；适配器不直接 import `node:*`，网络、哈希、状态和凭据通过 `MediaHost` 注入。
- Android 不再嵌入 Node：页面与解析 bundle 同源加载到 WebView，`/api/*` 由本地接口层拦截；平台 CDN 字节直接写入应用私有目录。
- 云端解析器保留：Web 必需，App 只作为需要用户同意的兜底。
- 不做 lite APK：只维护一个完整功能产物，本地解析不降级。

## 1. P4 已完成

### M1 `MediaHost`

- `src/host.ts` 定义 `request` / `hash` / `state` / `now` / 凭据 / 第三方配置。
- `src/host-node.ts` 用 `fetch`、`node:crypto` 与 `data/state/*.json` 实现；超时收进宿主。
- 平台适配器全部改走宿主；解析目录只剩 `download.ts` 引用 `node:fs` / `node:child_process`。
- 音频下载函数拆到 `src/audio-download.ts`，解析侧只保留标签与实况拼接。

### M2 解析与下载解耦

- `src/parsers.ts` 是纯解析器注册表，`src/adapters.ts` 才是带下载的 Node 适配器。
- 解析入口只返回标题、作者、封面、轨道候选，不下载、不落盘。
- `/api/direct`、`/api/plan`、`/api/resolve` 共用同一份解析结果；下载交给各自宿主。

### M3 可移植 bundle

- `src/parse-entry.ts` 是唯一入口，导出 `parseInput`、命名和封面命名。
- `pnpm build:parse` 同时产出 ESM 与 IIFE（`ToolboxParse`），检查产物不含 `node:` / `require(` / `process.` / `Buffer.`，并在无 `Buffer` 的上下文里验证文件名生成。
- 固定 B 站样本在 bundle 与源码上输出一致；bundle 约 100 KB。

### M4 / M5 Android

- 解析 bundle 跑在 App 的 WebView 里，WebView 原生提供 `URL`、`fetch` 原语、`AbortSignal` 和 `ReadableStream`；没有引入 QuickJS 或其他 JS 运行时。
- `NativeHost.java` 提供 HTTP、流式下载、哈希、SharedPreferences 状态、凭据、第三方配置与 ffmpeg 调用。
- `local-api.js` 实现 `/api/*`、任务队列、事件流、文件名、下载、DASH 合流、抽轨、封面和本地媒体 URL。
- `StaticServer` 在 `127.0.0.1:18787` 提供注入脚本的 `index.html`、前端资源与本地媒体；`MainActivity` 直接用 HTTP 源加载页面。
- APK 里不再有 NodeService、NodeRunner、JNI bridge、`server.mjs`、`libnode.so` 或 `libnode_bridge.so`；APK 约 3.1 MB。
- 保留 ffmpeg / ffprobe（约 5.9 MB），只用于合流、抽轨和封面抽帧。

## 2. 已确认的决策

1. 云端解析只返回地址，不代理媒体字节。
2. Web 只做直链；完整功能只在软件里。
3. 一个共享核心 + 两个前端入口，不维护两套完整前端。
4. 解析只维护一份 TypeScript 适配器；Android / iOS 用 JS 引擎在设备本地跑同一份 bundle，不复制解析器。
5. 保留云端解析器：Web 必需，App 只作为需要用户同意的兜底。
6. iOS 用 JSC + URLSession + AVFoundation，不嵌入 Node / ffmpeg 可执行文件。
7. 契约优先：`MediaPlan` 是三个客户端的统一输入。
8. 不发布 lite APK；不做端到端加密和 CRDT；继续用 Render / Turso 免费额度。
9. Android 不引入额外 JS 运行时，直接用系统 WebView；下载与文件原语用 Java 实现。

## 3. 目标架构

```text
                 共享解析适配器（TypeScript，一份）
                 douyin / kuaishou / bilibili
                              │ parse bundle
        ┌─────────────────────┼─────────────────────┬──────────────┐
        ▼                     ▼                     ▼              ▼
     Node 宿主            WebView 宿主          JSC 宿主       （云端兜底）
   Render / 本机          Android（本地）       iOS（本地）    App 可选
   下载 / 合流            Java 下载 / ffmpeg    原生下载 / 合流
                              │
                              ▼
                        平台 CDN（媒体字节不过服务器）
```

职责边界：

- **解析**：只有服务端一份 TypeScript 适配器，通过 `MediaHost` 访问网络与状态。
- **媒体**：Node / Java / AVFoundation 各自实现，不共享下载代码。
- **界面**：Web、Android、iOS 各自实现，不共用页面。
- **契约**：`MediaPlan`、错误码、文件名由共享命名函数统一输出。

## 4. 目录结构

```text
apps/
  web/                         Web 入口：直链 + JSON / 书签 + App 下载入口
  android/ui/                  Android 完整功能前端（Vue 3 + Vite，端口 5174）
  android/                     Android 壳（WebView + 本地解析 bundle + ffmpeg）
  android/web/local-api.js     本地 /api/*、任务与下载编排
  ios/                         iOS 方案占位，无 Xcode 工程
  services/media-resolver/     解析服务与可移植 parse entry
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

- iOS 只有方案占位。
- APK 仍手动构建；ffmpeg 二进制不在 git，CI 需要先解决来源。
- 账号删除与级联清理未实现。

## 5. MediaPlan 契约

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
- 文件名、`archiveBase` 由共享命名函数生成，客户端不重复实现模板。
- `/api/direct` 与 `/api/plan` 共用 `src/naming.ts` 的命名映射，但各自解析：直链强制匿名并保留 `openUrl`，计划可带凭据。

## 6. 已完成的上线项

P0 结构占位、P1 契约与 `/api/plan`、P2 前端拆分、P3 共享客户端与本机 / 云端验证、P3.6 账号与数据同步、P4 本地解析瘦身、P7 CI 质量门均已完成。当前状态记在各子项目文档：

- 云端解析：`https://my-toolbox-resolver.onrender.com`，`ALLOW_SERVER_DOWNLOAD=0`，三个平台可用；B 站签名地址已跨 IP 验证，不绑解析服务器 IP。
- 公网 Web：`https://my-toolbox-dm8.pages.dev`，Pages Worker 同源转发 `/api/*`。
- 账号：`AUTH_ENABLED=1`，Turso（Singapore），邀请码注册；书签与平台 Cookie 同步可用。
- Android：`apps/android/build/my-toolbox.apk`，本地解析与下载，APK 约 3.1 MB。

## 7. 后续

### Flutter 重写

- 计划与约束：`apps/flutter/docs/plan.md`、`apps/flutter/AGENTS.md`；当前处于文档阶段，Phase 0 未开始。
- 目标：一套 Dart 代码覆盖 Android / iOS / Web；解析复用现成 parse bundle（`flutter_js`，不用 WebView）。
- 旧客户端冻结：`apps/web`、`apps/android/ui`、`apps/android` 只做发版级修复，直到 Phase 5 验收通过。
- 回退点：GitHub 分支 `backup/2026-12-11`。

### 发布与 CI

- [ ] Android APK 自动构建 / GitHub Releases：ffmpeg / ffprobe 共约 5.9 MB，不进 git；需决定上传 Release 或改用 CI 缓存，并把 `build-apk.sh` 的 qemu 依赖改成 x86 runner 可用。
- [ ] iOS TestFlight（等 iOS 工程创建后）。

### Android UI

- [x] 设置页视觉样张：石墨蓝 token、明暗模式、多套 CSS 变量自定义主题（内置主题不被覆盖）。
- [x] 解析 / 书签 / JSON / 工具页铺开同一套 token、面板与移动端弹层。
- [x] 全局快捷主题入口（非设置页悬浮按钮）。
- [x] 自定义主题实时预览、复制 / 粘贴代码、暖砂纸 / 青柠夜 / 像素内置主题。
- [x] 设置页列表行、全站字号 token、统一空 / 加载 / 错误状态。
- [x] 主题变量扩展到 37 个（阴影、状态色、焦点圈、遮罩、圆角分级、字距、间距密度、字体关键字），含区间 / 枚举校验与自动 `color-scheme`。
- [x] 质感与排版变量：背景渐变、毛玻璃、导航底色、动效倍数、描边粗细、字重、行高倍数、图标线宽。
- [x] 间距统一走 `--density`，默认 1 时像素不变。
- [x] 浅色 / 深色 / 内置主题包 / 全量自定义主题截图基线回归（11 种主题 × 5 个页面）。
- [x] 主题包契约 `ThemePack`：内置 / 已安装 / 自建主题统一成包，`mode: 'pack'` 单一路径渲染。
- [x] 已安装主题包存 IndexedDB（可放字体、预览图），`toolbox:appearance` 只留轻量字段，v1 数据自动迁移并留备份。
- [x] `.tooltheme`（zip）安装 / 导出 / 卸载：只认 `theme.json`、`fonts/*.woff2`、`preview.*`、`LICENSE`，拒绝路径穿越与超限体积。
- [x] Android WebView 文件选择器：主题包、书签、JSON 导入都能选文件。
- [x] 中文像素字体主题包：内置 Fusion Pixel 12px（OFL-1.1，589KB woff2），字体随包分发，`--font-family` 支持包内字体名，导出包带字体与授权。
- [x] 高级样式沙箱：白名单类名与外观属性，改得到描边 / 阴影 / 字体 / 渐变，改不了位置、显隐、层级；带样式的主题包可直接安装。
- [x] 主题包管理：体积 / 作者 / 字体 / 授权展示、占用汇总（含字体）、同 ID 覆盖更新需二次确认。
- [x] 全局字体表：字体按族名共享，内置字体不占本机存储，自建主题可直接引用；导出时自动把字体打回 zip。
- [x] 来源与权限拆分：`source` 只表示 builtin / zip / editor，非内置都能就地编辑，内置可「另存为我的主题」。
- [x] 外观设置改版：默认主题 / 自定义主题各自标题行，五个常驻操作按钮（图标 + 文字，不可用置灰），结果走底部悬浮提示；变量与高级样式合并成一段文本编辑。
- [x] 「问 AI」提示词升级：AI 先问 6 个问题（明暗 / 气质 / 主色 / 形状 / 字体 / 精细度），答完再输出一个 ` ```css ` 代码块；整段回复粘贴回来会自动提取代码块。
- [x] 去掉旧的 JSON 主题导入 / 导出，只保留 `.tooltheme`。
- [x] 内置主题扩到 8 套：像素（深 / 浅）、赛博朋克（深 / 浅）、中国风（深 / 浅）都靠底纹、发光 / 硬边投影、字距和字体换掉整站风格。
- [x] `--bg-image` 支持 `repeating-linear-gradient` 叠加（最多 4 层），用来铺像素网格、霓虹网格和宣纸纤维。
- [x] 像素（深）按「低分辨率一致性」重做：纯黑底 + 固定 8 色板、面板角落像素括角、纯色硬投影、终端绿代码区、零圆角与步进动效。
- [x] 背景图案：新增 `--bg-size`，`--bg-image` 放行 conic-gradient，主题可以铺 8px 棋盘格抖动底纹。
- [x] 抖动铺满整站：面板 / 按钮 / 输入框 / 列表行 / 吸顶条 / 导航栏都带底纹；高级样式额外放行 `input` / `textarea` / `select` 元素名，表单控件也能上像素字体。
- [ ] 从链接安装主题包（需要额外的隐私确认与域名白名单）。

### 账号

- [ ] 删除账号与级联清理（`sessions` / `user_data`）。
- 不做找回密码、邮箱验证、端到端加密。

### iOS（随 Flutter 重写交付，SwiftUI 方案暂缓）

- 计划改用 `apps/flutter` 统一交付（Phase 6），复用同一份 parse bundle；native 侧只保留 AVFoundation 合流 / 抽轨。
- 原 SwiftUI + JSC 方案保留在 `apps/ios/AGENTS.md` 作为备选，待 Flutter Phase 5 验收后再决定取舍。

## 8. 关键风险

1. **WebView 版本差异**：ES modules、`ReadableStream`、`AbortSignal.any` 依赖较新的 Chromium WebView；Android 10 以上一般随 Play 商店更新。老设备上要真机兜底验证。
2. **App Store 2.5.2**：parse bundle 必须随包内置，不能运行时下载可执行代码；Android 目前满足。
3. **JNI 原语边界**：HTTP / 下载通过 JS 轮询，参数或类型漂移会表现为「某个平台偶发失败」；固定样本与 `test-local-api.mjs` 是回归门槛。
4. **本地静态服务**：静态资源和媒体由 `StaticServer` 提供，路径或 MIME 错误只影响对应资源；改动后需同时看 `StaticServer`、`NativeHost` 与 `local-api.js`。服务只绑定 `127.0.0.1`。
5. **Cookie 隐私**：平台 Cookie 默认留设备；上云必须显式同意且加密存储。
6. **云端滥用**：解析接口要 Token / 限流；媒体仍然直连。
7. **两套 UI 漂移**：共享核心、不共享页面；用契约测试和 smoke 防回归。
8. **iOS 合流**：AVFoundation 对平台 fMP4 的支持要真机验证；不行再用 LGPL 动态库，不执行二进制。

## 9. 验收标准（整体）

- Web 只直链；`ALLOW_SERVER_DOWNLOAD=0` 时无法调用 `/api/resolve`。
- App 不要求用户填服务地址 / Token，解析与下载在设备本地完成，不启动 Node。
- Android、iOS 只依赖同一份解析 bundle + 平台宿主，不复制适配器。
- 服务端不转发媒体字节。
- `pnpm format:check` / `lint` / `typecheck` / `test` / `build` / `smoke` 通过。
- 文档与目录一致。
