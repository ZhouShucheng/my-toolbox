# AGENTS.md

共享媒体核心。只放平台无关代码，保持 Web / App 都能直接引用 `src/index.ts`。

## 规则

- 不做平台解析；解析只在 `apps/services/media-resolver`。
- 不引入 Vue、DOM 专属 API 或 Node 专属 API；需要时由调用方注入实现。
- 所有 localStorage 读写由调用方负责，核心只提供纯函数和类型。
- 错误码文案与服务端 `src/errors.ts` 保持一致；新增错误码两边同时改。
- 文件名模板只在服务端实现，核心不复制一份。
- 修改公共导出时同步检查 `apps/web`、`apps/android/ui` 的类型检查。

## 命令

```bash
pnpm -C packages/media-core typecheck
pnpm -C packages/media-core test
```

## 文档

- 契约：`packages/contract`
- 阶段计划：`docs/roadmap.md`
