# AGENTS.md

Android App 壳：WebView + 同进程解析 bundle + 内置 ffmpeg，不再嵌入 Node。加载 `apps/android/ui/dist`。

## 结构

```text
app/src/main/java/com/mytoolbox/app/
  MainActivity.java      WebView、本地文件保存、通知
  NativeHost.java        HTTP / 下载 / 哈希 / 状态 / 凭据 / ffmpeg 的 JS 原语
  StaticServer.java      127.0.0.1 上的静态资源与本地媒体服务
  MediaService.java      前台服务，保持进程运行
app/src/main/assets/     构建产物（web / parse-bundle.js / local-api.js），不进 git
app/src/main/jniLibs/    ffmpeg / ffprobe / libc++ 二进制，不进 git
web/local-api.js         /api/* 本地接口、任务状态与下载编排
scripts/build-apk.sh     aapt2 / d8 / apksigner 手动构建
```

## 运行参数

- 页面源是 `http://127.0.0.1:18787`：`StaticServer` 只提供前端资源、本地媒体与注入脚本的 `index.html`；`/api/*` 由 `local-api.js` 拦截 `fetch`，不经过静态服务。
- 解析 bundle 用 esbuild 输出 IIFE 全局 `ToolboxParse`，与 `local-api.js` 一起注入 `index.html`；不在运行时下载可执行代码。
- 网络请求在 Java 后台线程执行，JS 轮询进度；平台 CDN 字节直接写入应用私有目录，再由用户动作复制到 Downloads。
- 凭据存 `toolbox-native` SharedPreferences；媒体与临时文件在 `filesDir/media`。

## 构建

```bash
pnpm -C apps/services/media-resolver build:parse
pnpm -C apps/android/ui build

# 目录名仍为 assets/web，内容是 apps/android/ui/dist
cp -R apps/android/ui/dist apps/android/app/src/main/assets/web

# 准备好 jniLibs 里的 libffmpeg.so / libffprobe.so / libc++_shared.so
apps/android/scripts/build-apk.sh
```

产物：`apps/android/build/my-toolbox.apk`，debug 签名。`build/`、`assets/`、`jniLibs/` 都不进 git。

## 环境

- JDK 17、Android SDK platform 35、build-tools 35.0.0。
- aarch64 宿主机通过 `qemu-x86_64-static` + `libc6-amd64-cross` 运行 x86_64 的 aapt2 / zipalign。
- 内存有限，构建一次只跑一个；不要并行 Gradle / Chromium。

## 约束

- 只绑定 `127.0.0.1`，不暴露局域网。静态服务只读应用内置资源与 `filesDir/media`，不处理 `/api/*`。
- 解析在设备本地：`apps/services/media-resolver` 打包出的同一份 parse bundle 在 WebView 里运行。不要为了体积把解析改走云端，也不要在 Java 里复制平台适配器。
- 不把 Node、ffmpeg 可执行文件打进 iOS；iOS 走 AVFoundation。
- 前端不要求用户手填服务地址或 Token；`local-api.js` 启动时把解析地址设为页面同源并写入本地占位 Token。
- `<input type="file">`（主题包安装、书签导入、JSON 导入）由 `MainActivity` 的 `onShowFileChooser` + `startActivityForResult` 接住；选完文件用 `FileChooserParams.parseResult` 回给 WebView。不要依赖默认 `WebChromeClient`，它不会打开系统文件选择器。
- 账号登录 / Cookie 同步由 App 前端直连云端（Bearer + `http://127.0.0.1:18787` CORS）；本地接口不处理账号。
- 媒体行下载走 `ToolboxNative.saveUrl(url, fileName)`：`127.0.0.1` 的本地媒体由原生复制到 Downloads，远程直链仍流式写入；大于 64 MB 也不进内存。
- 媒体下载用独立通知渠道 `toolbox-download` 显示进度；完成后改为「下载完成」并常驻，由用户划掉，失败显示「下载失败」。点击完成通知：视频 / 音频 / 图片优先用 `ACTION_VIEW` 打开播放或查看，构建该 Intent 失败时退回下载目录，其他类型直接打开下载目录；通知上另有「下载目录」动作按钮。所有 PendingIntent 用 FLAG_IMMUTABLE。
- 通知构建失败只记日志并降级为简单通知，不能把已成功保存的文件误报为「下载失败」。
- ZIP 走 `ToolboxNative.saveBase64`；没有桥接时（如浏览器冒烟）才回退到 `<a download>`。
- 系统下载管理器只用于 WebView 自己触发的下载（例如直链 `<a>`）；文件名优先取 URL 的 `name` 查询参数，其次解析 `Content-Disposition` 的 `filename*` / `filename`，都要清洗后再用。
- 改静态资源目录、注入脚本或媒体路径时同步改 `scripts/build-apk.sh`、`StaticServer.java`、`NativeHost.java` 与 `local-api.js`。

## 文档

- 构建前提与真机安装：`apps/android/README.md`
- 阶段计划：`docs/roadmap.md`
