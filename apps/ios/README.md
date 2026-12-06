# iOS 端（未开始）

iOS 原生客户端的占位目录。当前没有可运行的工程，只有方案记录。

## 方向

- SwiftUI 界面，URLSession 请求云端解析服务。
- 只消费 `MediaPlan` 契约；解析逻辑不在 App 内重复实现。
- 用 AVFoundation（AVAssetExportSession / AVAssetWriter）完成 DASH 合流与音频抽取，不嵌入 Node、ffmpeg 或其他可执行文件。
- Cookie 存 Keychain，只用于读取用户本人可见的公开内容。
- 媒体由设备直连平台 CDN，解析服务器不转发媒体字节。

## 前置条件

1. 云端解析服务可访问，并支持 `/api/plan`。
2. 验证 B 站签名地址是否绑定解析服务器 IP；若绑定，B 站相关请求改为客户端本地发起。
3. 真机验证 AVFoundation 对平台 fMP4 / DASH 的合流能力。

阶段与验收见 [`docs/roadmap.md`](../../docs/roadmap.md)。
