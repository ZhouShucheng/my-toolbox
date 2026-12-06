# AGENTS.md

`MediaPlan` 契约目录。当前只有占位说明，schema 尚未创建。

## 规则

- 契约是服务端与客户端的唯一事实来源；不要在各客户端各写一份字段定义。
- 改字段必须同时改：`schema/`、`packages/media-core` 类型、服务端 `/api/plan`、`apps/web/docs/media.md`、`apps/services/media-resolver/docs/api.md`。
- 兼容优先：新增可选字段，不复用旧字段表达新含义。
- `fetchUrl` 只用于浏览器；原生客户端只读 `url` 和 `headers`。
- 不在契约里放 Cookie、Token、临时文件路径或服务器内部状态。
- 示例数据用固定 JSON 样本，不写真实分享链接。

## 文档

- 接口契约：`apps/services/media-resolver/docs/api.md`
- 阶段计划：`docs/roadmap.md`
