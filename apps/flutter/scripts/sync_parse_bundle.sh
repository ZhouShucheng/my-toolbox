#!/usr/bin/env bash
# 把解析 bundle 从服务端构建产物同步到 Flutter assets。
# 源码只有一份：apps/services/media-resolver/src/parse-entry.ts
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
OUT="$ROOT/apps/flutter/assets/js/parse-bundle.js"

pnpm -C "$ROOT/apps/services/media-resolver" build:parse >/dev/null
cp "$ROOT/apps/services/media-resolver/dist/parse-bundle.js" "$OUT"
echo "已同步 parse bundle：$(wc -c < "$OUT") 字节"