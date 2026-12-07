# my-toolbox

一个自用的单仓项目：Web 直链 PWA、Android 完整功能 App、共享契约和解析服务。Web 只给直链、不代理媒体；完整下载、任务、历史、Cookie 和文件名模板在 Android App 里，解析在设备本地完成。长期目标与阶段任务见 [`docs/roadmap.md`](docs/roadmap.md)。

## 包含什么

| 目录                           | 说明                                                            |
| ------------------------------ | --------------------------------------------------------------- |
| `apps/web`                     | Web 入口：JSON 格式化、书签管理、视频直链解析；可安装、离线可用 |
| `apps/android/ui`              | Android 完整功能前端：解析、任务、下载、历史、设置              |
| `apps/android`                 | Android 壳：WebView + 本地解析 bundle + ffmpeg，18787 静态服务  |
| `apps/ios`                     | iOS 方案占位；后续 SwiftUI + AVFoundation，不嵌入 Node / ffmpeg |
| `apps/services/media-resolver` | 解析服务，端口 8787，提供直链、计划和完整下载接口               |
| `packages/contract`            | `MediaPlan` JSON Schema 与契约测试                              |
| `packages/media-core`          | 跨 Web / App 的共享类型、错误映射、格式化和解析客户端           |
| `packages/toolbox-core`        | 跨 Web / App 的书签树、回收站、JSON 校验 / 格式化纯函数         |

Web 只做**直链**：服务端解析平台 CDN 地址，文件由浏览器直接下载，服务器不代理媒体。Android App 做**完整下载**：解析、下载、1080P 合流、实况动图、抽音频、历史和文件名模板都在设备本地完成。云上部署可设 `ALLOW_SERVER_DOWNLOAD=0` 关闭完整下载，只保留直链和计划。

服务端 `POST /api/plan` 返回 Web / iOS 共用的 `MediaPlan`（轨道、请求头、合流标记、文件名），只给地址、不代理媒体。契约在 `packages/contract`，客户端调用封装在 `packages/media-core`；Android 在本地解析后使用同一套命名和错误映射。

前端说明见 [`apps/web/README.md`](apps/web/README.md)，App 入口见 [`apps/android/ui/README.md`](apps/android/ui/README.md)，服务说明见 [`apps/services/README.md`](apps/services/README.md)。

## 线上地址

- Web：<https://my-toolbox-dm8.pages.dev>（Cloudflare Pages；`/api/*` 由 Pages Worker 同源转发到 Render）
- 解析服务：<https://my-toolbox-resolver.onrender.com>（Render Free，只给地址、不代理媒体）

Web 端 B 站匿名最高 720p；B 站 1080P 合流、抽音频、实况动图在 Android App 里完成。

云端服务可选开启账号（邀请码注册）：Web 用 Cookie 登录并同步书签，Android App 用 Bearer 登录并同步平台 Cookie；本机 / App 本地模式不需要登录。细节见 [`docs/accounts-sync.md`](docs/accounts-sync.md)。

## 快速开始

```bash
pnpm install

# 终端 1：解析服务
pnpm start:api

# 终端 2：前端开发服务器
pnpm dev:web
```

首次启动服务会打印 Token，并写入 `apps/services/data/token.txt`。开发服务器会把 `/api` 代理到 `127.0.0.1:8787`，打开 Web 的「视频直链 → 设置」只需填 Token（服务地址保持默认同源）；Android App 会自动注入，不需要手填。

## 常用命令

```bash
pnpm test           # Web + App + 服务端 + 共享包测试
pnpm typecheck      # Web / App / 服务端 / 共享包类型检查
pnpm lint           # ESLint
pnpm format:check   # Prettier 只检查
pnpm build          # 构建 Web + App 两个入口
pnpm build:web      # 只构建 Web
pnpm build:android-ui      # 只构建 App 前端
pnpm smoke          # Web + App 的 Playwright UI 冒烟（需先 build）
pnpm smoke:web      # 只跑 Web
pnpm smoke:android-ui      # 只跑 App
```

本机网络有 IPv6 黑洞，安装依赖卡住时用：

```bash
NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection" \
  pnpm install --network-concurrency=1
```

## 目录

```text
apps/
├── web/                          Web 入口：直链 + JSON / 书签工具
├── android/ui/                   Android 完整功能前端
├── android/                      Android 壳：WebView + 本地解析 bundle
├── ios/                          iOS 方案占位
└── services/
    ├── media-resolver/           抖音 / 快手 / B 站解析服务
    ├── data/                     Token、临时文件、平台凭据（不进 git）
    ├── .tools/                   yt-dlp 等二进制（不进 git）
    └── docs/                     端口分配、服务侧文档
packages/
├── contract/                     MediaPlan 契约
├── media-core/                   跨端共享核心
└── toolbox-core/                 书签 / 回收站 / JSON 纯函数
docs/
├── README.md                     文档索引
├── roadmap.md                    长期架构与执行计划
└── accounts-sync.md              账号与数据同步
```

## 说明

- 书签与 JSON 数据默认只在本机浏览器里处理；登录账号后可自愿开启书签同步。
- 视频直链由本机解析服务或线上同源代理的云端服务解析；本机服务没启动时页面会给出启动命令，其他工具不受影响。
- 下载只做字节流复制，不转码、不二次有损压缩；平台源本身可能是压缩/转码版本。
- 远程仓库为 GitHub `ZhouShucheng/my-toolbox`；只在用户明确要求时 push。

开发约定见 [`AGENTS.md`](AGENTS.md)。
