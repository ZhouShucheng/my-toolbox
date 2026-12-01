# AGENTS.md

这个文件面向后续接手项目的 AI agent 和开发者。`README.md` 面向使用者，本文件记录**怎么改、为什么这样改、改完检查什么**。

## 维护规则（重要）

- 本文件记录**项目当前状态**，不是变更日志。不要按日期追加“今天改了什么”。
- 改动涉及**命令、架构、依赖、项目结构、PWA/缓存策略、存储键、部署方式、已知问题**时，直接修改对应章节，让文档和代码保持一致。
- 之前不能用、后来能用的工具或能力（例如 Playwright Chromium），要更新或删除旧的限制说明，不要保留过时信息。
- 新增重要工具、功能或页面时，按重要程度补进「项目概览」「技术栈」「目录结构」「关键实现」「常用命令」等章节；小改动不必写。
- 判断标准：文档里的说法现在是否还成立？不成立就直接改；出现了值得后人知道的新能力，就补到最相关的章节。不要用日期流水账代替维护。
- 不要只改代码不改文档；也不要只改 README 而漏掉 AGENTS.md。
- 提交前至少跑 `pnpm format:check`、`pnpm lint`、`pnpm test`、`pnpm build`；改 UI 再加 `pnpm smoke`。
- 当前仓库**没有配置远程仓库**。未经用户明确要求，不要 `git push`、不要创建 GitHub 仓库。

## 项目概览

- 一个自用的**本地小工具 PWA**：首页用卡片展示工具，纯前端、数据不上传。
- 目标：手机 / 电脑浏览器可用，可安装到 Android / iOS 主屏幕，离线可用。
- 当前有 **JSON 格式化** 和 **书签管理** 两个工具；JSON 支持格式化（2/4 空格、键排序）、压缩、校验（行列定位）、文件导入/拖拽、复制/下载、草稿；书签支持导入浏览器 HTML、文件夹管理、重复检测、默认按最新排序、三种排序各自记住顺序、管理模式勾选文件夹和书签后批量移动/批量删除、长按拖动排序、管理工具栏滚动置顶、导出通用 HTML。
- 工具注册表在 `src/tools.ts`，路由在 `src/router/index.ts`；以后加工具补注册表、路由和懒加载页面即可，工具代码不会打进首页主包。
- 不用后端；数据只存在本机。

## 技术栈

| 用途     | 选择                                                                |
| -------- | ------------------------------------------------------------------- |
| 框架     | Vue 3 + TypeScript（`<script setup>`）                              |
| 构建     | Vite 6                                                              |
| 路由     | Vue Router 4，**hash 模式**                                         |
| 状态     | Pinia 3（仅主题）                                                   |
| 图标     | `lucide-vue-next` 0.468（已标记废弃，后续可迁 `@lucide/vue`）       |
| PWA      | 手写 `public/sw.js` + `public/manifest.webmanifest`                 |
| 样式     | 原生 CSS + CSS 变量，无 UI 库                                       |
| 包管理   | pnpm 10.18.3                                                        |
| Node     | >= 22.18（测试脚本直接用 Node 原生 TS 支持）                        |
| 代码检查 | ESLint 10（flat config）+ `typescript-eslint` + `eslint-plugin-vue` |
| 格式化   | Prettier 3（无分号、单引号、100 列）                                |
| UI 测试  | Playwright 1.65（Chromium，按需安装）                               |

`lucide-vue-next` 在 `package.json` 里用 tarball URL 锁版本，是因为本机网络对 registry 元数据请求不稳定；不要随意改回 `^0.468.0` 后不验证安装。

## 常用命令

```bash
pnpm install        # 安装依赖
pnpm dev            # 开发服务器
pnpm test           # JSON 工具函数测试（Node 原生跑 TS）
pnpm lint           # ESLint 检查
pnpm lint:fix       # ESLint 自动修复
pnpm format         # Prettier 写入
pnpm format:check   # Prettier 只检查，不改文件
pnpm smoke          # Playwright UI 冒烟测试（需先 pnpm build）
pnpm build          # vue-tsc 类型检查 + Vite 构建
pnpm preview        # 预览 dist
pnpm icons          # 重新生成 PWA 图标
```

本机网络有 IPv6 黑洞问题，安装依赖卡住时用：

```bash
NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection" \
  pnpm install --network-concurrency=1
```

## 目录结构

