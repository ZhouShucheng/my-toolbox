# AGENTS.md

App 专用前端入口。Android 的完整功能界面；Web 只做直链，不要把这些页面搬回 `apps/web`。

## 当前状态

- 单页 `src/views/MediaView.vue`：解析、任务事件流、完整结果、下载、历史、设置、Cookie、第三方兜底、文件名模板、账号与 Cookie 同步。
- `src/stores/resolver.ts` 保存 baseUrl / Token / 画质 / 模板；baseUrl 与 Token 由 Android `/bootstrap` 注入，媒体请求仍走本机。
- `src/stores/auth.ts` 是云端账号：登录时 `client: "app"`，Bearer 存 `toolbox:auth`；`src/stores/credential-sync.ts` 负责加密 Cookie 同步，本机明文本存在 `toolbox:credential-vault`。
- 云端地址在 `src/utils/cloud.ts`，默认 Render，构建时可用 `VITE_CLOUD_BASE_URL` 覆盖；账号和同步请求直连云端，媒体解析仍走本机。
- 共享类型和格式化来自 `@my-toolbox/media-core`；`src/utils/media.ts` 只是重导出。
- 已有单元测试 `scripts/test-media.mjs`、UI 冒烟 `scripts/smoke.mjs`（含账号弹窗）。

## 约束

- 类型、错误映射、格式化、接口客户端都从 `packages/media-core` 取。
- 页面通过 `HttpResolverApi` 调用解析服务，不在 view 里拼 `/api/*` 路径；新增接口先加到共享客户端。
- 不放平台解析适配器；解析只在 `apps/services/media-resolver`。
- 不复制 `apps/web/src/views`；需要的通用逻辑先放 `packages/media-core`。
- 用户输入只通过 `{{ }}` 渲染，禁止 `v-html`。
- 新增依赖前确认必要性；不要引入 UI 组件库，图标优先 lucide，其次内联 SVG。
- `vite.config.ts` 的 `base` 保持相对路径，Android WebView 按目录加载。
- 数据只存本机；所有 localStorage / 文件读写包 `try/catch`。
- App 不要求用户手填服务地址或 Token；壳通过 `/bootstrap` 注入。设置里保留画质、历史、Cookie、第三方、文件名模板和「账号与同步」。
- Cookie 同步只对 App scope 生效；拉取后必须写进本机解析服务的 `/api/credentials`，不要另建解析路径。删除云端副本时必须同时关闭同步开关。
- Cookie 明文只留在本机服务数据和 WebView localStorage；上传走共享客户端 `/api/sync/credentials`，不要发给第三方。
- 下载链接直接交给系统 / WebView；Blob 保存走 `window.ToolboxNative.saveBase64`，不要新增服务器中转路由。

## 常用命令

```bash
pnpm -C apps/android/ui dev
pnpm -C apps/android/ui build
pnpm -C apps/android/ui test
pnpm -C apps/android/ui smoke
pnpm -C apps/android/ui type-check
pnpm -C apps/android/ui lint
```

## 拆分边界

- `apps/web`：直链解析 + App 下载入口，不含完整模式。
- `apps/android/ui`：完整功能，加载共享核心。
- Android 构建复制 `apps/android/ui/dist` 到 `assets/web`。
- iOS 用原生 SwiftUI，不加载本目录页面。
