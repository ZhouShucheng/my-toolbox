# AGENTS.md

App 专用前端入口。Android 的完整功能界面；Web 只做直链，不要把这些页面搬回 `apps/web`。

## 当前状态

- 底部四个标签：解析 `/media`、书签 `/bookmarks`、工具 `/tools`、设置 `/settings`；路由在 `src/router/index.ts`。
- `src/views/MediaView.vue`：解析、任务事件流、完整结果、下载、历史、解析设置（画质 / Cookie / 第三方 / 文件名模板）。用 `KeepAlive` 保留当前任务，切换标签不丢结果。
- `src/views/BookmarksView.vue` + `components/BookmarkTrash.vue` + `components/AppDialog.vue`：与 Web 一致的书签导入导出、文件夹、排序、拖动、搜索、回收站和批量操作。
- `src/views/ToolsView.vue` 列出工具；`src/views/JsonView.vue` 是 JSON 格式化 / 压缩 / 校验。
- `src/views/SettingsView.vue`：外观（明暗模式 / 自定义主题）、账号、书签同步、平台 Cookie 同步、解析设置入口；设置项使用 `settings-row` 列表行，样式在 `src/styles/settings.css`。
- `src/stores/appearance.ts` 保存明暗模式与多套自定义主题（`toolbox:appearance`）；内置浅色 / 深色与自定义主题互不影响。自定义主题只接受白名单里的 37 个 CSS 变量（`THEME_TOKENS`），不执行任意 CSS / JS；主题名从代码第一行 `/* 主题名称: ... */` 读取，重名自动加序号。自定义主题和预设会按 `--bg` 亮度自动补 `color-scheme`，原生控件不会串色。变量分四组：调色板、圆角 / 阴影 / 状态色、排版（字号 / 字距 / 字重 / 行高 / 字体关键字）、质感（背景渐变 / 毛玻璃 / 动效倍数 / 间距密度 / 描边粗细 / 图标线宽）。
- `src/components/AppearanceCard.vue` 只展示当前启用的自定义主题，其他主题放在一行下拉里切换；新建 / 编辑没有独立名称输入框，代码框下方有「问 AI」、复制代码、粘贴代码。编辑时实时预览，取消恢复原主题；支持主题 JSON 导入 / 导出。「问 AI」复制的提示词包含完整主题模板、全部变量用途和取值限制，由 `TOKEN_DOCS` 生成，加变量时不用再手改文案。
- `src/components/AppEmpty.vue`、`AppLoading.vue`、`AppError.vue` 是统一空 / 加载 / 错误状态组件，Media、Bookmarks、JSON 已接入。
- `src/components/ThemeQuickButton.vue` 在非设置页提供全局快捷主题入口；`src/stores/appearance.ts` 还提供暖砂纸 / 青柠夜 / 像素三套内置主题，和用户主题一起在下拉里选择。
- 样式拆为 `styles/tokens.css`、`base.css`、`dialogs.css`、`components.css`、`responsive.css`、`pages/*.css` 与 `settings.css`；字号统一走 `--fs-*` token（由 `--font-size` 派生），间距统一走 `calc(Npx * var(--density))`，页面使用共享组件，不再往单个文件里堆样式。
- `src/stores/resolver.ts` 保存 baseUrl / Token / 画质 / 模板；baseUrl 与 Token 由 `local-api.js` 在启动时写入页面同源配置，媒体请求走本地接口。
- `src/stores/bookmarks.ts` 是书签树 / 回收站；`src/stores/bookmark-sync.ts` 负责书签云同步。
- `src/stores/auth.ts` 是云端账号：登录时 `client: "app"`，Bearer 存 `toolbox:auth`；`src/stores/credential-sync.ts` 负责加密 Cookie 同步，本机明文本存在 `toolbox:credential-vault`。
- 云端地址在 `src/utils/cloud.ts`，默认 Render，构建时可用 `VITE_CLOUD_BASE_URL` 覆盖；账号和同步请求直连云端，媒体解析仍走本机。
- 共享类型和格式化来自 `@my-toolbox/media-core`，书签 / 回收站 / JSON 纯函数来自 `@my-toolbox/toolbox-core`；`src/utils/media.ts` 只是重导出。
- 已有单元测试 `scripts/test-media.mjs`、本地接口测试 `scripts/test-local-api.mjs`、UI 冒烟 `scripts/smoke.mjs`（含四个标签、书签新增、JSON 格式化、明暗切换 / 内置主题 / 自定义主题 / 同名主题序号 / 实时预览 / 全局快捷入口、主题变量生效与非法值拦截、设置页与解析设置入口）。
- `scripts/visual.mjs` 用 `tests/visual/baseline` 做 6 种主题（浅色 / 深色 / 暖砂纸 / 青柠夜 / 像素 / 全量自定义）× 5 个页面的截图回归，按像素差异率比对，0.1% 以内算抗锯齿噪声；更新基线用 `pnpm -C apps/android/ui visual:update`。