```
my-app/
├── AGENTS.md                  # 本文件
├── README.md                  # 使用者文档
├── index.html                 # 入口 + 内联主题脚本 + PWA meta
├── public/
│   ├── manifest.webmanifest   # PWA 清单
│   ├── sw.js                  # 手写 service worker
│   ├── favicon.svg
│   ├── apple-touch-icon.png
│   └── icons/                 # 192 / 512 / maskable 图标
├── scripts/
│   ├── generate-icons.mjs     # 纯 Node 生成 PNG 图标
│   ├── test-json.mjs          # JSON 工具函数测试
│   ├── test-bookmarks.mjs     # 书签解析 / 导出 / 去重测试
│   └── smoke.mjs              # Playwright UI 冒烟测试
├── src/
│   ├── App.vue                # 应用壳：顶栏、主题按钮、页脚
│   ├── main.ts                # 挂载 + 生产环境注册 SW
│   ├── components/AppDialog.vue # 通用弹窗（Esc、遮罩、焦点管理）
│   ├── router/index.ts        # hash 路由：首页 + 各工具页
│   ├── site.ts                # 应用名、副标题常量
│   ├── stores/bookmarks.ts    # 书签树 + localStorage
│   ├── stores/settings.ts     # 主题 + localStorage
│   ├── tools.ts               # 工具注册表（首页卡片数据）
│   ├── utils/bookmarks.ts     # 书签解析、导出、去重、树操作
│   ├── utils/json.ts          # 解析 / 格式化 / 压缩 / 语法校验
│   ├── views/BookmarksView.vue # 书签管理页
│   ├── views/HomeView.vue     # 首页工具卡片
│   ├── views/JsonToolView.vue # JSON 工具页
│   └── styles/main.css        # 设计变量、布局、深色模式、响应式
├── vite.config.ts
├── eslint.config.js           # ESLint flat config
├── .prettierrc.json           # Prettier 选项
├── .prettierignore
├── tsconfig.json
└── package.json
```

## 启动与数据流

```
index.html
  └─ 内联脚本：读 localStorage 设置 data-theme（避免闪烁）
     └─ src/main.ts
        ├─ createApp + Pinia + Router
        └─ 生产环境注册 /sw.js
           └─ App.vue（壳 + 主题）
              └─ RouterView → HomeView.vue（/）、JsonToolView.vue（/json）或 BookmarksView.vue（/bookmarks）
```

JSON 处理流程：

```
输入 textarea
  └─ parseJson(text)
       ├─ findSyntaxError()：自写递归下降校验，给出行/列/位置
       └─ JSON.parse()：校验通过后取真实值
          └─ formatJson / minifyJson
             └─ 输出 pre + 状态条
```

## 关键实现

### 工具注册表与首页

- `src/tools.ts` 导出 `tools` 数组：`id`、`name`、`summary`、`to`（hash 路径）、`icon`、`tags`。
- `HomeView.vue` 遍历注册表渲染卡片，卡片本身是 `RouterLink`；末尾有一张不可点击的「更多工具」占位卡。
- 路由：`/` → 首页，`/json` → JSON 工具，未知路径重定向首页；工具页全部用 `() => import(...)` 懒加载。
- 新增工具：写 `src/views/<Tool>View.vue`，在 `src/tools.ts` 加一条，在 `src/router/index.ts` 加路由和 `meta.title`。
- 页面标题由 `router.afterEach` 统一设置：首页为应用名，工具页为「工具名 · 应用名」。
- 应用名和副标题统一放在 `src/site.ts`，顶栏与路由共用；改名字时同步 `index.html` 和 manifest。

### 书签管理（`src/utils/bookmarks.ts`）

