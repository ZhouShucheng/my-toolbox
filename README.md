# my-toolbox

一个自用的单仓项目：Web 直链 PWA、App 完整功能前端、Android 壳和解析服务。当前处于「Web / App 拆分」过渡期：Web 仍保留完整模式，App 前端只有骨架。长期目标与阶段任务见 [`docs/roadmap.md`](docs/roadmap.md)。

## 包含什么

| 目录                           | 说明                                                            |
| ------------------------------ | --------------------------------------------------------------- |
| `apps/web`                     | Web 入口：JSON 格式化、书签管理、视频直链解析；可安装、离线可用 |
| `apps/app`                     | App 专用前端入口，完整功能界面；当前为骨架                      |
| `apps/android`                 | Android 壳：WebView + 内置 Node + ffmpeg，内部端口 18787        |
| `apps/ios`                     | iOS 方案占位；后续 SwiftUI + AVFoundation，不嵌入 Node / ffmpeg |
| `apps/services/media-resolver` | 解析服务，端口 8787，提供直链解析和完整下载两种接口             |
| `packages/contract`            | `MediaPlan` 契约占位                                            |
| `packages/media-core`          | 跨 Web / App 的共享类型、错误映射和解析客户端占位               |

视频解析页支持两种模式：**直链下载**只由服务端解析，文件由浏览器直接连平台 CDN，服务器不代理媒体；**完整下载**经本机服务下载，支持 1080P 合流、实况动图、抽音频和文件名模板。云上部署可设 `ALLOW_SERVER_DOWNLOAD=0` 关闭完整下载，只保留直链。拆分完成后，Web 只保留直链，完整功能迁到 `apps/app`。

服务端新增 `POST /api/plan`，返回 Web / App 共用的 `MediaPlan`（轨道、请求头、合流标记、文件名），只给地址、不代理媒体。契约在 `packages/contract`，客户端调用封装在 `packages/media-core`。

前端说明见 [`apps/web/README.md`](apps/web/README.md)，App 入口见 [`apps/app/README.md`](apps/app/README.md)，服务说明见 [`apps/services/README.md`](apps/services/README.md)。

## 快速开始

```bash
pnpm install

# 终端 1：解析服务
pnpm start:api

# 终端 2：前端开发服务器
pnpm dev:web
```

首次启动服务会打印 Token，并写入 `apps/services/data/token.txt`。打开前端「视频解析 → 设置」，填服务地址 `http://127.0.0.1:8787` 和 Token。

## 常用命令

```bash
pnpm test           # 前端 + 服务端单元测试
pnpm typecheck      # Web / App / 服务端 / 共享包类型检查
pnpm lint           # ESLint
pnpm format:check   # Prettier 只检查
pnpm build          # 构建 Web + App 两个入口
pnpm build:web      # 只构建 Web
pnpm build:app      # 只构建 App 前端
pnpm smoke          # Playwright UI 冒烟（需先 build）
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
├── app/                          App 专用前端入口（骨架）
├── android/                      Android 壳：WebView + 内置 Node
├── ios/                          iOS 方案占位
└── services/
    ├── media-resolver/           抖音 / 快手 / B 站解析服务
    ├── data/                     Token、临时文件、平台凭据（不进 git）
    ├── .tools/                   yt-dlp 等二进制（不进 git）
    └── docs/                     端口分配、服务侧文档
packages/
├── contract/                     MediaPlan 契约
└── media-core/                   跨端共享核心
docs/
├── README.md                     文档索引
└── roadmap.md                    长期架构与执行计划
```

## 说明

- 书签与 JSON 数据只在浏览器里处理，不上传。
- 视频解析由本机服务完成；服务没启动时页面会给出启动命令，其他工具不受影响。
- 下载只做字节流复制，不转码、不二次有损压缩；平台源本身可能是压缩/转码版本。
- 没有配置远程仓库，只做本地提交。

开发约定见 [`AGENTS.md`](AGENTS.md)。
