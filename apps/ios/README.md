# iOS 端（未开始）

iOS 原生客户端的占位目录。当前没有可运行的工程，只有方案记录。

## 方向

- SwiftUI 界面，URLSession 做网络。
- 解析在设备本地：JavaScriptCore（系统框架，不增加体积）+ URLSession 宿主，跑与 Android / 云端相同的 parse bundle；不在 Swift 里复制平台适配器。
- 云端 `/api/plan` 只作为可选兜底；启用前必须让用户明确知道分享链接会离开设备。
- 用 AVFoundation（AVAssetExportSession / AVAssetWriter）完成 DASH 合流与音频抽取，不嵌入 Node、ffmpeg 或其他可执行文件。
- Cookie 存 Keychain，只用于读取用户本人可见的公开内容。
- 媒体由设备直连平台 CDN，解析服务器不转发媒体字节。

## 前置条件

1. 共享 parse bundle 不依赖 Node 专有 API，能在 JSC 上跑通固定样本。
2. 云端解析服务可访问，`/api/plan` 可作为兜底。
3. 真机验证 AVFoundation 对平台 fMP4 / DASH 的合流能力。

阶段与验收见 [`docs/roadmap.md`](../../docs/roadmap.md)。
