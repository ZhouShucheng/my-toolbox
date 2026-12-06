# AGENTS.md

iOS 客户端占位目录，**尚未创建 Xcode 工程**。不要在这里放 Web 构建产物，也不要把 Node / ffmpeg 二进制打进 App。

## 目标方案

- SwiftUI + URLSession + AVFoundation。
- 解析统一走云端 `/api/plan`，只消费 `MediaPlan`。
- 合流、抽音频、封面用 AVFoundation，不执行外部二进制。
- Cookie 存 Keychain；不写日志、不回传解析服务。
- 媒体直连平台 CDN，服务器不代理媒体字节。

## 开始开发前先做

1. 云端解析服务可用，`/api/plan` 契约稳定。
2. 实测 B 站签名地址是否绑定服务器 IP。
3. 真机验证 AVFoundation 合流。

## 文档

- 阶段计划：`docs/roadmap.md`
- 契约：`packages/contract`
- 平台实现要点：`apps/services/media-resolver/docs/probe-*.md`
