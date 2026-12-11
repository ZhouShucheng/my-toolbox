# AGENTS.md

面向接手本项目的 AI agent。`README.md` 给人看；实现细节在 `docs/`，本文件只保留每次任务都要知道的约束和导航。

## 维护规则（重要）

- **文档只在任务收尾更新一次**：代码、测试、构建通过后（改 UI 再加 smoke），统一更新本文件、`docs/`、`README.md`，并随最后一次提交；不要边做边反复改，纯讨论、调研不改文档。
- 文档记录**项目当前状态**，不是变更日志；只改受影响章节，不按日期追加“今天改了什么”。
- 本轮没有命令、结构、行为变化时不更新文档；之前不能用、后来能用的能力要删掉旧限制，不要保留过时信息。
- 提交前至少跑 `pnpm format:check`、`pnpm lint`、`pnpm test`、`pnpm build`；改 UI 再加 `pnpm smoke`。
- 当前仓库远程为 GitHub `ZhouShucheng/my-toolbox`。未经用户明确要求，不要 `git push`、不要创建新仓库。

## 项目概览

- 一个自用的**小工具 PWA**：首页用卡片展示工具；手机 / 电脑可用，可安装到主屏幕，离线可用。书签与 JSON 数据只在浏览器里处理。线上地址 `https://my-toolbox-dm8.pages.dev`（Cloudflare Pages）。
- 现有 **JSON 格式化**、**书签管理** 和 **视频直链** 三个工具；工具注册表在 `src/tools.ts`，路由在 `src/router/index.ts`，工具页全部懒加载。
- 视频直链由独立服务 `media-resolver` 提供（`apps/services/media-resolver`，端口 8787）；Web 页面负责粘贴、直链结果和浏览器下载，服务不代理媒体字节。服务没启动时页面给出启动命令。
- Web **只做直链**：调用 `POST /api/direct`，解析在服务端（本机 Node 或线上同源代理到 Render），浏览器不直接访问平台。完整下载、任务队列、Cookie、第三方兜底、文件名模板、下载历史属于 App 客户端（`apps/flutter`，重写中），不在 Web 页面。
- 共享类型、错误映射和格式化在 `packages/media-core`；Web 通过 `src/utils/media.ts` 重导出，不要复制一份。
- 技术栈：Vue 3 + TypeScript + Vite 6，Vue Router（hash 模式），Pinia（主题 + 解析服务配置），原生 CSS，手写 Service Worker；pnpm 10、Node >= 22.18。详细版本见 `docs/architecture.md`。

## 关键规则

- 数据只存本机 localStorage；所有读写都包 `try/catch`，隐私模式 / 容量满时不能崩。
- 用户输入只通过 `{{ }}` 渲染，**禁止 `v-html`**。
- 加工具必须懒加载（`() => import(...)`），不要把所有工具打进首页主包。
- 改 `public/sw.js` 的应用壳 URL 或缓存策略时，**必须递增 `CACHE_NAME`**（当前 `toolbox-v7`）。
- 默认解析地址是**同源**（`location.origin`）：线上由 `public/_worker.js` 把 `/api/*`、`/health` 转发到 Render，Cookie 会话才是第一方；开发时 Vite 代理到 `127.0.0.1:8787`。要指到别的服务才用 `VITE_RESOLVER_BASE_URL`。
- 账号与同步入口统一在 `App.vue` 顶栏：账号按钮和「设置」齿轮都打开同一个设置弹窗，里面有账号（登录 / 注册 / 退出）和数据同步区域。后端 `AUTH_ENABLED` 关闭时账号按钮隐藏，但设置入口保留。
- 账号状态在 `src/stores/auth.ts`；`refresh()` 会重新向服务端确认 Cookie 会话，同步操作前用它避免“请先登录”的滞后状态。
- 线上（https）账号 / 同步请求**固定走页面同源**，不跟随媒体设置里的 `baseUrl`；否则旧设置指向 Render 时 Cookie 会变成跨站而无法保存。只有 http 本机开发 / 冒烟才允许用 `resolver.baseUrl` 指向 mock。
- 书签 / 回收站 / JSON 纯函数在 `packages/toolbox-core`，`src/utils/bookmarks.ts`、`trash.ts`、`json.ts` 只做重导出；不要在本项目再写一份。
- 书签同步：`src/stores/bookmark-sync.ts`，开关 / 版本号存 `json-toolbox:bookmark-sync`。本机写入通过 `bookmarks.onPersist` 触发 1.5 秒防抖；409 必须让用户选择云端或本机覆盖，不要静默覆盖。不要绕过 bookmarks store 直接改 localStorage。
- `vite.config.ts` 的 `build.manifest` 生成 `dist/manifest.json`，SW 依赖它预缓存懒加载分块；不要关掉。
- `public/_headers` 是 Cloudflare Pages 缓存头配置（`sw.js` / `index.html` 不缓存，`/assets/*` 长缓存）。
- `public/_worker.js` 是 Pages 高级模式边缘函数：`/api/edge-redirect` 只允许抖音播放域名，跟 302 后返回 CDN 地址和大小，不代理媒体字节；`/api/*` 与 `/health` 同源转发到 `RESOLVER_BASE_URL`（默认 Render），保留 `Authorization`、`Cookie` 和 `Set-Cookie`；静态请求交给 `env.ASSETS.fetch`。前端 `src/utils/edge-redirect.ts` 只在解析结果缺 `fetchUrl` 时调用。
- Web 自动部署在 `.github/workflows/deploy-web.yml`：push `main` 且改动 `apps/web` / `packages` 时构建并上传到 Cloudflare Pages；凭据用仓库 Secrets `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`，不要写进仓库。
- `index.html` 内联主题脚本与 `src/stores/settings.ts` 的键名和判断逻辑**必须一致**，否则首屏会闪。
- 不引入 UI 组件库；图标优先 lucide，其次内联 SVG。
- `lucide-vue-next` 在 `package.json` 里用 tarball URL 锁版本；不要随手改回 `^0.468.0` 后不验证安装。
- 不手改 `pnpm-lock.yaml`；新增依赖前先确认必要性。
- 改 UI 或使用现代 Web API 前，可按需加载 `modern-web-guidance` skill（或 `@modern-web-guidance`）查相关指南；指南只是参考，不覆盖本项目约束，落地后仍要跑测试和 UI 冒烟。
- 新特性以 Baseline Widely available 为底线；不够 Baseline 时必须特性检测或给轻量回退，不引入 polyfill 依赖。
- 视频直链不要把链接发给第三方解析 API；只调用本机 `127.0.0.1:8787` 或用户配置的云端解析服务。去水印只使用平台返回的干净源，不做像素处理。
- 直链不代理媒体：只使用服务端返回的 `fetchUrl` / `url`，由浏览器下载；不要新增服务器中转文件的路由。超过 64 MB 的文件改为新标签打开，不进 Blob。
- 不要在 `apps/web` 里恢复 `/api/resolve`、任务事件流、Cookie、第三方兜底、文件名模板或下载历史；这些属于 `apps/flutter`。
- Web 不要直接拼 `/api/*`；接口统一走 `packages/media-core` 的 `HttpResolverApi`。
- 抖音 CDN 拒绝任何 Referer，直链的 `fetch` 必须 `referrerPolicy: 'no-referrer'`，`<a>` 必须 `rel="noreferrer"`。
- 本地服务器只绑定 `127.0.0.1`。

