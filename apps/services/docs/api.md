# 接口索引

| 服务           | 契约                                                        |
| -------------- | ----------------------------------------------------------- |
| media-resolver | [media-resolver/docs/api.md](../media-resolver/docs/api.md) |

本机运行时所有服务只监听 `127.0.0.1`。除 `/health` 外，本机 `/api/*` 需要 `Authorization: Bearer <token>`，Token 在服务首次启动时生成到 `apps/services/data/token.txt`。云端 `AUTH_ENABLED=1` 时改用会话：Web 走 Cookie、Flutter App 走 Bearer，见 [`docs/accounts-sync.md`](../../../docs/accounts-sync.md)。
