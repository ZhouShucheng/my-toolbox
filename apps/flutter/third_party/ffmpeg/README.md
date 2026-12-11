# ffmpeg（Android）

App 里所有与 ffmpeg 相关的东西都收在这个目录：**版本、裁剪配置、构建脚本、产物**。Dart / Kotlin 侧只调用，不关心二进制从哪来。

## 为什么是自己编，不是用现成包

- FFmpegKit 已在 2025 年停止维护并下架发行版
- 公开包通常带全套编解码器，单 ABI 5–6 MB，会顶穿 20 MB 的安装包预算
- 我们只做 **流复制**（`-c copy`），不需要编码器 / 解码器 / 滤镜 / 网络

## 裁剪范围

见 `configure.args`。核心是：

| 能力                    | 是否保留 | 说明                                          |
| ----------------------- | -------- | --------------------------------------------- |
| 合流（视频轨 + 音频轨） | ✅       | `-c copy`                                     |
| 抽音频（无损）          | ✅       | `-vn -c:a copy` → m4a                         |
| 分段拼接                | ✅       | `concat` 解复用器                             |
| 编码 / 转码             | ❌       | 一律禁止，只做字节复制                        |
| 滤镜 / 缩放             | ❌       | 需要时用平台 API                              |
| 网络协议                | ❌       | 媒体先由 Dart 下载到本地                      |
| ffprobe                 | ❌       | 分辨率 / 时长改用 `MediaMetadataRetriever`    |
| 封面抽帧                | ❌       | 改用 `MediaMetadataRetriever`（不需要解码器） |

实测产物（FFmpeg 7.1.1 + NDK 26.1）：**arm64-v8a 1.6 MB，armeabi-v7a 1.1 MB**（旧版整套 5.9 MB）。

## 目录

```text
third_party/ffmpeg/
  version.txt       # 版本 + 下载地址（唯一事实来源）
  configure.args    # configure 开关，一行一个
  build.sh          # 交叉编译，产出 jniLibs/<abi>/libffmpeg.so
  jniLibs/          # 产物，不进 git
    arm64-v8a/libffmpeg.so
    armeabi-v7a/libffmpeg.so
```

Gradle 通过 `jniLibs.srcDirs("../../third_party/ffmpeg/jniLibs")` 直接引用，**不需要复制**。

## 构建

本机（arm64）不跑：NDK 的 clang 是 x86_64，只能靠 qemu，慢到不可用。统一在 CI：

```yaml
# .github/workflows/flutter.yml 的 ffmpeg job
ANDROID_NDK_HOME=$ANDROID_HOME/ndk/26.1.10909125 \
apps/flutter/third_party/ffmpeg/build.sh arm64-v8a armeabi-v7a
```

按 `version.txt` + `configure.args` + `build.sh` 的哈希缓存 `jniLibs/`，改配置才会重编。

## 运行时

- 产物命名为 `libffmpeg.so`，放在 `jniLibs/<abi>/`
- Android 不能从应用数据目录执行二进制；从 `applicationInfo.nativeLibraryDir` 直接 exec（API 29+ 允许）
- 命令由原生层拼装并执行，**不接收任意用户输入作为参数**
- 只处理 `filesDir` 下的临时文件

## 许可

FFmpeg 以 **LGPL-2.1-or-later** 发布（未启用 `--enable-gpl`，不含 GPL 组件）。发布 APK 时需要：

- 在关于页放 LGPL 声明与 FFmpeg 源码地址
- 提供对应版本的源码获取方式（本仓库的 `version.txt` + 构建脚本即可复现）

## 以后加能力

需要 MKV 之外的容器、Opus 音频或字幕时：

1. 在 `configure.args` 增加对应的 `--enable-demuxer=` / `--enable-muxer=` / `--enable-parser=`
2. 更新本文件的裁剪表
3. 推送后 CI 会因配置哈希变化重新编译；看 `apk` job 的体积报告

不要为了单个格式去开 `--enable-decoder`：解码意味着体积和 CPU 都上一个量级，能用平台 API 就用平台 API。
