# 云端部署说明

解析服务默认只绑定 `127.0.0.1`。云端部署需要用户明确同意把 `HOST` 改成 `0.0.0.0`，并且必须通过反向代理提供 TLS；不要在未鉴权时监听公网。

## 直链模式环境变量

```bash
HOST=0.0.0.0                 # 仅云端且已确认鉴权 / TLS 时使用
PORT=8787
ALLOW_SERVER_DOWNLOAD=0      # 关闭 /api/resolve 和 /api/jobs/*，服务器零媒体流量
ALLOWED_ORIGINS=https://web.example.com
RATE_LIMIT_PER_MINUTE=60     # 每 IP 每分钟请求数，0 表示关闭
DATA_DIR=/srv/my-toolbox/data
DIRECT_TIMEOUT_MS=45000
```

`ALLOW_SERVER_DOWNLOAD=0` 时仍可用：

- `POST /api/direct`：Web 直链
- `POST /api/plan`：App / iOS 共用的 `MediaPlan`
- `/health`、`/api/config`

被关闭：

- `POST /api/resolve`
- `/api/jobs/*`（包括文件下载）

## Token

首次启动会在 `$DATA_DIR/token.txt` 生成 Token（权限 600）。所有 `/api/*` 都需要 `Authorization: Bearer <token>`；`/health` 不需要。不要把 Token 提交到 git 或写进前端仓库。

Web 在「视频直链 → 设置」里手填 Token；Android App 由 `/bootstrap?token=` 自动注入；iOS 存 Keychain。

## CORS

只放行实际使用的 Web 域名：

```bash
ALLOWED_ORIGINS=https://web.example.com,https://www.example.com
```

不要填 `*`。

## 反向代理

- 必须 HTTPS（PWA Service Worker 和浏览器安全策略要求）。
- 只反代 `/api/*` 和 `/health`，不要开放 `DATA_DIR`。
- 限制请求体大小、连接数和超时。
- 日志不要打印完整分享链接、Cookie、Token。

## 限流

`RATE_LIMIT_PER_MINUTE` 是按请求 IP 的内存固定窗口计数；默认 0（关闭），云端建议 30–60。超过返回 `429 RATE_LIMITED`。多实例部署时需要在代理层做统一限流。

## B 站 1080P 风险验证

B 站签名地址可能绑定发起解析的服务器 IP。部署后在**另一台公网 IP 的机器**上执行：

```bash
RESOLVER_BASE=https://resolver.example.com \
RESOLVER_TOKEN=xxx \
node apps/services/media-resolver/scripts/verify-bilibili.mjs \
  --url 'https://www.bilibili.com/video/BVxxxxxxxx'
```

脚本会调用 `/api/plan`，再逐条 Range 探测返回的 CDN 地址：

- 全部 `可下载`：签名地址不绑 IP。
- 出现 403：可能绑定解析服务器 IP。此时 B 站 1080P 改为客户端本地请求（App 完整模式已是本地解析），云端 `/api/plan` 对 B 站只给匿名 720p。

> 在与解析服务同一台机器上运行脚本只能验证同 IP 可用，不能排除 IP 绑定。

## 当前状态

仓库已推送到 GitHub `ZhouShucheng/my-toolbox` 的 `main`；`HOST` 仍默认 `127.0.0.1`，当前只在本机运行。

本机同 IP 验证：`https://bili2233.cn/cjOfdPV`（1080P DASH）的视频和音频轨道均返回 `206`，说明本地解析 + 下载正常。跨公网 IP 是否绑定服务器 IP 仍需要云端部署后再跑一次验证脚本。
