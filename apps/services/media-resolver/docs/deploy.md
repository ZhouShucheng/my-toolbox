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

## 免费方案对比（2026-12）

当前服务是长期运行的 Node / Fastify 进程，不是 Serverless 函数。只开直链模式时不需要 ffmpeg，512 MB 内存足够。

| 方案                        | 免费额度                                           | 是否常驻                             | 门槛 / 注意                                                     |
| --------------------------- | -------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------- |
| Render Free                 | 512 MB / 0.1 CPU，750 实例小时/月，5 GB 出带宽     | 15 分钟无请求后休眠，约 1 分钟冷启动 | 不需要信用卡；最适合先跑通                                      |
| Koyeb Free                  | 1 个 Web Service，512 MB / 0.1 vCPU，100 GB 出带宽 | 1 小时无请求后缩到 0                 | 需要信用卡验证；无月小时上限                                    |
| Oracle Cloud Always Free    | 2 ARM OCPU / 12 GB，10 TB 出带宽，200 GB 存储      | 是                                   | 需要信用卡；Arm 容量可能不足；长期闲置可能被回收                |
| Cloudflare Tunnel           | 免费 HTTPS 隧道                                    | 取决于本机进程                       | 服务仍跑在本机 / 手机，环境被回收就断；只适合临时演示           |
| Cloudflare Workers / Vercel | 免费额度                                           | 按请求运行，非长驻进程               | Fastify 需要改写成 Serverless，B 站解析耗时也可能超时，暂不推荐 |

推荐顺序：

1. **先用 Render Free**：不绑卡、从 GitHub 直接部署，接受冷启动。
2. 愿意绑卡且想要更长常驻，用 **Koyeb Free**。
3. 想要一直在线、以后还想跑 ffmpeg，用 **Oracle Cloud Always Free** 自建小 VM。
4. Cloudflare Tunnel 只用于临时演示，不作为长期方案。

部署到这些平台前需要先补三项：

- `RESOLVER_TOKEN` 环境变量：固定 Token，避免临时磁盘重启后 Token 变化。
- 客户端冷启动超时：Render / Koyeb 休眠后首个请求可能要 30–60 秒，`HttpResolverApi` 需要给 health / direct / resolve 更长超时。
- 固定 B 站凭据：临时磁盘不保留 `credentials.json`，B 站 1080P 用 `BILIBILI_COOKIE` 环境变量。

## Render Free 部署步骤

仓库根已有 `render.yaml` 和 `apps/services/media-resolver/Dockerfile`。

1. 把仓库推到 GitHub。
2. Render Dashboard → **New** → **Blueprint**，选择仓库；或 **New → Web Service → Docker**。
   - Dockerfile：`apps/services/media-resolver/Dockerfile`
   - Docker context：仓库根
   - Plan：Free
   - Health check：`/health`
3. 在环境变量里填：
   - `RESOLVER_TOKEN`：自己生成，例如 `openssl rand -base64 32`
   - `ALLOWED_ORIGINS`：Web 的 HTTPS 域名；还没部署 Web 时先留空或填本地预览地址
   - `DIRECT_PROBE_ORIGIN`：Web 的 HTTPS 域名，用于直链 CORS 探测
   - `BILIBILI_COOKIE`：可选，B 站 1080P 需要含 `SESSDATA`
4. 首次部署完成后访问 `https://<服务名>.onrender.com/health`。
5. Render Free 15 分钟无请求会休眠，下次请求约 1 分钟冷启动；客户端已把默认超时放到 120 秒。
6. 在另一台公网 IP 的机器上跑 `verify-bilibili.mjs` 验证 B 站签名地址。
7. Android / Web 把解析地址改成 `https://<服务名>.onrender.com`，Token 用 `RESOLVER_TOKEN`。

注意：Render 免费实例的磁盘是临时的，`credentials.json` 会丢；B 站 Cookie 用 `BILIBILI_COOKIE` 环境变量，不要依赖文件。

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

仓库已推送到 GitHub `ZhouShucheng/my-toolbox` 的 `main`。

- 本机：`127.0.0.1:8787` 同 IP 验证通过，B 站 1080P DASH 视频 / 音频均返回 206。
- Render Free：`https://my-toolbox-resolver.onrender.com`，`/health` 返回 200，`ALLOW_SERVER_DOWNLOAD=0`。
- Render 上 B 站曾连续返回 `502 RESOLVE_FAILED`（B 站接口 412），原因是机房 IP 缺少浏览器的 `buvid3` / `buvid4` 指纹。`bilibili/api.ts` 现在先取 `/x/frontend/finger/spi` 的匿名指纹并缓存 6 小时，412 时刷新一次重试；改完后跨 IP 连续 5 次 `/api/plan` 均 200，视频 / 音频直链均 206。
- 带 `SESSDATA` 的 Cookie 必须原样发送：B 站把会话绑定在浏览器自己的 `buvid3` 上，混入匿名指纹会让登录态失效并回落到匿名 480p。换上不挂 VPN 时从 `document.cookie` 复制的原文后，云端返回 1920×1080 DASH，连续 4 次 `/api/plan` 均 200，跨 IP 视频 / 音频 206。
- Render 上抖音、快手已验证可用：
  - 抖音：`/api/plan` 正常；云端探测 CDN 可能失败，但会返回播放地址，手机端跟随 302 后返回 206。
  - 快手：视频和音频直链从手机探测均返回 206。
- 结论：Render 免费服务可以承载抖音、快手和 B 站 1080P；B 站 1080P 依赖有效的 `BILIBILI_COOKIE`，Cookie 过期后自动降到匿名 480p。
- 公网 Web 已部署到 Cloudflare Pages：`https://my-toolbox-dm8.pages.dev`。Render 的 `ALLOWED_ORIGINS` 与 `DIRECT_PROBE_ORIGIN` 均为该域名，CORS 预检返回 `access-control-allow-origin`；改环境变量后需要触发一次部署才会生效。

## 账号与同步（`AUTH_ENABLED`）

未开启时行为与本机模式一致；开启需要外部 Turso 数据库：

```text
AUTH_ENABLED=1
TURSO_DATABASE_URL=libsql://...
TURSO_AUTH_TOKEN=...
INVITE_CODES=邀请码1,邀请码2
SYNC_ENCRYPTION_KEY=<openssl rand -base64 32>
TRUST_PROXY=1
LOGIN_RATE_LIMIT_PER_MINUTE=10
```

- 启动时幂等建表（`users` / `sessions` / `invites` / `user_data`），并把邀请码补进库。
- Web 走 Pages Worker 同源代理，会话是 `toolbox_sid` Cookie；App 用 `client: "app"` 登录拿 Bearer。
- 改环境变量后仍要手动触发一次部署才会生效。
- 当前状态：Render 已开启 `AUTH_ENABLED`，数据库为 Turso（Singapore）；邀请码与 `SYNC_ENCRYPTION_KEY` 只放在 Render 环境变量。
- 线上已验证：邀请码注册、Cookie 会话、`/api/auth/me`、书签 PUT / GET 与 409、App Bearer 下的 Cookie 加密存取与删除。
- 开发预览的 `4174` / `5174` 与 App WebView 的 `18787` 都在 `ALLOWED_ORIGINS` 里。
