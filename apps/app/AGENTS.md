# AGENTS.md

App 专用前端入口。Android 的完整功能界面；Web 只做直链，不要把这些页面搬回 `apps/web`。

## 当前状态

- 单页 `src/views/MediaView.vue`：解析、任务事件流、完整结果、下载、历史、设置、Cookie、第三方兜底、文件名模板。
- `src/stores/resolver.ts` 保存 baseUrl / Token / 画质 / 模板；baseUrl 与 Token 由 Android `/bootstrap` 注入。
- 共享类型和格式化来自 `@my-toolbox/media-core`；`src/utils/media.ts` 只是重导出。
- 已有单元测试 `scripts/test-media.mjs`、UI 冒烟 `scripts/smoke.mjs`。

## 约束

- 类型、错误映射、格式化从 `packages/media-core` 取；新增解析接口优先放共享客户端。
- 当前页面通过统一的 `apiFetch` 调服务；不要再散落裸 `fetch`，P3 会把任务接口收敛到 `packages/media-core`。
- 不放平台解析适配器；解析只在 `apps/services/media-resolver`。
- 不复制 `apps/web/src/views`；需要的通用逻辑先放 `packages/media-core`。
- 用户输入只通过 `{{ }}` 渲染，禁止 `v-html`。
- 新增依赖前确认必要性；不要引入 UI 组件库，图标优先 lucide，其次内联 SVG。
- `vite.config.ts` 的 `base` 保持相对路径，Android WebView 按目录加载。
- 数据只存本机；所有 localStorage / 文件读写包 `try/catch`。
- App 不要求用户手填服务地址或 Token；壳通过 `/bootstrap` 注入。设置里只保留画质、历史、Cookie、第三方和文件名模板。
- 下载链接直接交给系统 / WebView；Blob 保存走 `window.ToolboxNative.saveBase64`，不要新增服务器中转路由。

## 常用命令

```bash
pnpm -C apps/app dev
pnpm -C apps/app build
pnpm -C apps/app test
pnpm -C apps/app smoke
pnpm -C apps/app type-check
pnpm -C apps/app lint
```

## 拆分边界

- `apps/web`：直链解析 + App 下载入口，不含完整模式。
- `apps/app`：完整功能，加载共享核心。
- Android 构建复制 `apps/app/dist` 到 `assets/web`。
- iOS 用原生 SwiftUI，不加载本目录页面。