- 统一使用浏览器通用的 **Netscape Bookmark HTML**（Chrome / Edge / Firefox / Safari 都支持导出和导入）。
- 解析器是自写的标签扫描器（不依赖 DOM）：按 `<DL>` 维护文件夹栈，读取 `<H3>` / `<A>`，解码 HTML 实体，保留 `ADD_DATE`、`LAST_MODIFIED`、`PERSONAL_TOOLBAR_FOLDER`。
- 数据模型是 `BookmarkFolder` / `BookmarkLink` 树；根节点 id 为 `root`。数组顺序就是导出顺序；`normalizeFolderOrder` 在加载、导入和写入路径上保证每个文件夹内**先文件夹、后书签**，同类内部保持原有顺序。
- 重复判定：**URL 和标题都相同**（`bookmarkKey`）；导入时 `analyzeImport` 同时检测与已有书签、以及文件内部重复。
- 导入弹窗提供「跳过重复项导入」「全部导入」「取消」；跳过时只删除重复项，并移除因此变空的文件夹，源文件本来就空的文件夹会保留。
- 合并规则由 `mergeFolderChildren` 实现：在同一父级下遇到同名文件夹就递归合并，书签按导入顺序追加到已有文件夹；新文件夹插入到最后一个文件夹之后，最后再归一化顺序。不同父级下的同名文件夹互不影响。
- 旧版本可能已经留下同名兄弟文件夹：`mergeDuplicateSiblingFolders` 在读取本地数据时把同级的同名文件夹合并，保留第一个的位置和 id，并立即写回存储。
- 新建或重命名文件夹时用 `hasSiblingFolder` 检查同一父级是否已有同名文件夹，有则拒绝并提示；书签与文件夹可以同名。
- 管理模式由 `manageMode` + `selectedIds` 控制，可以勾选当前文件夹的直接文件夹和书签；支持全选当前文件夹、批量移动（`moveItemsToFolder`）和批量删除（`removeItems`）。移动/删除后清空选择但保留管理模式；切换文件夹只清空选择；导入完成会退出管理模式。
- 普通模式不显示行内操作按钮；管理模式每行只保留编辑（铅笔）和拖动把手，文件夹的移动/删除统一通过顶部「移动到…」「删除选中」完成。移动文件夹时目标列表会排除它自己和它的子文件夹，目标位置有同名文件夹时按导入规则递归合并；删除文件夹会连同里面的内容一起删除。
- 管理工具栏（`.manage-dock`）在管理模式下 `position: sticky` 吸附在应用顶栏下方，滚动时始终可操作；顶栏高度由 `ResizeObserver` 写入 CSS 变量 `--manage-dock-top`，顶栏尺寸变化（字体、安全区、旋转）时会自动跟随。
- 批量移动结果用「项」计数（文件夹和书签合计），删除文件夹时确认弹窗会提示内容会一起删除。
- 排序方式 `BookmarkSortMode = 'newest' | 'oldest' | 'title'`，**默认最新**；三种方式各自记住顺序，互不覆盖。`addDate ?? lastModified` 缺省时排最后。新建的文件夹/书签由 store 写入 `Date.now()` 作为 `addDate`，导入的条目只用文件里的日期，没有就不补。
- 顺序记忆：`BookmarkFolder.orders?: Partial<Record<BookmarkSortMode, string[]>>` 保存该文件夹在每种排序下的完整 id 顺序（文件夹在前、书签在后）。展示顺序一律经过 `orderChildren(folder, mode)`：有记忆就按记忆，没有记忆或新增的条目按当前排序规则插入；`folder.children` 仍是存储和兜底顺序，`normalizeFolderOrder` 只保证「文件夹在前」。
- 拖动排序：管理模式中长按 450ms 进入拖动，文件夹和书签都能拖，实时预览当前类型的顺序，松手后调用 `reorderFolderItems(folder, mode, type, orderedIds)` 只改写当前排序方式的记忆并持久化；改文件、新增、删除、移动都不会动其他排序方式。删除/移动留下的旧 id 在 `orderChildren` 里会被忽略。
- 排序方式存在 `json-toolbox:bookmark-sort-mode`，导出 HTML 时按当前排序方式的顺序输出。切换排序只切换视图，不重写 `folder.children`。
- 导出用 `serializeBookmarks(root, mode)` 生成带 `DOCTYPE NETSCAPE-Bookmark-file-1` 的 HTML，文件夹层级、日期以及**当前排序方式**的顺序原样输出。
- 排序用自定义下拉菜单（`sort-trigger` + `sort-menu`），不使用原生 `<select>`：按钮文字固定显示当前排序方式（默认「按最新排序」），当前项高亮并带 `aria-current`，避免不同浏览器把原生下拉文字渲染成空白。排序按钮复用 `.btn .btn-ghost .btn-sm`，只有前置图标和文字，没有边框和箭头，外观与「新建文件夹」一致。
- 页面 `BookmarksView.vue` 采用文件管理器式导航：面包屑 + 当前文件夹列表；支持新建/重命名/删除文件夹，添加/编辑/删除/移动书签；工具栏提供排序菜单和管理模式。
- localStorage 键：`json-toolbox:bookmarks`，保存 `{ version: 1, root }`；读写都包 `try/catch`，容量不足时页面提示。
- 安全：标题只通过 `{{ }}` 渲染；`javascript:` / `data:` 等链接保留在导出文件中，但页面上不渲染成可点击链接。
- 修改解析/导出逻辑时同步扩充 `scripts/test-bookmarks.mjs`（嵌套、顺序、转义、重复、同名文件夹合并、移动、排序、三种排序的顺序记忆、导出顺序、拖动重排、批量删除）。

