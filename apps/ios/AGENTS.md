# AGENTS.md（归档）

`apps/ios` 是**归档占位目录**，没有 Xcode 工程，也不在这里开发。iOS 客户端由 `apps/flutter` 统一交付（Phase 6）：Flutter + 系统 JavaScriptCore 跑同一份 parse bundle，AVFoundation 做合流 / 抽轨。

不要：

- 在这里创建 SwiftUI 工程或放 Web 构建产物
- 把 Node / ffmpeg 二进制打进 iOS 包
- 按旧的 SwiftUI + JSC 方案继续开发

iOS 计划见 [`apps/flutter/docs/plan.md`](../flutter/docs/plan.md) Phase 6；能力矩阵见 [`apps/flutter/docs/capabilities.md`](../flutter/docs/capabilities.md)。
