# 测试与验收

> **冻结的旧 Web**：`apps/web` 只接受发版级修复，新功能在 `apps/flutter`。本文描述的是旧 Vue 实现，只作维护参考。

单元测试、UI 冒烟、截图和本机限制。改动前先看 `AGENTS.md` 的完成标准。

## 提交前检查

```bash
pnpm format         # 或 pnpm format:check 只检查
pnpm lint
pnpm test
pnpm build
```

改动 UI 后必须再加：

```bash
pnpm build && pnpm smoke
```

光通过类型检查不够，必须用真实 Chromium 跑一遍冒烟并看截图。

## 单元测试

- `scripts/test-json.mjs`：JSON 合法 / 非法样本、格式化、压缩、错误行列定位。
- `scripts/test-bookmarks.mjs`：解析、导出、重复、同名文件夹合并、多文件导入合并与跨文件去重、移动、排序记忆、拖动重排、批量删除、全局搜索匹配与路径（文件夹置顶）、收集全部文件夹 id、回收站快照 / 到期过滤 / 原位恢复 / 根目录回退 / 同名合并 / 重复跳过。
- 媒体相关单元测试原在旧 App 脚本里，已随目录移除；Dart 侧重建后覆盖同样的点（服务地址归一化、URL 拼接、格式化、错误码文案、事件行解析、任务状态、ZIP 与历史）。Web 的 `pnpm test` 只跑 JSON 和书签。
- 测试脚本直接用 Node 原生 TS 支持运行，要求 Node >= 22.18。Node 的 ESM 解析要求显式扩展名，所以被测试直接 import 的模块之间用 `.ts` 后缀；`tsconfig.json` 已开启 `allowImportingTsExtensions` 配合。
- 修改对应逻辑时同步扩充样本；只改代码不加测试视为未完成。

## UI 冒烟

- `scripts/smoke.mjs` 自动检测 `127.0.0.1:4173`，没服务就自己起 `vite preview`，退出时关掉。
- 覆盖范围：
  - 首页卡片与跳转、工具页懒加载。
  - JSON 格式化 + 按键名排序 / 压缩 / 错误定位 / 动作按钮高亮互斥 / 手机端状态弹窗。
  - 书签导入 / 重复弹窗 / 跳过重复 / 同名文件夹合并 / 文件夹浏览与置顶。
  - 多文件批量导入：一次选两个文件、跨文件同名文件夹合并、跨文件重复只导入一次、提示含文件数；其中一个文件解析失败时继续导入可用文件并提示未读取数量。
  - 三种排序各自记忆 / 新建项按当前排序插入 / 切换排序不弹提示。
  - 管理模式勾选文件夹和书签 / 全选 / 批量移动 / 批量删除文件夹和书签。
  - 移动弹窗文件夹树：打开时全部展开 / 手动展开收起子文件夹 / 未选择时移动按钮禁用 / 选中后显示完整目标路径 / 移动文件夹时自身及子文件夹「不可选」/ 手机端弹窗高度超过视口 80% 且不超出屏幕。
  - 行内三点菜单：每行都有按钮 / 上半屏向下弹出 / 下半屏向上弹出 / 文件夹无复制链接 / 选择自动进入管理 / 修改、移动、删除弹窗 / 复制链接提示。
  - 工具栏：手机端三列两行、六个按钮等宽且顺序正确。
  - 全局搜索：文件夹名 / 书签名 / 链接匹配、文件夹结果排在书签前、结果显示所在路径、结果三点菜单（含复制）、选择进管理、书签跳转定位高亮、文件夹跳转进入自身、无结果状态、从搜索修改 / 移动 / 删除后仍回到原搜索页并保留关键词和选中项、Esc 只关最上层弹窗。
  - 回收站：删除进回收站、原路径与默认 30 天、修改期限只影响新条目、恢复回原位、原文件夹不存在时回全部书签、永久删除单项确认、清空确认、过期条目在启动时自动清理。
  - 管理模式点击文件夹不进入、点书签不跳转，只切换勾选；行内无铅笔、拖动把手为横排。
  - 管理工具栏和路径整体滚动吸顶 / 桌面端路径紧贴列表第一项并单独吸顶。
  - 进入短文件夹仍保持吸顶 / 返回父目录恢复滚动位置 / 子目录滚动不影响父目录 / 从顶部进入从第一项开始 / 桌面端短文件夹同样吸顶。
  - 书签提示固定在顶栏上、水平居中，出现和消失都不改变页面高度。
  - 长按拖动文件夹和书签 / 刷新后顺序保持 / 导出下载 / 持久化 / 手动增删。
  - 视频直链：smoke 内部起一个随机端口的 mock 服务，覆盖保存服务地址与 Token、健康检查、只调用 `/api/direct`、直链视频保存文件、直链图文一键 ZIP、服务离线提示和启动命令；不创建完整下载任务。**不打真实平台。** 完整模式的 App 冒烟将由 `apps/flutter` 的 integration_test 接替。
  - Service Worker 激活、手机单列无横向溢出、控制台无报错。
