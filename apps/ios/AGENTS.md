# AGENTS.md

iOS 客户端占位目录，**尚未创建 Xcode 工程**。不要在这里放 Web 构建产物，也不要把 Node / ffmpeg 二进制打进 App。

> 计划变更：iOS 客户端改由 `apps/flutter` 统一交付（见 `apps/flutter/docs/plan.md` Phase 6）。本目录的 SwiftUI 方案暂缓，待 Flutter Phase 5 验收通过后再决定是否保留。

## 目标方案

- SwiftUI + URLSession + AVFoundation。
- 解析在设备本地：JavaScriptCore 跑共享 parse bundle，网络 / 哈希 / 状态由 Swift 宿主注入；只消费 `MediaPlan`，不复制平台适配器。
- 云端 `/api/plan` 只作为可选兜底，需要用户明确同意链接离开设备。
- 合流、抽音频、封面用 AVFoundation，不执行外部二进制。
- Cookie 存 Keychain；不写日志、不回传解析服务。
- 媒体直连平台 CDN，服务器不代理媒体字节。

## 开始开发前先做

1. 共享 parse bundle 能在 JSC 上跑通固定样本。
2. 云端解析服务可用，`/api/plan` 契约稳定（兜底路径）。
3. 真机验证 AVFoundation 合流。

## 文档

- 阶段计划：`docs/roadmap.md`
- 契约：`packages/contract`
- 平台实现要点：`apps/services/media-resolver/docs/probe-*.md`
