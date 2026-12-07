# 账号与数据同步

- 状态：已上线。云端 `AUTH_ENABLED=1`，数据库为 Turso（Singapore）。
- 目标：小规模多用户注册登录；Web 与 Android 共用账号；同步**书签**和**平台 Cookie**；继续跑在免费额度上。
- 相关：[roadmap.md](roadmap.md)、[deploy.md](../apps/services/media-resolver/docs/deploy.md)、[media-core](../packages/media-core/README.md)

## 1. 已确认的决策

1. **注册用邀请码**，不开放公开注册；邀请码通过环境变量配置，数量少、可撤销。
2. **Cookie 先在服务端加密存储**，不做端到端加密；密钥由服务端持有。
3. **没有域名**：Web 与解析服务跨站，Web 登录态走 Cloudflare 同源代理；Android 用 Bearer。
4. 数据库用**外部免费托管**（Turso），不放 Render 临时磁盘。
5. **本机模式保持无登录**：`APP_MODE` / `127.0.0.1` 继续用 `/bootstrap` 注入 Token；只有云端启用账号。
6. 不拆网关和 BFF，继续单体 Fastify；账号和同步作为内部模块。

## 2. 架构

```text
Web PWA（Cloudflare Pages）
  /api/*  ──► Cloudflare Worker 同源代理 ──► Render Fastify
                                              ├─ auth   账号 / 会话
  Android（WebView）
  /api/*  ──────────────────────────────────►├─ sync   书签 / Cookie
                                              ├─ media  现有解析核心
                                              └─ adapters 抖音 / 快手 / B 站
                                                    │
                                                    ▼
                                              Turso（libSQL）
媒体字节：设备 ─────────────► 平台 CDN（不经过以上任何一层）
```

- Worker 只转发 `/api/*` 与 `/health`；静态请求继续 `env.ASSETS.fetch`。
- `/api/edge-redirect` 保持在 Worker 本地，不转发。
- 转发保留 `Authorization`、`Cookie`，并把响应里的 `Set-Cookie` 原样透传。
- Web 因此是同源请求：不需要 CORS，Cookie 是第一方。
- Android 走 Bearer，Render 的 CORS 白名单包含 `http://127.0.0.1:18787`。

## 3. 身份与会话

### 注册与密码

- `POST /api/auth/register`：`email` + `password` + `inviteCode`。
- 邀请码从环境变量读取（`INVITE_CODES=a,b,c`），使用后写库标记，不能复用。
- 密码规则：至少 8 位；用 Node 内置 `crypto.scrypt`（N=2^15, r=8, p=1）哈希，存储 `scrypt$N$r$p$<salt>$<key>`，不引原生依赖。
- 邮箱不验证，仅做格式检查与唯一性约束。

### 会话

- 登录成功生成 32 字节随机 Token，库里只存 SHA-256 摘要。
- 有效期 30 天（`SESSION_TTL_DAYS`），过期后需要重新登录，不做滑动续期。
- Web：响应写 `toolbox_sid` Cookie，`HttpOnly; Secure; SameSite=Lax; Path=/`，不设 `Domain`（由 pages.dev 自己持有）。
- App：同一个 Token 作为 `Authorization: Bearer` 返回。
- 服务端鉴权同时接受 Cookie 和 Bearer，都解析到同一会话。

### 双模式

| 模式                 | 触发                                 | 鉴权                          |
| -------------------- | ------------------------------------ | ----------------------------- |
| 本机 / App 内置 Node | `APP_MODE=1` 或未开启 `AUTH_ENABLED` | `/bootstrap` 注入的本地 Token |
| 云端                 | `AUTH_ENABLED=1`                     | Cookie（Web）或 Bearer（App） |

云端开启后，`RESOLVER_TOKEN` 只保留给机器调用（例如本机服务），不再发给普通 App。

## 4. 数据存储

Turso（libSQL），主区域 Singapore，与 Render 同区。免费 9 GB，HTTP 协议不担心休眠和连接池。

