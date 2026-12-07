# Android 端

Android 端是「工具箱」的完整功能 App：WebView 加载 App 专用前端（`apps/android/ui/dist`），解析 bundle 也在这个 WebView 里运行。网络、哈希、状态、凭据、文件和 ffmpeg 由 Java 原语提供；下载、合流、抽轨的编排在本地接口层完成。解析与媒体字节都不经过任何服务器，链接不出手机。

## 结构

```text
app/src/main/java/com/mytoolbox/app/
  MainActivity.java      WebView、本地文件保存与通知
  NativeHost.java        HTTP / 下载 / 哈希 / 状态 / 凭据 / ffmpeg 原语
  StaticServer.java      127.0.0.1 上的极简静态资源与本地媒体服务
  MediaService.java      前台服务，只保持进程运行
app/src/main/assets/     构建产物（web：前端 + 解析 bundle）
app/src/main/jniLibs/    ffmpeg / ffprobe / libc++（构建时放入）
web/local-api.js         /api/* 本地接口、任务队列与下载编排
scripts/build-apk.sh     手动构建 APK
```

前端仍从 `http://127.0.0.1:18787` 同源加载：`StaticServer` 只提供前端资源和本地媒体文件，`/api/*` 由 `local-api.js` 在页面里拦截处理。这样账号 / Cookie 同步继续使用已有的 `127.0.0.1:18787` CORS 白名单，也不需要 Node。

## 构建前提

- JDK 17
- Android SDK：platform 35、build-tools 35.0.0
- Node.js 24（构建前端）
- `ffmpeg` / `ffprobe` 的 arm64 可执行文件
- aarch64 宿主机通过 `qemu-x86_64-static` + `libc6-amd64-cross` 运行 aapt2 / zipalign

## 构建步骤

```bash
# 1. 构建解析 bundle（同时产出 ESM 与 IIFE）
pnpm -C apps/services/media-resolver build:parse

# 2. 构建 App 前端
pnpm -C apps/android/ui build

# 3. 复制前端产物（目录名仍为 assets/web）
cp -R apps/android/ui/dist apps/android/app/src/main/assets/web

# 4. 放入 ffmpeg / ffprobe / libc++ 二进制
#    app/src/main/jniLibs/arm64-v8a/libffmpeg.so
#    app/src/main/jniLibs/arm64-v8a/libffprobe.so
#    app/src/main/jniLibs/arm64-v8a/libc++_shared.so

# 5. 编译、打包、签名（会复制 local-api.js 与 parse-bundle.js）
apps/android/scripts/build-apk.sh
```

产物：`apps/android/build/my-toolbox.apk`，debug 签名，可直接安装。当前 APK 约 3.1 MB（未压缩约 7.9 MB）。

## 运行方式

App 启动后：

1. 启动前台服务保持进程；
2. 启动 `127.0.0.1:18787` 上的 Java 静态服务，加载注入了 `parse-bundle.js` 与 `local-api.js` 的 `index.html`；
3. 解析调用同一 WebView 里的 `ToolboxParse.parseInput`，并通过 `ToolboxHost` 访问网络、凭据和 ffmpeg；
4. 任务完成后，媒体保存在应用私有目录，点击下载时复制到系统 Downloads。

用户不接触终端，也不需要单独安装解析服务。

## 已知边界

- 只支持 Android 10+（minSdk 29）。
- WebView 必须支持 ES modules、`fetch`、`ReadableStream`、`AbortSignal.any`；Android 10 以上随系统 / Play 商店更新的 Chromium WebView 满足。
- 解析仍然需要联网访问平台；本地解析表示不经过我们的服务器，不等于离线可用。
- 下载为单连接流式复制；大文件不进入内存，但没有多连接加速。
- 真机首次启动需要允许通知权限。