### JSON 校验器（`src/utils/json.ts`）

- **为什么不用 `JSON.parse` 的报错**：V8 的错误信息随版本变化，部分错误（如 `Unexpected token '}'`）不带位置。
- `findSyntaxError` 自己扫描 JSON：字符串/转义、数字、对象、数组、字面量、尾随内容。
- 错误信息用中文，`JsonFailure` 带 `line` / `column` / `position`。
- 最大嵌套 **512 层**，超出返回「嵌套层级过深」，避免递归爆栈。
- 校验通过后再 `JSON.parse` 取值；`toFailure` 只作为引擎差异的兜底。
- 修改校验逻辑时，务必同步扩充 `scripts/test-json.mjs` 的合法/非法样本。

### 主题

- localStorage 键：`json-toolbox:theme`，值 `system` / `light` / `dark`。
- `index.html` 里的内联主题脚本与 `src/stores/settings.ts` **必须保持键名和判断逻辑一致**，否则首屏会闪。
- 切换顺序：跟随系统 → 浅色 → 深色。
- CSS 变量定义在 `src/styles/main.css`；`html[data-theme='dark']` 覆盖。

### 草稿与选项

- `json-toolbox:draft`：输入草稿，400ms 防抖，最大 512KB，超出则不保存。
- `json-toolbox:json-options`：JSON 字符串 `{ indent: 2|4, sortKeys: boolean }`。
- `json-toolbox:bookmarks`：书签树，JSON `{ version: 1, root }`，每个文件夹可带 `orders` 顺序记忆。
- `json-toolbox:bookmark-sort-mode`：当前排序方式 `newest` / `oldest` / `title`。
- 格式化/压缩后记录 `formattedFrom`；输入或选项再变化会清空旧输出，避免复制到过期结果。
- 所有 localStorage 读写都包 `try/catch`，隐私模式/存储满时不能崩。

### 动作按钮与状态提示

- 顶部三个动作按钮用 `activeAction` 记录最后执行的 `format | minify | validate`，只给当前动作加 `btn-primary` 和 `aria-pressed`。
- 输入或缩进/排序变化导致旧输出失效时，`activeAction` 一起清空，避免高亮和结果不一致。
- 状态提示：桌面端保持内联；`820px` 以下改为带遮罩的居中弹窗（`.status-layer` 固定全屏、`.status-backdrop` 点击关闭、避开 safe-area），空闲状态隐藏。
- 成功提示 5 秒后自动消失；错误提示保留，弹窗和桌面状态条都带「关闭提示」按钮（`dismissStatus`）。新提示会清掉旧定时器，卸载时也清理。

### PWA

- `public/manifest.webmanifest`：`display: standalone`、`id: "/"`、192/512/maskable 图标。
- `public/sw.js`：
  - 安装时预缓存应用壳（`./`、`index.html`、manifest、图标）。
  - 页面导航：**网络优先**，失败回退缓存 `index.html`。
  - 同源静态资源：**缓存优先 + 后台更新**（stale-while-revalidate）。
  - 只处理同源 `GET`。
- `src/main.ts` 只在 `import.meta.env.PROD` 注册 SW，开发环境不注册。
- 改动应用壳 URL 或缓存策略时，**必须递增 `CACHE_NAME`**（当前 `toolbox-v3`）。
- 以后加后端 API：在 `sw.js` 里排除 `/api/` 等路径，不要缓存接口响应。
- 当前假设部署在域名根路径 `/`。如果改到子路径：同步改 `index.html` 的 manifest 链接、manifest 的 `start_url`/`scope`、SW 注册的 `BASE_URL`。
- iOS 限制：必须 Safari「添加到主屏幕」；无后台同步/蓝牙等；存储可能被系统回收。

### 样式与响应式

