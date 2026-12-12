# 错误码与用户动作

> **历史参考，不是当前规则**：本文记录旧实现的事实，只用于迁移 / 对齐。Flutter 现役实现以 `AGENTS.md` 和 `docs/plan.md` 为准，**不使用 WebView**。

服务端与共享客户端**仍然保留**，直接以代码为准：

- 错误码与动作：`apps/services/media-resolver/src/errors.ts`
- 前端映射：`packages/media-core/src/media.ts`（`ErrorAction`）

Dart 侧按同样的字段建模（`MediaFailure`），UI 只认 `action`，不解析文案。

| action                   | UI 行为                  |
| ------------------------ | ------------------------ |
| `open-settings`          | 打开解析设置             |
| `open-cookie-settings`   | 打开平台 Cookie 设置     |
| `open-quality-settings`  | 打开画质设置             |
| `open-template-settings` | 打开文件名模板设置       |
| `retry`                  | 显示「重试」             |
| `start-service`          | 本机服务未启动时提示启动 |
| `none`                   | 只显示错误文本           |

错误码分组（与旧实现一致）：

| 类别        | 码                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------ |
| 输入        | `INVALID_URL`、`UNSUPPORTED_PLATFORM`、`BAD_REQUEST`                                                   |
| 解析        | `SHORTLINK_FAILED`、`RESOLVE_FAILED`、`NO_MEDIA`、`TTWID_FAILED`、`TIMEOUT`                            |
| 质量 / 模板 | `QUALITY_NOT_AVAILABLE`、`INVALID_TEMPLATE`                                                            |
| 下载        | `DOWNLOAD_FAILED`、`URL_EXPIRED`、`RATE_LIMITED`、`FFMPEG_FAILED`、`DISK_FULL`、`TOO_LARGE`            |
| 任务        | `BUSY`、`CANCELED`、`NOT_READY`、`NOT_FOUND`                                                           |
| 账号 / 同步 | `UNAUTHORIZED`、`AUTH_DISABLED`、`EMAIL_TAKEN`、`INVITE_INVALID`、`SYNC_CONFLICT`、`PAYLOAD_TOO_LARGE` |
| 部署        | `SERVER_DOWNLOAD_DISABLED`                                                                             |
| 其他        | `INTERNAL`                                                                                             |
