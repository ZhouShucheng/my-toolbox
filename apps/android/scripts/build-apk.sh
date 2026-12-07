#!/usr/bin/env bash
set -e

cd "$(dirname "$0")/.."

ANDROID_SDK="${ANDROID_SDK:-/opt/android-sdk}"
ANDROID_JAR="$ANDROID_SDK/platforms/android-35/android.jar"
BUILD_TOOLS="$ANDROID_SDK/build-tools/35.0.0"
KEYTOOL=/usr/bin/keytool
APKSIGNER="$BUILD_TOOLS/apksigner"
ZIPALIGN="$BUILD_TOOLS/zipalign"
AAPT2="$BUILD_TOOLS/aapt2"
D8="$BUILD_TOOLS/d8"
JAVAC="${JAVAC:-javac}"

QEMU="qemu-x86_64-static -L /usr/x86_64-linux-gnu"
BUILD=build
APP=app/src/main
JNI="$APP/jniLibs/arm64-v8a"

rm -rf "$BUILD"
mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/dex"

# 本地接口与解析 bundle 随 APK 内置，不在运行时下载可执行代码。
if [ ! -f "$APP/assets/web/index.html" ]; then
  echo "缺少 assets/web，请先构建 apps/android/ui 并复制 dist"
  exit 1
fi
mkdir -p "$APP/assets/web"
cp web/local-api.js "$APP/assets/web/local-api.js"
cp ../services/media-resolver/dist/parse-bundle.js "$APP/assets/web/parse-bundle.js"
rm -rf "$APP/assets/server"

echo "== compile resources =="
$QEMU "$AAPT2" compile --dir "$APP/res" -o "$BUILD/res.zip"

echo "== link resources and assets =="
$QEMU "$AAPT2" link \
  -o "$BUILD/base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$APP/AndroidManifest.xml" \
  -R "$BUILD/res.zip" \
  -A "$APP/assets" \
  --java "$BUILD/gen" \
  --auto-add-overlay \
  --min-sdk-version 29 \
  --target-sdk-version 35 \
  --version-code 1 \
  --version-name 1.0

echo "== compile java =="
"$JAVAC" -source 17 -target 17 \
  -classpath "$ANDROID_JAR" \
  -d "$BUILD/classes" \
  $(find "$APP/java" -name '*.java') \
  "$BUILD/gen/com/mytoolbox/app/R.java"

echo "== dex =="
"$D8" --lib "$ANDROID_JAR" --min-api 29 --output "$BUILD/dex" $(find "$BUILD/classes" -name '*.class')

echo "== package =="
cp "$BUILD/base.apk" "$BUILD/unaligned.apk"
python3 - "$BUILD/unaligned.apk" "$BUILD/dex/classes.dex" "$JNI" <<'PY'
import sys, zipfile, os
apk, dex, jni = sys.argv[1], sys.argv[2], sys.argv[3]
with zipfile.ZipFile(apk, 'a', zipfile.ZIP_DEFLATED) as z:
    z.write(dex, 'classes.dex')
    for name in sorted(os.listdir(jni)):
        if not name.endswith('.so'): continue
        if name in ('libnode.so', 'libnode_bridge.so'): continue
        z.write(os.path.join(jni, name), 'lib/arm64-v8a/' + name)
PY

echo "== align =="
$QEMU "$ZIPALIGN" -p -f 4 "$BUILD/unaligned.apk" "$BUILD/aligned.apk"

if [ ! -f debug.keystore ]; then
  echo "== generate debug keystore =="
  "$KEYTOOL" -genkeypair -keystore debug.keystore -storepass android -keypass android \
    -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Android Debug,O=Android,C=US"
fi

echo "== sign =="
"$APKSIGNER" sign --ks debug.keystore --ks-pass pass:android --key-pass pass:android \
  --out "$BUILD/my-toolbox.apk" "$BUILD/aligned.apk"

echo "APK: $(pwd)/$BUILD/my-toolbox.apk"
ls -lh "$BUILD/my-toolbox.apk"