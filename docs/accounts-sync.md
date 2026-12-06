# 账号与数据同步（规划）

- 状态：**计划，尚未实现**
- 目标：支持小规模多用户注册登录；Web 与 Android 共用账号；同步**书签**和**平台 Cookie**；继续跑在免费额度上。
- 相关：[roadmap.md](roadmap.md)、[../apps/services/media-resolver/docs/deploy.md](../apps/services/media-resolver/docs/deploy.md)、[../packages/media-core/README.md](../packages/media-core/README.md)

## 当前进度

- **后端**：账号与同步接口已实现，`file:` 数据库单测覆盖注册、登录、会话、邀请码、书签、加密 Cookie、冲突与超大请求。
- **Web**：`_worker.js` 同源代理与账号弹窗已上线构建；`AUTH_ENABLED` 关闭时登录按钮自动隐藏。
- **待办**：创建 Turso 库并在 Render 开启 `AUTH_ENABLED`；App 登录与同步 UI；书签同步的界面开关与冲突提示。

## 1. 已确认的决策

1. **注册用邀请码**，不开放公开注册；邀请码通过环境变量配置，数量少、可撤销。
2. **Cookie 先在服务端加密存储**，不做端到端加密；密钥由服务端持有，后面要升级再说。
3. **没有域名**，Web 与解析服务跨站；Web 登录态改走 Cloudflare 同源代理，Android 用 Bearer。
4. 数据库用**外部免费托管**（Turso），不放 Render 临时磁盘。
5. **本机模式保持无登录**：`APP_MODE` / `127.0.0.1` 继续用 `/bootstrap` 注入 Token；只有云端启用账号。
6. 不拆网关和 BFF，继续单体 Fastify；账号和同步作为内部模块。

## 2. 现状与差距

| 现状                                      | 加入账号 / 同步后的问题                         |
| ----------------------------------------- | ----------------------------------------------- |
| 只有一把共享 `RESOLVER_TOKEN`             | 无法区分用户，任何拿到 Token 的人都能调全部接口 |
| 无数据库，任务队列 / 缓存只在内存         | 用户、会话、书签、Cookie 必须持久化             |
| Render 免费磁盘是临时的                   | 不能把 SQLite 放在服务本机，重启即丢            |
| Web 在 `pages.dev`，API 在 `onrender.com` | 跨站 Cookie 被浏览器限制，不能直接用于登录      |
| App 页面在 `127.0.0.1:18787`              | 调云端属于跨站，Cookie 不可用，需要 Bearer      |
| 平台 Cookie 只存在本机                    | 多设备要同步，必须上传并加密                    |

## 3. 目标架构

```text
Web PWA（Cloudflare Pages）
  /api/*  ──► Cloudflare Worker 同源代理 ──► Render Fastify
                                              ├─ auth   账号 / 会话
  Android（WebView）
  /api/*  ───────────────────────────────────►├─ sync   书签 / Cookie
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
- Android 仍走 Bearer，Render 需要把 `http://127.0.0.1:18787` 加进 CORS 白名单。

## 4. 身份与会话

### 注册与密码

- `POST /api/auth/register`：`email` + `password` + `inviteCode`。
- 邀请码从环境变量读取（`INVITE_CODES=a,b,c`），使用后写库标记，不能复用。
- 密码规则：至少 8 位；用 Node 内置 `crypto.scrypt`（N=2^15, r=8, p=1）哈希，存储 `salt:hash`，不引原生依赖。
- 邮箱不验证（开发阶段），仅做格式检查与唯一性约束。

### 会话

- 登录成功生成 32 字节随机 Token，库里只存 SHA-256 摘要。
- 有效期 30 天（`SESSION_TTL_DAYS`），每次使用可滑动续期。
- Web：响应写 `sid` Cookie。
  - 属性：`HttpOnly; Secure; SameSite=Lax; Path=/`，不设 `Domain`（由 pages.dev 自己持有）。
- App：同一个 Token 作为 `Authorization: Bearer` 返回。
- 服务端鉴权同时接受 Cookie 和 Bearer，都解析到同一会话。

### 双模式

| 模式                 | 触发                                 | 鉴权                               |
| -------------------- | ------------------------------------ | ---------------------------------- |
| 本机 / App 内置 Node | `APP_MODE=1` 或未开启 `AUTH_ENABLED` | 现有 `/bootstrap` 注入的本地 Token |
| 云端                 | `AUTH_ENABLED=1`                     | Cookie（Web）或 Bearer（App）      |

云端开启后，`RESOLVER_TOKEN` 只保留给机器调用（例如本机服务），不再发给普通 App。

## 5. 数据存储

### 选型

Turso（libSQL），主区域选 Singapore，与 Render 同区。免费 9 GB，HTTP 协议不担心休眠和连接池。

### 表结构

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

任务队列与解析缓存仍然留在内存：任务本来就是短生命周期，重启后重来即可。

## 6. 同步协议

### 书签：整份文档 + 版本号