- 内容最大宽度 1120px；顶栏内部也限制在 1120px。
- 首页卡片用 `repeat(auto-fill, minmax(260px, 1fr))`，窄屏自然变成单列。
- 书签页：普通模式列表行不显示操作按钮；管理模式下文件夹和书签都显示复选框、拖动把手和编辑；长按行本身即可拖动排序（文件夹普通模式保留右侧箭头作为进入提示，管理模式隐藏）。窄屏按钮保持 36px，标题/地址省略号截断。移动端工具栏是两列网格：第一行「新建文件夹 / 添加书签」，第二行「排序 / 管理」，两组各占一半宽度。
- 移动端布局顺序：工具栏在最上面，下面是管理工具栏（开启时），再下面是面包屑路径「全部书签」，最后才是第一个文件夹/书签。实现方式是给书签内容套 `.bookmark-body`，移动端用 flex `order` 重排，`.bookmark-bar` 设为 `display: contents`，桌面端保持路径和工具栏同一行。
- 断点：`820px` 以下编辑区单列；`560px` 以下按钮铺满、隐藏次要提示。
- 使用 `env(safe-area-inset-*)` 适配刘海和底部手势区。
- 编辑区固定高度（桌面 360px / 移动 260px，最大 60-70vh）+ 内部滚动，避免大 JSON 把页面撑长。
- 移动端 textarea 字号 16px，避免 iOS 聚焦自动放大。
- 深色模式通过 `prefers-color-scheme` + 手动切换，`color-scheme` 同步设置。
- 手机端状态提示是带遮罩的居中弹窗，点击遮罩或关闭按钮都能收起；成功自动消失，错误保留。
- 动效遵循 `prefers-reduced-motion`。

### 可访问性

- 主题按钮有 `aria-label`，缩进按钮和三个动作按钮有 `aria-pressed`，状态条 `role="status"` + `aria-live="polite"`，关闭提示按钮有 `aria-label`。
- 首页工具卡片是真实 `RouterLink`，可键盘聚焦；工具页有「全部工具」返回链接。
- `AppDialog`：`role="dialog"` + `aria-modal`，Esc / 遮罩 / 关闭按钮都能关闭，打开时锁定背景滚动、聚焦第一个输入框，并做简单 Tab 焦点循环。
- 书签行的编辑按钮有带书签/文件夹名的 `aria-label`；管理开关有 `aria-pressed`，文件夹和书签都有「选择 + 名称」复选框，选中数量用 `aria-live="polite"` 播报；排序菜单按钮有 `aria-haspopup="menu"` 和 `aria-expanded`，菜单项用 `role="menuitem"` 且当前项带 `aria-current`。
- 长按拖动只依赖指针事件，键盘用户仍可通过「最新/最旧/名称」排序调整顺序；触控目标保持 36–42px。
- 保持 42px 左右的触控目标；不要用 `div` 冒充按钮。
- 用户输入只通过 `{{ }}` 渲染，**禁止 `v-html`**。

## 开发约定

- Vue 组件统一 `<script setup lang="ts">`；TypeScript 保持 `strict`。
- 界面文案中文；代码标识符英文。
- 不引入 UI 组件库；需要图标优先 lucide，其次内联 SVG。
- 保持首屏小：以后加工具必须懒加载（`() => import(...)`），不要把所有工具打进主包。
- 不手改 `pnpm-lock.yaml`；用 pnpm 命令更新。
- 新增依赖前先确认必要性；自用项目优先零依赖/轻依赖。
- 错误提示要可操作：能定位就给行/列，不能定位就说清楚下一步。

## 代码检查与 UI 测试