- 截图写到 `/tmp/opencode/`，**不要提交**：
  - `smoke-home.png`、`smoke-home-mobile.png`
  - `smoke-desktop.png`、`smoke-mobile.png`
  - `smoke-bookmarks.png`、`smoke-bookmarks-select.png`、`smoke-bookmarks-manage.png`
  - `smoke-bookmarks-mobile-manage.png`、`smoke-bookmarks-sticky.png`
  - `smoke-bookmarks-sticky-plain.png`（桌面端路径吸顶）、`smoke-bookmarks-notice.png`（顶栏悬浮提示）
  - `smoke-bookmarks-short-folder.png`（短文件夹进入后保持吸顶）
  - `smoke-bookmarks-row-menu-down.png`（三点菜单向下）、`smoke-bookmarks-row-menu-up.png`（三点菜单向上）
  - `smoke-bookmarks-move-picker.png`（移动弹窗文件夹树与手机端高度）
  - `smoke-bookmarks-search.png`（搜索结果与所在路径）、`smoke-bookmarks-toolbar.png`（三列两行工具栏）
  - `smoke-bookmarks-trash.png`（回收站条目、路径与剩余天数）、`smoke-bookmarks-trash-empty.png`（清空后的空状态）
  - `smoke-bookmarks-import-batch.png`（多文件导入后的合并结果）
  - `smoke-media-video.png`（视频结果与下载按钮）、`smoke-media-images.png`（图文缩略图与逐张下载）

## MCP、shot、smoke 的分工

- 全局 Playwright MCP 由 OpenCode 管理，工具名是 `tools.playwright.*`，由 agent 在需要时调用，不会自动监听页面或文件变化。
- MCP 适合开发中的探索式检查：打开页面、点流程、看焦点和布局、查控制台、临时截图。它不是回归测试，不保留可重复的断言结果。
- `pnpm shot`：需要确定的截图或动效帧时用；MCP 已经截过的图不必重复跑。
- `pnpm smoke`：提交前的确定性回归闸门。MCP 跑通不能替代 smoke；改 UI 后仍跑全量。
- 典型顺序：开发中用 MCP 快速确认，提交前跑 `format:check` / `lint` / `test` / `build` / `smoke`。

## 手动截图 / 动效帧

- `pnpm shot`：打开 `SHOT_URL`（默认 `http://127.0.0.1:4173/`），等页面加载后截一张图到 `/tmp/opencode/shot-<时间>.png`。
- `pnpm shot --frames`：自动进入书签页并打开回收站，在 0 / 80 / 160 / 240 / 320ms 连续截图，同时打印每帧的 `transform`、透明度和焦点元素。默认跑 `no-preference` 和 `reduce` 两组，用来确认动画生效、减少动效时被禁用、焦点没有落在保留天数输入框。
- `--reduced` 只跑减少动效，`--no-reduced` 只跑正常动效；`SHOT_URL` / `SHOT_DIR` 可覆盖地址和输出目录。
- 服务未启动时会自动起 `vite preview`；脚本结束会关掉自己启动的服务。
- 判断视觉和动效时优先读这些截图，不要靠猜。

