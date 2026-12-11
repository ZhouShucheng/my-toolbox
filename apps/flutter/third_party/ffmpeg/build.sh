#!/usr/bin/env bash
# 交叉编译精简版 ffmpeg（copy-only），产物：jniLibs/<abi>/libffmpeg.so
#
# 本机（arm64）不跑：NDK 的 clang 是 x86_64，只能靠 qemu，编译慢到不可用。
# 统一在 CI（ubuntu x64）构建，按版本号缓存。
#
# 用法：
#   ./build.sh                      # arm64-v8a + armeabi-v7a
#   ./build.sh arm64-v8a            # 只编一个
#   FORCE=1 ./build.sh              # 忽略已有产物
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
VERSION="$(sed -n '1p' "$ROOT/version.txt" | tr -d ' \r\n')"
URL="$(sed -n '2p' "$ROOT/version.txt" | tr -d '\r\n')"
API="${API_LEVEL:-29}"
NDK="${ANDROID_NDK_HOME:-${ANDROID_HOME:-/opt/android-sdk}/ndk/26.1.10909125}"

if [ ! -d "$NDK/toolchains/llvm/prebuilt/linux-x86_64" ]; then
  echo "找不到 NDK：$NDK" >&2
  exit 1
fi

TOOLCHAIN="$NDK/toolchains/llvm/prebuilt/linux-x86_64"
SRC="$ROOT/build/ffmpeg-$VERSION"
OUT="$ROOT/jniLibs"

if [ $# -gt 0 ]; then
  ABIS="$*"
else
  ABIS="arm64-v8a armeabi-v7a"
fi

mkdir -p "$ROOT/build" "$OUT"

if [ ! -d "$SRC" ]; then
  echo "下载 ffmpeg $VERSION"
  curl -4 -L --retry 5 --retry-all-errors --retry-delay 3 -o "$ROOT/build/ffmpeg.tar.xz" "$URL"
  tar -xJf "$ROOT/build/ffmpeg.tar.xz" -C "$ROOT/build"
  rm -f "$ROOT/build/ffmpeg.tar.xz"
fi

for ABI in $ABIS; do
  DEST="$OUT/$ABI/libffmpeg.so"
  if [ -f "$DEST" ] && [ "${FORCE:-0}" != "1" ]; then
    echo "跳过 $ABI（已有产物，FORCE=1 可重建）"
    continue
  fi

  case "$ABI" in
    arm64-v8a)
      ARCH=aarch64
      TRIPLE=aarch64-linux-android
      CPU=armv8-a
      EXTRA_CPU=
      ;;
    armeabi-v7a)
      ARCH=arm
      TRIPLE=armv7a-linux-androideabi
      CPU=armv7-a
      EXTRA_CPU="--enable-neon --enable-thumb"
      ;;
    x86_64)
      ARCH=x86_64
      TRIPLE=x86_64-linux-android
      CPU=x86-64
      EXTRA_CPU=
      ;;
    *)
      echo "不支持的 ABI：$ABI" >&2
      exit 1
      ;;
  esac

  echo "=== 编译 $ABI（API $API） ==="
  cd "$SRC"
  make distclean >/dev/null 2>&1 || true

  # shellcheck disable=SC2046
  ./configure \
    $(grep -v '^#' "$ROOT/configure.args" | grep -v '^$') \
    --target-os=android \
    --arch="$ARCH" \
    --cpu="$CPU" \
    $EXTRA_CPU \
    --enable-cross-compile \
    --cc="$TOOLCHAIN/bin/${TRIPLE}${API}-clang" \
    --cxx="$TOOLCHAIN/bin/${TRIPLE}${API}-clang++" \
    --ar="$TOOLCHAIN/bin/llvm-ar" \
    --ranlib="$TOOLCHAIN/bin/llvm-ranlib" \
    --nm="$TOOLCHAIN/bin/llvm-nm" \
    --strip="$TOOLCHAIN/bin/llvm-strip" \
    --sysroot="$TOOLCHAIN/sysroot" \
    --extra-cflags="-Os -fPIC -DANDROID" \
    --extra-ldflags="-Wl,-z,max-page-size=16384"

  make -j"$(nproc)"
  mkdir -p "$OUT/$ABI"
  cp ffmpeg "$DEST"
  "$TOOLCHAIN/bin/llvm-strip" --strip-all "$DEST"
  ls -lh "$DEST"
done

echo "完成："
du -h "$OUT"/*/libffmpeg.so 2>/dev/null || true