- `eslint.config.js` 用 flat config：忽略 `dist` / `node_modules`；启用 `js.configs.recommended`、`typescript-eslint` recommended、`eslint-plugin-vue` flat/essential，最后用 `eslint-config-prettier` 关掉与格式冲突的规则。
- `scripts/smoke.mjs` 里 `page.evaluate` 的回调在浏览器上下文执行，所以该文件在 ESLint 里同时给了 Node 和浏览器全局变量。
- 提交前顺序：`pnpm format` → `pnpm lint` → `pnpm test` → `pnpm build`；只检查不写入用 `pnpm format:check`。
- `scripts/smoke.mjs`：
  - 自动检测 `127.0.0.1:4173`，没服务就自己起 `vite preview`，退出时关掉。
  - 检查首页卡片与跳转、JSON 格式化+排序/压缩/错误定位、动作按钮高亮互斥、手机端提示弹窗、书签导入/重复弹窗/跳过重复/同名文件夹合并/文件夹浏览与置顶/三种排序各自记忆/新建项按当前排序插入/管理模式勾选文件夹和书签/全选/批量移动/批量删除文件夹和书签/管理工具栏滚动吸附/长按拖动文件夹和书签/刷新后顺序保持/导出下载/持久化/手动增删、Service Worker 激活、手机单列无横向溢出、控制台无报错。
  - 截图写到 `/tmp/opencode/smoke-home.png`、`smoke-home-mobile.png`、`smoke-desktop.png`、`smoke-mobile.png`、`smoke-bookmarks.png`、`smoke-bookmarks-select.png`、`smoke-bookmarks-manage.png`、`smoke-bookmarks-mobile-manage.png`、`smoke-bookmarks-sticky.png`，**不要提交**。
  - 改 UI 后必须跑 `pnpm build && pnpm smoke`，光看类型检查不够。
- Playwright 浏览器不在仓库里：新环境要 `pnpm exec playwright install chromium`；缺系统库用 `pnpm exec playwright install-deps chromium`。装完缓存在 `/root/.oc-opencode2/cache/ms-playwright`（OpenCode 环境），删缓存后需重装。
- 这台机器内存有限：只跑一个 Chromium 实例，脚本结束会关闭 browser。

## 本机环境注意（OpenCode Mobile）

- 运行在 Android 手机上的 Ubuntu，无显示器；已装 Playwright 的 headless Chromium，可做 UI 自动化验证。
- Node 的 DNS 会同时返回 IPv6；本机 IPv6 不通，表现为 npm/pnpm 请求超时。安装依赖时用上面的 `NODE_OPTIONS` + 单连接。
- UI 用 `pnpm smoke` 真实验证（截图可读）；内存/CPU 有限，只跑一个浏览器实例，不要并行多开。
- 不要在手机上跑 Gradle / Android SDK / 大型构建；这个项目只做 Web/PWA。
- 本地服务器只绑定 `127.0.0.1`。

## 验证清单

每次改完至少执行：

```bash
pnpm format:check
pnpm lint
pnpm test
pnpm build
```

改动 UI 后还要跑 `pnpm smoke`（会自动起预览、用真实 Chromium 检查交互并截图）。

涉及 PWA / 部署时再执行：

```bash
pnpm preview --host 127.0.0.1 --port 4173
curl -I http://127.0.0.1:4173/
curl -I http://127.0.0.1:4173/manifest.webmanifest
curl -I http://127.0.0.1:4173/sw.js
curl -I http://127.0.0.1:4173/icons/icon-192.png
```

自动化覆盖不到的手工验证项：

- 复制、下载、导入、拖拽（`pnpm smoke` 未覆盖）
- 主题三态循环；刷新不闪（smoke 只测了切换）
- 安装到主屏幕；断网后重新打开仍可用
- 深色模式对比度、iOS 真机字体与安全区

## 已知限制 / 待办

- `lucide-vue-next` 已废弃，后续迁移到 `@lucide/vue`（需同步改 import）。
- SW 缓存版本靠手动递增；旧 hash 资源会留在缓存里，暂未做容量清理。
- 暂无 CI；本地靠 `pnpm lint` / `pnpm format:check` / `pnpm test` / `pnpm build` / `pnpm smoke`。
- UI 测试用 Playwright Chromium；浏览器二进制不进仓库，换环境要重装；暂无视觉回归。
- 目前有 JSON 和书签两个工具；注册表已就绪，加工具只需补 `src/tools.ts`、路由和懒加载视图。
- 书签工具不保存网站图标和 `<DD>` 描述；导出文件不含图标，浏览器导入后会自行获取。
- 书签重复判定是「URL + 标题完全相同」；没有搜索和跨文件夹拖动。当前文件夹内可以长按拖动文件夹和书签排序（文件夹只能在文件夹之间换位），批量移动后会追加到目标文件夹末尾，并出现在当前排序的合适位置。
- 书签数据存 localStorage，未做 IndexedDB；极大书签集可能触发容量限制。
- manifest 没有 screenshots，安装弹窗较基础。
- 数据只在本机，导出仅支持下载当前结果，没有完整备份/恢复。
- iOS 状态栏样式固定为 `default`，深色模式下由系统决定。