## Playwright

- 浏览器不在仓库里，新环境先装：`pnpm exec playwright install chromium`；缺系统库用 `pnpm exec playwright install-deps chromium`。
- 已装缓存在 `/root/.oc-opencode2/cache/ms-playwright`（OpenCode 环境）；删缓存后需重装。
- 这台机器内存有限：只跑一个 Chromium 实例，脚本结束会关闭 browser，不要并行多开。
- `eslint.config.js` 用 flat config：忽略 `dist` / `node_modules`；启用 `js.configs.recommended`、`typescript-eslint` recommended、`eslint-plugin-vue` flat/essential，最后用 `eslint-config-prettier` 关掉与格式冲突的规则。
- `scripts/smoke.mjs` 和 `scripts/shot.mjs` 里的 `page.evaluate` 回调在浏览器上下文执行，所以这两个文件在 ESLint 里同时给了 Node 和浏览器全局变量。

## 自动化覆盖不到的手工验证

- 复制、下载、导入、拖拽（冒烟只覆盖部分导入）。
- 主题三态循环；刷新不闪（冒烟只测切换）。
- 安装到主屏幕；断网后重新打开仍可用。
- 深色模式对比度、iOS 真机字体与安全区。
- 视频直链真实链接：短链、长链、图文、已删除作品各跑一遍，确认浏览器保存的文件可播放、图文无水印；需要本机解析服务，不放进 smoke。
- 完整下载真实链接：用 App 客户端（`apps/flutter`）的流程验证 1080P 合流、抽音频、封面和实况；服务日志出现「分块下载」，下载文件 `ffprobe` 正常。
- 路径位置、管理工具栏整体吸顶、短文件夹补白、顶栏悬浮提示、三点菜单弹出方向、三列工具栏、搜索结果路径这类视觉细节，以截图或 MCP 交互复现为准。

## PWA / 部署检查

涉及 PWA 或部署时执行：

```bash
pnpm preview --host 127.0.0.1 --port 4173
curl -I http://127.0.0.1:4173/
curl -I http://127.0.0.1:4173/manifest.webmanifest
curl -I http://127.0.0.1:4173/sw.js
curl -I http://127.0.0.1:4173/icons/icon-192.png
```

线上（Cloudflare Pages）再确认：

```bash
curl -I https://my-toolbox-dm8.pages.dev/
curl -I https://my-toolbox-dm8.pages.dev/sw.js
curl -I https://my-toolbox-dm8.pages.dev/manifest.json
curl -s -X OPTIONS https://my-toolbox-resolver.onrender.com/api/config \
  -H 'Origin: https://my-toolbox-dm8.pages.dev' \
  -H 'access-control-request-method: GET' -D - -o /dev/null
```

预检响应必须带 `access-control-allow-origin: https://my-toolbox-dm8.pages.dev`；再用 Playwright 断网重载首页和视频直链页，确认离线仍能渲染。

## 本机限制

- 运行在 Android 手机上的 Ubuntu，无显示器；Playwright headless Chromium 可做 UI 验证。
- 内存 / CPU 有限，避免并行浏览器、文件监听和残留服务。
- 不要在手机上跑 Gradle / Android SDK / 大型构建；这个项目只做 Web / PWA。
- 本地服务器只绑定 `127.0.0.1`。

## 当前限制

- CI（`.github/workflows/ci.yml`）在 push / PR 上跑 `format:check` / `lint` / `typecheck` / `test` / `build`；UI 冒烟仍只在本地跑，未进 CI。
- UI 测试用 Playwright Chromium；浏览器二进制不进仓库，换环境要重装；暂无视觉回归。
