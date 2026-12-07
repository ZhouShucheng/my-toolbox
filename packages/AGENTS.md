# AGENTS.md

跨前端的共享包。这里只放与平台无关、可被 Web / App 同时消费的代码和契约。

## 包

| 目录            | 说明                                                             |
| --------------- | ---------------------------------------------------------------- |
| `contract/`     | `MediaPlan` JSON Schema / 接口契约，客户端与服务端的唯一事实来源 |
| `media-core/`   | TypeScript 类型、解析客户端接口、错误映射、格式化、历史结构      |
| `toolbox-core/` | 书签树 / 回收站 / JSON 校验与格式化的跨端纯函数                  |

## 边界

- 不放 Vue 组件、页面、路由或样式。
- 不放平台解析适配器、Cookie、Token、下载实现。
- 不放 Node / 浏览器专用 API；需要平台能力时由调用方注入。
- 契约变更必须同时更新服务端 `/api/plan`、`packages/media-core` 和文档。
- 新增包时在根 `pnpm-workspace.yaml` 的 `packages/*` 下自动纳入，不单独列目录。
- 测试与真实平台解耦，使用固定 JSON 样本。

## 常用命令

```bash
pnpm -C packages/media-core typecheck
pnpm -C packages/media-core test
pnpm -C packages/toolbox-core test
```