## 常用命令

```bash
pnpm install        # 安装依赖
pnpm dev            # 开发服务器
pnpm test           # JSON / 书签单元测试
pnpm lint           # ESLint 检查
pnpm lint:fix       # ESLint 自动修复
pnpm format         # Prettier 写入
pnpm format:check   # Prettier 只检查，不改文件
pnpm build          # vue-tsc 类型检查 + Vite 构建
pnpm preview        # 预览 dist
pnpm smoke          # Web 的 Playwright UI 冒烟测试（需先 build）
pnpm shot           # 截一张页面图；加 --frames 抓弹窗动效帧
pnpm icons          # 重新生成 PWA 图标
```

本机网络有 IPv6 黑洞问题，安装依赖卡住时用：

```bash
NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection" \
  pnpm install --network-concurrency=1
```

## 文档地图

| 要改什么                                                                               | 先读                   |
| -------------------------------------------------------------------------------------- | ---------------------- |
| 启动流程、路由、加工具、PWA、主题、样式 / 响应式 / 可访问性                            | `docs/architecture.md` |
| 书签导入导出、文件夹、排序记忆、拖动、批量操作、行内菜单、搜索、布局 / 吸顶 / 滚动记忆 | `docs/bookmarks.md`    |
| JSON 校验器、格式化 / 压缩、草稿与选项、动作按钮和状态提示                             | `docs/json-tool.md`    |
| 视频直链页面、服务设置、直链结果、浏览器保存、错误映射、隐私边界                       | `docs/media.md`        |
| 单元测试、冒烟、截图、Playwright、验收清单、部署后的 PWA 检查                          | `docs/testing.md`      |

## 环境与坑

- 运行在 Android 手机上的 Ubuntu，无显示器；已装 Playwright headless Chromium，可做 UI 验证。
- 已配置全局 Playwright MCP（headless、390×844 视口、空闲 5 分钟自动关浏览器），交互式看页面 / 点流程优先用它；用完调用 `browser_close` 释放内存。
- 内存 / CPU 有限：只跑一个 Chromium 实例，不要并行多开，用完关掉本地服务。
- 不要在手机上跑 Gradle / Android SDK / 大型构建；这个项目只做 Web / PWA。
- 改 UI 后必须 `pnpm build && pnpm smoke`，光看类型检查不够。smoke 里的视频直链用本地 mock 服务，不访问真实平台。
- 在仓库根跑 `pnpm smoke` 会依次跑 Web 和 App；只验 Web 用 `pnpm smoke:web`。
- 本机解析服务需要时手动启动：在仓库根 `cd /root/projects/my-toolbox && pnpm start:api`；Token 在 `apps/services/data/token.txt`。

## 完成标准

按顺序执行，全部通过再提交：

```bash
pnpm format:check
pnpm lint
pnpm test
pnpm build
```

改 UI 再加：

```bash
pnpm build && pnpm smoke
```

Playwright MCP 只用于开发中的探索式检查，不能替代 `pnpm smoke`；改 UI 后仍要跑全量 smoke。

最后统一更新一次文档。涉及 PWA / 部署时按 `docs/testing.md` 做 `curl` 检查。