数据量小（几十到几百条，通常 < 200 KB），不做记录级合并。

```text
GET /api/sync/bookmarks            → { rev, data, updatedAt }
PUT /api/sync/bookmarks            → { baseRev, data }
   baseRev 等于服务端 rev：写入，rev + 1
   baseRev 落后：409，返回服务端当前副本
```

- 客户端仍以 localStorage 为主数据源，改动后防抖（约 1.5 秒）推送。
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

## 7. 接口清单

| 接口                                                   | 方法               | 鉴权                     | 客户端    |
| ------------------------------------------------------ | ------------------ | ------------------------ | --------- |
| `/api/auth/register`                                   | POST               | 邀请码                   | Web / App |
| `/api/auth/login`                                      | POST               | 无                       | Web / App |
| `/api/auth/logout`                                     | POST               | 会话                     | Web / App |
| `/api/auth/me`                                         | GET                | 会话                     | Web / App |
| `/api/sync/bookmarks`                                  | GET / PUT          | 会话                     | Web       |
| `/api/sync/credentials`                                | GET / PUT / DELETE | 会话                     | 仅 App    |
| `/api/direct` `/api/plan` `/api/resolve` `/api/jobs/*` | 现有               | 会话（云端）或本地 Token | Web / App |

错误码沿用现有 `AppError`，新增：

- `UNAUTHORIZED`（未登录 / 会话过期）
- `INVITE_INVALID`
- `EMAIL_TAKEN`
- `SYNC_CONFLICT`（附服务端 `rev` 与副本）
- `PAYLOAD_TOO_LARGE`

## 8. 环境变量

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

## 9. 安全与隐私

- 登录接口单独限流（例如每 IP 每分钟 10 次），避免爆破。
- 代理后限流不能再用 TCP 对端地址：优先 `CF-Connecting-IP`（由 Worker 写入），其次 `X-Forwarded-For`，两者都缺失才回落到连接地址。
- Cookie 会话的写接口校验 `Origin` 是否为 Web 域名，配合 `SameSite=Lax` 防 CSRF；Bearer 请求不需要。
- Cookie 同步必须显式开启，删除云端副本的入口要明显。
- 删除账号时级联删除 `sessions`、`user_data`。
- 备份：先用 Turso 自带能力；需要定时导出时再加到 Cloudflare R2。

## 10. 分阶段实施

### 第一期：账号骨架（云端）

- `src/db.ts`：Turso 客户端 + 启动时建表（幂等）。
- `src/auth/`：`users.ts`、`sessions.ts`、`invites.ts`、`password.ts`、`middleware.ts`。
- `src/app.ts`：挂 `/api/auth/*`；云端模式下给现有 `/api/*` 加会话校验。
- `apps/web/public/_worker.js`：增加 `/api/*` 同源代理与 `Set-Cookie` 透传。
- `apps/web`：登录 / 注册页或设置弹窗，状态条显示当前账号。
- `apps/android/ui`：登录入口 + Bearer 保存；本机模式不显示登录。
- 验收：Web 刷新保持登录；App 重启保持登录；本机模式完全不受影响。

### 第二期：书签同步

- `src/sync/bookmarks.ts`：GET / PUT、版本冲突。
- Web 设置里加“同步书签”开关（默认关）；改动后防抖推送；冲突弹窗。
- 验收：两台设备修改书签，后写覆盖；冲突提示可手动选择。

### 第三期：Cookie 同步（仅 App）

- `src/sync/crypto.ts`：AES-256-GCM 加解密。
- `src/sync/credentials.ts`：GET / PUT / DELETE，Web 拒绝。
- App 设置里加开关与“删除云端副本”。
- 验收：A 手机保存 B 站 Cookie，B 手机登录后可解析 1080P；关闭同步后云端副本被删除。

## 11. 已知风险

1. **Worker 免费额度**：10 万请求/天，个人使用远低于上限；代理会增加几十毫秒延迟。
2. **`Set-Cookie` 透传**：必须用 `getSetCookie()` 处理多条，否则登录状态会丢。
3. **App 跨站**：`127.0.0.1:18787` 必须进 CORS 白名单；Cookie 方案对 App 不适用。
4. **Turso 冷启动 / 网络**：跨区访问有延迟，放在 Singapore；如果明显变慢，再评估换区或换 Neon。
5. **服务端可解密 Cookie**：这是本期接受的取舍；以后需要更强隔离再做端到端加密（客户端持钥）。
6. **没有域名**：暂时依赖 Worker 同源代理；有域名后可以改成 `www` + `api` 同站，减少一层转发。
7. **Render 休眠**：登录和同步同样受冷启动影响，已接受。

## 12. 明确不做

- 不拆 API Gateway、不拆 BFF、不做微服务。
- 不做邮箱验证、找回密码、第三方登录（开发阶段）。
- 不做 CRDT、不做字段级同步。
- 不做端到端加密（留到以后）。
- 不把媒体字节或任务数据同步到云端。
