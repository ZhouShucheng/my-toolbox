# AGENTS.md

App 专用前端入口。Android 的完整功能界面；Web 只做直链，不要把这些页面搬回 `apps/web`。

## 当前状态

- 底部四个标签：解析 `/media`、书签 `/bookmarks`、工具 `/tools`、设置 `/settings`；路由在 `src/router/index.ts`。
- `src/views/MediaView.vue`：解析、任务事件流、完整结果、下载、历史、解析设置（画质 / Cookie / 第三方 / 文件名模板）。用 `KeepAlive` 保留当前任务，切换标签不丢结果。
- `src/views/BookmarksView.vue` + `components/BookmarkTrash.vue` + `components/AppDialog.vue`：与 Web 一致的书签导入导出、文件夹、排序、拖动、搜索、回收站和批量操作。
- `src/views/ToolsView.vue` 列出工具；`src/views/JsonView.vue` 是 JSON 格式化 / 压缩 / 校验。
- `src/views/SettingsView.vue`：外观（明暗模式 / 自定义主题）、账号、书签同步、平台 Cookie 同步、解析设置入口；设置项使用 `settings-row` 列表行，样式在 `src/styles/settings.css`。
- `src/stores/appearance.ts` 是主题的唯一入口：`mode` 为 `system` / `light` / `dark` / `pack`，选主题包就是 `mode: 'pack'` + `activePackId`。`source` 只表示来源（`builtin` / `zip` / `editor`），能不能编辑由「非 builtin」决定，不要再用 source 判断权限。内置浅色 / 深色与主题包互不影响。只接受白名单里的 38 个 CSS 变量（`THEME_TOKENS`），不执行任意 CSS / JS；主题名从代码第一行 `/* 主题名称: ... */` 读取，重名自动加序号。主题包按 `--bg` 亮度自动补 `color-scheme`，原生控件不会串色。变量分四组：调色板、圆角 / 阴影 / 状态色、排版（字号 / 字距 / 字重 / 行高 / 字体族）、质感（背景图案 / 图案尺寸 / 毛玻璃 / 动效倍数 / 间距密度 / 描边粗细 / 图标线宽）。
- `src/themes/` 是主题包实现：`types.ts` 契约、`tokens.ts` 变量沙箱与解析、`validate.ts` 包校验、`registry.ts` 内置 + 已装 + 自建的合成列表、`storage.ts` IndexedDB（不可用时回退 localStorage 且只支持无资源包）、`runtime.ts` 生成 `@font-face` + 变量块、`archive.ts` `.tooltheme`（zip）读写、`assets.ts` 内置包资源登记表（把 Vite `?url` 产物映射回包内路径）、`fonts.ts` 全局字体表、`css.ts` 高级样式沙箱、`source.ts` 变量与样式合并成一段文本的解析。`packs/*.ts` 每套内置主题一个文件，配套资源同目录平铺（`pixel.ts` + `pixel-font.woff2` + `pixel-font.LICENSE.txt`，浅色像素包复用同一份字体与授权）；新增内置主题只加一个 `packs/xxx.ts` 并在 `registry.ts` 注册。
- 字体是全局资源，不属于某一个包：`fonts` 表按 `family|weight|style` 存，内置字体只登记构建产物地址（不占 IndexedDB），安装包里的字体在入库时从 zip 抽到这张表。包只声明 `fonts[].family`，`--font-family` 可以写 sans / serif / mono 或表里任何族名——所以自建主题、另存副本都能直接引用内置的像素字体，不复制 602KB。
- 内置「像素（深）/ 像素（浅）」主题自带 Fusion Pixel 12px Proportional SC（OFL-1.1，作者 TakWolf，见 `packs/pixel-font.LICENSE.txt`）。导出时 `buildPackArchive` 按引用反查字体表，把 woff2 和 LICENSE 补进 zip，所以导出的包永远自洽；包里没有对应文件的 `fonts[]` 按「引用本机字体」处理。卸载最后一个引用某字体的包时 `collectUnusedFonts` 会把字体清掉。
- 主题存储：`toolbox:appearance` 只存 `mode` / `activePackId` / `quickButton` / 首屏快照；IndexedDB `toolbox-themes` 里 `packs` 存包（tokens / css / fonts 声明 / preview / LICENSE），`fonts` 存字体二进制。启动先把快照铺上去再异步补包，避免首屏闪烁。v1 数据（`presetId` / `customThemes`）自动迁移，原文备份在 `toolbox:appearance.backup`；老记录里存在包内的字体在加载时搬进 `fonts` 表。
- `src/components/AppearanceCard.vue` 分两段：`默认主题`（跟随系统 / 浅色 / 深色）和 `自定义主题`（选择框独占一行，下面一排五个常驻按钮：编辑 / 另存 / 新建 / 安装 / 导出，图标带文字，不可用时置灰）。安装、导出、覆盖更新、另存、卸载的结果用 `AppToast` 悬浮提示。编辑器只有一个输入框：第一行注释是主题名，接着变量，最后可跟高级样式（`themes/source.ts` 按「第一行非变量非注释」切两段）；变量和样式一起实时预览，分别过各自的沙箱。粘贴时会先提取代码块（AI 回复里通常把主题放在 ` ```css ` 块里，`extractThemeCode` 取「含变量且最长」的那个）。「问 AI」提示词要求 AI **先问 6 个问题（明暗 / 气质 / 主色 / 形状 / 字体 / 精细度），答完再输出一个代码块**，不再有「想要什么风格」输入框。旧的 JSON 导入 / 导出已移除，只认 `.tooltheme`。
- `src/components/AppEmpty.vue`、`AppLoading.vue`、`AppError.vue` 是统一空 / 加载 / 错误状态组件，Media、Bookmarks、JSON 已接入；`AppToast.vue` 是底部悬浮提示（外观卡片在用，bookmark / media 页仍是各自的内联提示）。
- `src/components/ThemeQuickButton.vue` 在非设置页提供全局快捷主题入口；`src/themes/packs/` 提供暖砂纸、青柠夜、像素（深 / 浅）、赛博朋克（深 / 浅）、中国风（深 / 浅）共 8 套内置主题，和用户主题一起在下拉里选择。后三组不只换颜色：`pack.css` 用白名单类名改底纹、发光 / 硬边投影、字距和按钮形态，字体分别是像素字体、等宽、宋体。像素（深）走固定 8 色板：纯黑底 + 8px 棋盘格抖动（面板 / 按钮 / 输入框 / 列表行 / 书签吸顶条 / 导航栏都铺一层更淡的抖动）、面板角落像素括角、平板按钮配纯色偏移块（按下时偏移消失）、终端绿代码区，浅色版保持米色纸面 + 深描边。
- 样式拆为 `styles/tokens.css`、`base.css`、`dialogs.css`、`components.css`、`responsive.css`、`pages/*.css` 与 `settings.css`；字号统一走 `--fs-*` token（由 `--font-size` 派生），间距统一走 `calc(Npx * var(--density))`，页面使用共享组件，不再往单个文件里堆样式。
- `src/stores/resolver.ts` 保存 baseUrl / Token / 画质 / 模板；baseUrl 与 Token 由 `local-api.js` 在启动时写入页面同源配置，媒体请求走本地接口。
- `src/stores/bookmarks.ts` 是书签树 / 回收站；`src/stores/bookmark-sync.ts` 负责书签云同步。
- `src/stores/auth.ts` 是云端账号：登录时 `client: "app"`，Bearer 存 `toolbox:auth`；`src/stores/credential-sync.ts` 负责加密 Cookie 同步，本机明文本存在 `toolbox:credential-vault`。
- 云端地址在 `src/utils/cloud.ts`，默认 Render，构建时可用 `VITE_CLOUD_BASE_URL` 覆盖；账号和同步请求直连云端，媒体解析仍走本机。
- 共享类型和格式化来自 `@my-toolbox/media-core`，书签 / 回收站 / JSON 纯函数来自 `@my-toolbox/toolbox-core`；`src/utils/media.ts` 只是重导出。
- 已有单元测试 `scripts/test-media.mjs`、本地接口测试 `scripts/test-local-api.mjs`、UI 冒烟 `scripts/smoke.mjs`（含四个标签、书签新增、JSON 格式化、明暗切换 / 内置主题 / 自定义主题 / 同名主题序号 / 实时预览 / 全局快捷入口、主题变量生效与非法值拦截、主题包安装 → 覆盖更新 → 导出 → 卸载往返、坏包拦截、像素字体真实加载与中文覆盖、内置包导出带字体、字体全局复用与卸载回收、另存副本保留字体、变量与高级样式同框保存与非法属性拦截、编辑回填整段文本、五个主题按钮的常驻与禁用状态、带代码块的 AI 回复能提取保存、8 套内置主题的底纹 / 字体 / 组件样式真实生效、设置页与解析设置入口）。`scripts/theme-fixture.mjs` 生成 `.tooltheme` 测试包，冒烟和视觉回归都走真实安装流程。
- `scripts/visual.mjs` 用 `tests/visual/baseline` 做 11 种主题（浅色 / 深色 + 8 套内置主题包 + 全量自定义）× 5 个页面的截图回归，按像素差异率比对，0.1% 以内算抗锯齿噪声；更新基线用 `pnpm -C apps/android/ui visual:update`。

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
- 主题包是额外主题列表，不覆盖内置浅色 / 深色；只接受 `THEME_TOKENS` 白名单里的变量（颜色、圆角、阴影、字号、字距、字重、行高倍数、`--density`、`--border-width`、`--icon-stroke`、`--motion-scale`、`--bg-image` 渐变（linear / radial / conic，含 `repeating-*` 与最多 4 层叠加）、`--bg-size` 图案平铺尺寸、`--backdrop-blur`、`--font-family`），拒绝选择器、`@import`、远程 `url()`、`var()`、`image-set()` 和 JS；保存前校验，失败保留上一份可用主题。主题名写在代码第一行 `/* 主题名称: ... */`，名称重复时自动加序号。
- 字体只按 `fonts/*.woff2|woff|ttf` 收，一个主题包最多 8 个字体文件；中文字体单个 woff2 就够，不要为了体积自己切子集（当前像素字体 589KB，APK 3.7MB）。字体是全局共享的：不要在 `pack.files` 里再存一份字体，也不要在导出时漏掉字体（否则换设备会静默回退系统字体）。
- 高级样式（`pack.css`）走 `themes/css.ts` 沙箱：只认 `.类名` 选择器（白名单 48 个，外加 `input` / `textarea` / `select` 三个表单元素名（它们没有类名）；可用空格表示层级，可加 `:hover` / `:focus-visible` / `::placeholder` 等）、只认外观属性（颜色、边框、圆角、阴影、字体、渐变、opacity）；`position` / `display` / `z-index` / 宽高 / 内外边距 / `transform` / `content` 一律拒绝，`!important`、`url()`、`var()`、`@` 规则也拒绝，`opacity` 只允许 0.3–1。渲染时统一加上 `:root[data-theme='pack']` 前缀，才压得过组件自己的 scoped 样式。
- `.tooltheme` 只认 `theme.json`、`fonts/*.woff2|woff|ttf`、`preview.png|jpg|jpeg|webp`、`LICENSE*`；拒绝 `..`、绝对路径、超过 30 个条目、单文件 8MB / 解压总量 16MB / 压缩包 32MB。解压只在内存里做，不落盘。同 ID 已装过时先弹窗确认再覆盖，不静默覆盖。
- 主题文本里永远不能出现 `url()`：字体由作者只声明 `family`，地址由 `runtime.ts` 生成（内置用构建产物地址，外部包用 `URL.createObjectURL`），切换或卸载时要 `revokeObjectURL`。
- 新增主题 token 时要同步 `tokens.css` 默认值、`themes/tokens.ts` 的 `THEME_TOKENS` 与 `TOKEN_DOCS`、对应样式替换，AI 提示词会跟着 `TOKEN_DOCS` 自动生成；默认值必须做到像素级不变，再重跑视觉基线。内置包不需要逐条抄变量，改了默认值仍要确认它们在包里的版本是否同步。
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
