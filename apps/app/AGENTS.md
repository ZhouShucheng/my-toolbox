# AGENTS.md

App 专用前端入口。Android / iOS 的完整功能界面；Web 只做直链，不要把这些页面搬回 `apps/web`。

## 当前状态

最小 Vite + Vue 骨架。已建好构建、类型检查和 ESLint；媒体解析、任务、历史等功能尚未接入。

## 约束

- 只依赖 `packages/media-core` 的公共接口；不要直接拼 `/api/resolve`、`/api/direct`、`/api/plan`。
- 不放平台解析适配器；解析只在 `apps/services/media-resolver`。
- 不复制 `apps/web/src/views`；需要的通用逻辑先放 `packages/media-core`。
- 用户输入只通过 `{{ }}` 渲染，禁止 `v-html`。
- 新增依赖前确认必要性；不要引入 UI 组件库，图标优先 lucide，其次内联 SVG。
- `vite.config.ts` 的 `base` 保持相对路径，Android WebView 和 iOS 容器都按文件目录加载。
- 数据只存本机；所有 localStorage / 文件读写包 `try/catch`。

## 常用命令

```bash
pnpm -C apps/app dev
pnpm -C apps/app build
pnpm -C apps/app type-check
pnpm -C apps/app lint
```

## 拆分目标

- `apps/web`：直链解析 + App 下载入口，不含完整模式。
- `apps/app`：完整功能，加载共享核心。
- Android 构建从 `apps/web/dist` 改为 `apps/app/dist`。
