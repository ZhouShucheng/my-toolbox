# MediaPlan 契约

解析服务与三个客户端（Web、Android、iOS）之间的唯一数据契约。当前为**占位**，`schema/` 还没有正式文件。

## 约定

- 服务端只返回 JSON 和直链，不转发媒体字节。
- 文件名、`archiveBase` 由服务端生成，客户端不再实现模板。
- 轨道用 `assets[]` 表达：`video` / `audio` / `image`。
- `format`：`progressive` / `dash` / `image` / `live`。
- `fetchUrl` 只对浏览器有意义，原生客户端忽略。
- 签名地址过期时间放 `expiresAt`，客户端据此提示重新解析。

## 目录

```text
schema/      JSON Schema 或 OpenAPI 文件
```

正式 schema 在阶段 P1 落地，见 [`docs/roadmap.md`](../../docs/roadmap.md)。
