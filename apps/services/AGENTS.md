# AGENTS.md

面向接手本仓库的 AI agent。这是**本机服务集合**，第一个服务是抖音 / 快手媒体解析（`apps/media-resolver`），配套前端在 `/root/projects/my-app`（PWA 工具箱，纯前端）。

## 维护规则

- 每个服务一个目录：`apps/<name>/`；端口从 `docs/ports.md` 领取，不重复占用。
- 平台相关的解析代码放在服务目录下、以平台命名的子目录里，例如 `apps/media-resolver/douyin/`。加平台不改其他平台目录。
- 文档只在任务收尾更新一次；记录当前状态，不写变更日志。
- 提交前跑：`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test`。
- 只做本地提交；没有配置远程仓库，不要 push。

## 关键规则

- 服务只绑定 `127.0.0.1`；除非用户明确要求并同意加鉴权，不监听局域网。
- `data/` 存 Token、临时文件、会话状态和用户主动提供的平台凭据，`.tools/` 存二进制；两者都不进 git。
- 日志不打印完整分享链接、Cookie 值、Token。
- 下载只做字节流复制：不转码、不二次有损压缩；平台源本身可能是压缩/转码版本。
- 任何外部请求都必须走域名白名单；短链跳转逐跳校验，不允许任意 URL 代理。
- 平台接口只做「拿平台公开给匿名访问的数据」，不绕过登录、付费或 DRM；去水印只使用平台提供的干净源，不做像素处理。
- 实况动图需要用户主动提供本人平台 Cookie 时才调用需签名的官方详情接口；凭据只用于读取该用户可见的公开作品，不进日志、不回传前端。
- 第三方解析 API 只能由用户显式配置并确认隐私风险后作为最后兜底；默认关闭，原始分享链接会离开本机，不能静默启用。
- 测试与真实平台解耦：单元测试用固定 HTML / JSON 样本；真实链接验证单独手工做，不写进常规测试。

## 常用命令

```bash
pnpm install       # 安装依赖
pnpm dev           # 开发模式（自动重启）
pnpm start         # 前台运行 media-resolver
pnpm test          # 单元测试（node --test）
pnpm typecheck     # tsc 类型检查
pnpm lint          # ESLint
pnpm format        # Prettier 写入
pnpm format:check  # Prettier 只检查
```

本机网络有 IPv6 黑洞，安装依赖或访问平台卡住时用：

```bash
NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection" \
  pnpm install --network-concurrency=1
```

## 环境

- 运行在 Android 手机上的 Ubuntu（aarch64），无显示器；Node 24，pnpm 10。
- `ffmpeg` 已通过 apt 安装；`yt-dlp` 装在 `.tools/venv`（目前抖音用不到，留给后续 B 站）。
- 内存有限：任务并发固定为 1，不要并行跑多个下载或 ffmpeg。
- 服务按需启动：OpenCode Mobile 的 Ubuntu 被系统回收后进程会停止，不做开机自启。

## 服务清单

| 服务           | 目录                  | 端口 | 说明                                                      |
| -------------- | --------------------- | ---- | --------------------------------------------------------- |
| media-resolver | `apps/media-resolver` | 8787 | 抖音 / 快手视频与图文解析、下载，供 PWA `/media` 页面调用 |

## 前端对接

- PWA 仓库：`/root/projects/my-app`。
- 接口契约（精简版）会同步到该仓库的 `docs/media.md`；改接口时两边一起改。
- 前端只拿到任务状态和下载链接，不接触平台 Cookie 或临时文件路径。
