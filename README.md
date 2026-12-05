# my-toolbox

一个自用的单仓项目：PWA 工具箱 + 它依赖的本机解析服务。只在本机运行，服务只监听 `127.0.0.1`。

## 包含什么

| 目录                           | 说明                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| `apps/web`                     | PWA 工具箱：JSON 格式化、书签管理、抖音 / 快手 / B 站视频与音频解析；可安装、离线可用 |
| `apps/services/media-resolver` | 本机解析服务，端口 8787，提供直链解析和完整下载两种接口                               |

视频解析页支持两种模式：**直链下载**只由服务端解析，文件由浏览器直接连平台 CDN，服务器不代理媒体；**完整下载**经本机服务下载，支持 1080P 合流、实况动图、抽音频和文件名模板。云上部署可设 `ALLOW_SERVER_DOWNLOAD=0` 关闭完整下载，只保留直链。

前端说明见 [`apps/web/README.md`](apps/web/README.md)，服务说明见 [`apps/services/README.md`](apps/services/README.md)。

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
pnpm typecheck      # 类型检查
pnpm lint           # ESLint
pnpm format:check   # Prettier 只检查
pnpm build          # 前端构建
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
├── web/                          PWA 工具箱
└── services/
    ├── media-resolver/           抖音 / 快手 / B 站解析服务
    ├── data/                     Token、临时文件、平台凭据（不进 git）
    ├── .tools/                   yt-dlp 等二进制（不进 git）
    └── docs/                     端口分配、服务侧文档
docs/                             文档索引
```

## 说明

- 书签与 JSON 数据只在浏览器里处理，不上传。
- 视频解析由本机服务完成；服务没启动时页面会给出启动命令，其他工具不受影响。
- 下载只做字节流复制，不转码、不二次有损压缩；平台源本身可能是压缩/转码版本。
- 没有配置远程仓库，只做本地提交。

开发约定见 [`AGENTS.md`](AGENTS.md)。
