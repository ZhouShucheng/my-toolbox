# 接口索引

| 服务           | 契约                                                                  |
| -------------- | --------------------------------------------------------------------- |
| media-resolver | [apps/media-resolver/docs/api.md](../apps/media-resolver/docs/api.md) |

所有服务只监听 `127.0.0.1`。除 `/health` 外，`/api/*` 需要 `Authorization: Bearer <token>`；Token 在服务首次启动时生成到 `data/token.txt`。