## 约束

- 类型、错误映射、格式化、接口客户端都从 `packages/media-core` 取。
- 页面通过 `HttpResolverApi` 调用解析服务，不在 view 里拼 `/api/*` 路径；新增接口先加到共享客户端。
- 不放平台解析适配器；解析只在 `apps/services/media-resolver`。
- 书签树、回收站和 JSON 逻辑只用 `@my-toolbox/toolbox-core`，不要在这里另写一份；Web 同步文档必须保持 `{ version: 1, root }` 结构。
- 视图可以为手机布局改写，但不要把 `apps/web/src/views` 整套复制过来；通用逻辑先放 `packages/media-core` 或 `packages/toolbox-core`。
- 用户输入只通过 `{{ }}` 渲染，禁止 `v-html`。
- 新增依赖前确认必要性；不要引入 UI 组件库，图标优先 lucide，其次内联 SVG。
- `vite.config.ts` 的 `base` 保持相对路径，Android WebView 按目录加载。
- 数据只存本机；所有 localStorage / 文件读写包 `try/catch`。
- 自定义主题是额外主题列表，不覆盖内置浅色 / 深色；只接受 `THEME_TOKENS` 白名单里的变量（颜色、圆角、阴影、字号、字距、字重、行高倍数、`--density`、`--border-width`、`--icon-stroke`、`--motion-scale`、`--bg-image` 渐变、`--backdrop-blur`、`--font-family` 关键字），拒绝选择器、`@import`、远程 `url()`、`var()`、`image-set()` 和 JS；保存前校验，失败保留上一份可用主题。主题名写在代码第一行 `/* 主题名称: ... */`，名称重复时自动加序号。
- 新增主题 token 时要同步 `tokens.css` 默认值、`THEME_TOKENS` 校验规则、`TOKEN_DOCS` 说明，AI 提示词会跟着 `TOKEN_DOCS` 自动生成；默认值必须做到像素级不变，再重跑视觉基线。
- App 不要求用户手填服务地址或 Token；`local-api.js` 启动时自动写入。设置里保留外观、画质、历史、Cookie、第三方、文件名模板和「账号与同步」。
- Cookie 同步只对 App scope 生效；拉取后必须写进本地接口的 `/api/credentials`，不要另建解析路径。删除云端副本时必须同时关闭同步开关。
- Cookie 明文只留在 `toolbox-native` SharedPreferences 和 WebView localStorage；上传走共享客户端 `/api/sync/credentials`，不要发给第三方。
- 下载链接直接交给系统 / WebView；Blob 保存走 `window.ToolboxNative.saveBase64`，不要新增服务器中转路由。

## 常用命令

```bash
pnpm -C apps/android/ui dev
pnpm -C apps/android/ui build
pnpm -C apps/android/ui test
pnpm -C apps/android/ui smoke
pnpm -C apps/android/ui visual
pnpm -C apps/android/ui visual:update
pnpm -C apps/android/ui type-check
pnpm -C apps/android/ui lint
```

## 拆分边界

- `apps/web`：直链解析 + App 下载入口，不含完整模式。
- `apps/android/ui`：完整功能，加载共享核心。
- Android 构建复制 `apps/android/ui/dist` 到 `assets/web`。
- iOS 用原生 SwiftUI，不加载本目录页面。