```sql
users(
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0
)

sessions(
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  user_agent TEXT,
  scope TEXT NOT NULL DEFAULT 'web',  -- web | app
  created_at INTEGER NOT NULL
)

invites(
  code TEXT PRIMARY KEY,
  used_by TEXT,
  used_at INTEGER
)

user_data(
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,           -- bookmarks | credentials
  payload TEXT NOT NULL,        -- 书签 JSON 或加密后的 Cookie
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind)
)
```

任务队列与解析缓存留在内存：任务本来就是短生命周期，重启后重来即可。

## 5. 同步协议

### 书签：整份文档 + 版本号

数据量小（几十到几百条，通常 < 200 KB），不做记录级合并。

```text
GET /api/sync/bookmarks            → { rev, data, updatedAt }
PUT /api/sync/bookmarks            → { baseRev, data }
   baseRev 等于服务端 rev：写入，rev + 1
   baseRev 落后：409，返回服务端当前副本
```

- 客户端以 localStorage 为主数据源，改动后防抖（约 1.5 秒）推送。
- 409 时提示“另一台设备有更新”，提供“用本机覆盖 / 用云端覆盖”两个按钮。
- 不做 CRDT、不做字段级合并、不需要墓碑。

### 平台 Cookie：加密整份文档，仅 App

- Web 端接口直接 403，Cookie 同步只对 App 开放。
- 服务端用 AES-256-GCM 加密：`iv + ciphertext + tag` 存 `payload`；密钥来自 `SYNC_ENCRYPTION_KEY`（32 字节，base64）。
- 响应返回明文前必须校验会话和用户；日志、错误信息、监控里都不出现 Cookie 值。
- 设置里提供显式开关“允许把平台 Cookie 同步到云端”，默认关闭；关闭时删除云端副本。

### 上限

| 数据   | 上限  | 超限行为                |
| ------ | ----- | ----------------------- |
| 书签   | 1 MB  | `413 PAYLOAD_TOO_LARGE` |
| Cookie | 64 KB | `413 PAYLOAD_TOO_LARGE` |

## 6. 接口清单

| 接口                                                   | 方法               | 鉴权                     | 客户端    |
| ------------------------------------------------------ | ------------------ | ------------------------ | --------- |
| `/api/auth/register`                                   | POST               | 邀请码                   | Web / App |
| `/api/auth/login`                                      | POST               | 无                       | Web / App |
| `/api/auth/logout`                                     | POST               | 会话                     | Web / App |
| `/api/auth/me`                                         | GET                | 会话                     | Web / App |
| `/api/sync/bookmarks`                                  | GET / PUT          | 会话                     | Web / App |
| `/api/sync/credentials`                                | GET / PUT / DELETE | 会话                     | 仅 App    |
| `/api/direct` `/api/plan` `/api/resolve` `/api/jobs/*` | 现有               | 会话（云端）或本地 Token | Web / App |

错误码沿用现有 `AppError`，新增：

- `UNAUTHORIZED`（未登录 / 会话过期）
- `AUTH_DISABLED`（部署未开启账号）
- `INVITE_INVALID`
- `EMAIL_TAKEN`
- `SYNC_CONFLICT`（附服务端 `rev` 与副本）
- `PAYLOAD_TOO_LARGE`

## 7. 环境变量

| 变量                  | 说明                                                     |
| --------------------- | -------------------------------------------------------- |
| `AUTH_ENABLED`        | `1` 开启账号；本机 / App 内置服务保持 0                  |
| `TURSO_DATABASE_URL`  | `libsql://...`                                           |
| `TURSO_AUTH_TOKEN`    | Turso 访问令牌                                           |
| `INVITE_CODES`        | 逗号分隔的邀请码                                         |
| `SESSION_TTL_DAYS`    | 默认 30                                                  |
| `SYNC_ENCRYPTION_KEY` | 32 字节 base64，AES-256-GCM                              |
| `TRUST_PROXY`         | `1` 时信任 `CF-Connecting-IP` / `X-Forwarded-For` 做限流 |
| `ALLOWED_ORIGINS`     | 追加 `http://127.0.0.1:18787`                            |

