# AGENTS.md

Android App 壳：WebView + 内置 Node 解析服务 + 内置 ffmpeg。加载 `apps/android/ui/dist`。

## 结构

```text
app/src/main/java/com/mytoolbox/app/
  MainActivity.java      WebView、健康检查、下载 / Blob 保存桥
  NodeService.java       前台服务，启动内置 Node，端口 18787
  NodeRunner.java        JNI bridge
app/src/main/assets/     构建产物（web / server），不进 git
app/src/main/jniLibs/    Node、ffmpeg 二进制，不进 git
cpp/                     JNI bridge 与 Node 的 C++ 源码
scripts/build-apk.sh     aapt2 / d8 / apksigner 手动构建
```

## 运行参数

- 内部端口 `18787`，避免与仓库根的 `8787` 冲突。
- 环境：`APP_MODE=1`、`WEB_DIR=<assets/web>`、`DATA_DIR=<应用数据目录>`、`PORT=18787`、`FFMPEG_PATH=<nativeLibDir>/libffmpeg.so`。
- WebView 打开 `http://127.0.0.1:18787`，通过 `/bootstrap?token=` 注入 Token；用户不手填服务地址。
- Token 写在 App 数据目录的 `token.txt`，`NodeService` 负责生成和读取。

## 构建

```bash
pnpm -C apps/android/ui build

esbuild apps/services/media-resolver/server.ts --bundle --platform=node \
  --format=esm --target=node24 \
  --banner:js="import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" \
  --outfile=apps/android/app/src/main/assets/server/server.mjs

# 目录名仍为 assets/web，内容是 apps/android/ui/dist
cp -R apps/android/ui/dist apps/android/app/src/main/assets/web

apps/android/scripts/build-apk.sh
```

产物：`apps/android/build/my-toolbox.apk`，debug 签名。`build/`、`assets/`、`jniLibs/` 都不进 git。

## 环境

- JDK 17、Android SDK platform 35、build-tools 35.0.0、NDK。
- aarch64 宿主机通过 `qemu-x86_64-static` + `libc6-amd64-cross` 运行 x86_64 的 aapt2 / zipalign。
- 内存有限，构建一次只跑一个；不要并行 Gradle / Chromium。

## 约束

- 只监听 `127.0.0.1`，不暴露局域网。
- 解析在设备本地：内置 Node 运行 `apps/services/media-resolver` 打包出的同一份 JS bundle；P4 计划换成 QuickJS 宿主，见 `docs/roadmap.md`。不要为了体积把解析改走云端，也不要在 Kotlin 里复制一份适配器。
- 不把 Node、ffmpeg 可执行文件打进 iOS；iOS 走 AVFoundation。
- 引导页和 Token 注入只由壳负责，前端不要求用户手填。
- 账号登录 / Cookie 同步由 App 前端直连云端（Bearer + `http://127.0.0.1:18787` CORS）；内置 Node 仍只做媒体解析和下载，不需要 `AUTH_ENABLED`。
- 媒体行下载走 `ToolboxNative.saveUrl(url, fileName)`：原生流式写入 Downloads，直接使用 App 传来的文件名，不经过系统下载管理器。大于 64 MB 也不进内存。
- 媒体下载用独立通知渠道 `toolbox-download` 显示进度；完成后改为「下载完成」并常驻，由用户划掉，失败显示「下载失败」。点击完成通知：视频 / 音频 / 图片优先用 `ACTION_VIEW` 打开播放或查看，构建该 Intent 失败时退回下载目录，其他类型直接打开下载目录；通知上另有「下载目录」动作按钮。所有 PendingIntent 用 FLAG_IMMUTABLE。
- 通知构建失败只记日志并降级为简单通知，不能把已成功保存的文件误报为「下载失败」。
- ZIP 走 `ToolboxNative.saveBase64`；没有桥接时（如浏览器冒烟）才回退到 `<a download>`。
- 系统下载管理器只用于 WebView 自己触发的下载（例如直链 `<a>`）；此时文件名优先取 URL 的 `name` 查询参数，其次解析 `Content-Disposition` 的 `filename*` / `filename`，都要清洗后再用。不要只用 `URLUtil.guessFileName`（本地文件接口没有扩展名，会变成 `file.bin` 或丢掉后缀）。
- 改 WebView 加载目录时同步改构建脚本和 `apps/android/README.md`。

## 文档

- 构建前提与真机安装：`apps/android/README.md`
- 阶段计划：`docs/roadmap.md`
