# Android 端

Android 端是「工具箱」的完整功能 App：WebView 加载 App 专用前端（`apps/android/ui/dist`），内置 Node.js 服务运行解析、下载、合流和抽音频。解析在设备本地完成，链接不出手机；云端只负责账号与同步。

## 结构

```text
app/src/main/java/com/mytoolbox/app/
  MainActivity.java      WebView、启动服务、下载交给系统
  NodeService.java       前台服务，启动内置 Node
  NodeRunner.java        JNI bridge
app/src/main/assets/     构建产物（web / server）
app/src/main/jniLibs/    Node、ffmpeg 二进制（构建时放入）
cpp/                     JNI bridge 与 Node 的 C++ 源码
scripts/build-apk.sh    手动构建 APK
```

## 构建前提

- JDK 17
- Android SDK：platform 35、build-tools 35.0.0
- Node.js 24（构建前端与服务 bundle）
- NDK / NDK for Android（编译 JNI bridge）

## 构建步骤

```bash
# 1. 构建 App 前端
pnpm -C apps/android/ui build

# 2. 打包解析服务
esbuild apps/services/media-resolver/server.ts --bundle --platform=node \
  --format=esm --target=node24 \
  --banner:js="import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" \
  --outfile=apps/android/app/src/main/assets/server/server.mjs

# 3. 复制前端产物（目录名仍为 assets/web）
cp -R apps/android/ui/dist apps/android/app/src/main/assets/web

# 4. 放入 Node / ffmpeg 二进制
#    app/src/main/jniLibs/arm64-v8a/libnode.so
#    app/src/main/jniLibs/arm64-v8a/libnode_bridge.so
#    app/src/main/jniLibs/arm64-v8a/libc++_shared.so
#    app/src/main/jniLibs/arm64-v8a/libffmpeg.so
#    app/src/main/jniLibs/arm64-v8a/libffprobe.so

# 5. 编译、打包、签名
apps/android/scripts/build-apk.sh
```

产物：`apps/android/build/my-toolbox.apk`，debug 签名，可直接安装。

## 运行方式

App 首次启动会：

1. 生成访问 Token；
2. 启动前台服务，在 `127.0.0.1:18787` 跑内置 Node；
3. 用 WebView 打开 `http://127.0.0.1:18787`，并通过 `/bootstrap?token=` 注入 Token。

用户不接触终端，也不需要单独安装解析服务。

## 已知边界

- 只支持 Android 10+（minSdk 29）。
- 内置 Node 与 ffmpeg 会占约 150 MB 安装空间；当前 APK 约 42 MB。
- 后续会换成 QuickJS 宿主并移除 Node，计划见 `docs/roadmap.md` 的 P4。
- 真机首次启动需要允许「安装未知来源应用」和通知权限。