## 8. 安全与隐私

- 登录接口单独限流（默认每 IP 每分钟 10 次），避免爆破。
- 代理后限流不能再用 TCP 对端地址：优先 `CF-Connecting-IP`（由 Worker 写入），其次 `X-Forwarded-For`，两者都缺失才回落到连接地址。
- Cookie 会话的写接口校验 `Origin` 是否为 Web 域名，配合 `SameSite=Lax` 防 CSRF；Bearer 请求不需要。
- Cookie 同步必须显式开启，删除云端副本的入口要明显。
- 删除账号时要级联删除 `sessions`、`user_data`。
- 备份先用 Turso 自带能力；需要定时导出时再加到 Cloudflare R2。

## 9. 当前实现

**账号**

- `src/db.ts` 启动时幂等建表；`src/auth/` 负责 scrypt 密码、会话 Cookie / Bearer、邀请码和登录限流。
- Web 用 `toolbox_sid` Cookie，登录请求经 Pages Worker 同源转发，`Set-Cookie` 原样透传。
- App 登录带 `client: "app"`，拿到 Bearer 存在 WebView localStorage；换服务地址（`VITE_CLOUD_BASE_URL`）才需要重新登录。

**Web 书签同步**（`apps/web/src/stores/bookmark-sync.ts`）

- 默认关闭。开启时：云端为空直接上传本机；云端已有书签且本机非空，先让用户选择「用云端覆盖本机 / 用本机覆盖云端」。
- 本机每次成功写入 localStorage 后 1.5 秒防抖 PUT；服务端返回 409 就拉取云端版本，弹窗让用户选择，取消可「暂不同步」。
- 版本号、开关和最近同步时间存在 `json-toolbox:bookmark-sync`；退出账号不会删除云端副本。

**App 书签同步**（`apps/android/ui/src/stores/bookmark-sync.ts`）

- 与 Web 使用同一份 `{ version: 1, root }` 文档和 `rev` 乐观锁；App 新增 / 删除 / 排序书签都会在 1.5 秒后上传，Web 改完 App 点「立即同步」即可取回。
- 同步范围是整份书签树，包含文件夹、顺序和添加时间。

**App Cookie 同步**（`apps/android/ui/src/stores/credential-sync.ts`）

- 只对 App scope 开放，服务端 AES-256-GCM 加密后落库；Web 调 `/api/sync/credentials` 返回 403。
- 默认关闭。输入过的 Cookie 明文留在 WebView 的 `toolbox:credential-vault`（与内置服务数据同一信任边界）；开启时先把本机 vault 合并上传（同名平台本机优先），再拉回云端值并写入内置解析服务。
- 删除某个平台凭据会同步删除云端字段；「删除云端副本」会清空云端并关闭同步，本机凭据保留。

## 10. 已知风险

1. **Worker 免费额度**：10 万请求/天，个人使用远低于上限；代理会增加几十毫秒延迟。
2. **`Set-Cookie` 透传**：必须用 `getSetCookie()` 处理多条，否则登录状态会丢。
3. **App 跨站**：`127.0.0.1:18787` 必须进 CORS 白名单；开发预览用 `4174` / `5174` 也已加入。Cookie 方案对 App 不适用。
4. **Turso 冷启动 / 网络**：跨区访问有延迟，放在 Singapore。
5. **服务端可解密 Cookie**：本期接受的取舍；以后需要更强隔离再做端到端加密（客户端持钥）。
6. **没有域名**：暂时依赖 Worker 同源代理；有域名后可以改成 `www` + `api` 同站，减少一层转发。
7. **Render 休眠**：登录和同步同样受冷启动影响，已接受。

## 11. 待做与不做

**待做**

- 删除账号与级联清理。

**明确不做**

- 不拆 API Gateway、不拆 BFF、不做微服务。
- 不做邮箱验证、找回密码、第三方登录。
- 不做 CRDT、不做字段级同步。
- 不做端到端加密（留到以后）。
- 不把媒体字节或任务数据同步到云端。
