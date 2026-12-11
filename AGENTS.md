# AGENTS.md

面向接手本仓库的 AI agent。这是一个单仓（monorepo）：Web 直链工具箱、App 完整功能前端、Android / iOS 壳、共享包和本机 / 云端解析服务。

长期目标与阶段任务见 [`docs/roadmap.md`](docs/roadmap.md)。

## 结构

```text
apps/web/                        Web 入口：直链下载 + App 下载入口（Vue 3 + Vite，端口 5173）
apps/android/ui/                        Android 完整功能前端（Vue 3 + Vite，端口 5174）
apps/android/                    Android 壳（WebView + 同进程解析 bundle + ffmpeg，本地静态服务 18787）
apps/ios/                        iOS 客户端占位（计划并入 apps/flutter，SwiftUI 方案暂缓）
apps/flutter/                    Flutter 重写版（文档阶段，未生成工程）
apps/services/media-resolver/    抖音 / 快手 / B 站视频与图文解析、直链、下载服务（127.0.0.1:8787）
apps/services/data/              Token、临时文件、会话状态、平台凭据（不进 git）
apps/services/.tools/            yt-dlp 等二进制（不进 git）
apps/services/docs/              端口分配、服务侧文档
packages/contract/               MediaPlan JSON Schema 与契约测试
packages/media-core/             跨 Web / App 的共享类型、错误映射、格式化和解析客户端
packages/toolbox-core/           跨 Web / App 的书签树、回收站、JSON 校验/格式化纯函数
docs/                            文档索引与长期路线图
```

子项目细节见各自的 `AGENTS.md`：

- `apps/web/AGENTS.md`：页面、路由、PWA、书签与 JSON 工具、测试与冒烟
- `apps/android/ui/AGENTS.md`：App 专用界面、共享核心、构建方式
- `apps/android/AGENTS.md`：本地解析、Java 原语、WebView、APK 构建
- `apps/ios/AGENTS.md`：SwiftUI、AVFoundation、无 Node / ffmpeg
- `apps/flutter/AGENTS.md`：Flutter 重写版的硬约束（禁用 WebView、依赖白名单、能力层隔离）、阶段计划与文档地图
- `packages/AGENTS.md`：共享包边界；`contract`、`media-core` 与 `toolbox-core` 子目录各有说明
- `apps/services/AGENTS.md`：服务集合约定、凭据、第三方兜底
- `apps/services/media-resolver/AGENTS.md`：抖音 / 快手 / B 站适配器实现要点

## 产品边界

- **Web**：只做直链解析和浏览器下载；不提供完整下载、Cookie、任务队列、历史等完整功能。
- **Android / iOS**：软件内提供完整功能（下载、合流、抽音频、实况、历史、设置）。
- **解析**：只维护 `apps/services/media-resolver` 一份 TypeScript 适配器；客户端不复制解析逻辑。云端 / 本机用 Node 运行，Android 在 WebView 里跑同一份 parse bundle（Java 提供网络、文件和 ffmpeg 原语）；iOS 计划用 JSC，仍跑同一份 bundle。
- **云端解析**：只返回 `MediaPlan` / 直链，不代理媒体字节；媒体由设备直连平台 CDN。
- **共享代码**：类型、错误映射、格式化、解析客户端放 `packages/media-core`；书签 / 回收站 / JSON 纯函数放 `packages/toolbox-core`；UI 不共享页面。
- **契约**：`POST /api/plan` 返回 `MediaPlan`，是三个客户端的统一下载计划；`/api/direct` 给 Web，`/api/resolve` 给 App / 本机完整下载。
- **当前状态**：Web 已收窄为直链；Android 加载 `apps/android/ui/dist`，解析在设备本地；`/api/direct` 与 `/api/plan` 共用 `src/naming.ts` 的命名映射，各自解析。
- **Flutter 重写**：`apps/flutter/` 处于文档阶段（Phase 0 未开始），计划用一套 Dart 代码覆盖 Android / iOS / Web；旧客户端冻结，只做发版级修复。约束与阶段见 `apps/flutter/AGENTS.md` 与 `apps/flutter/docs/plan.md`。

## 维护规则（重要）

- **文档只在任务收尾更新一次**：代码、测试、构建通过后（改 UI 再加 smoke），统一更新相关文档并随最后一次提交；纯讨论、调研不改文档。
- 文档记录**当前状态**，不写变更日志；只改受影响章节，不按日期追加“今天改了什么”。之前不能用、后来能用的能力要删掉旧限制。
- 提交前在仓库根跑：`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test`；改 UI 再加 `pnpm build && pnpm smoke`（`pnpm build` 构建 Web 和 App 两个入口）。
- 同样这些检查由 `.github/workflows/ci.yml` 在 push / PR 上自动跑；`.github/workflows/deploy-web.yml` 的质量门通过后才发布 Web。
- 只做本地提交；远程仓库已配置为 GitHub，但只有用户明确要求时才 `git push`，不要新建仓库。
- 接口改动两边一起改：服务端契约 `apps/services/media-resolver/docs/api.md`，前端摘要 `apps/web/docs/media.md`。
- 每个服务一个目录：`apps/services/<name>/`；端口从 `apps/services/docs/ports.md` 领取，不重复占用。
- 平台相关的解析代码放在服务目录下、以平台命名的子目录里，例如 `apps/services/media-resolver/douyin/`；加平台不改其他平台目录。

## 关键规则

### 服务端

- 服务只绑定 `127.0.0.1`；除非用户明确要求并同意加鉴权，不监听局域网。
- `apps/services/data/` 存 Token、临时文件、会话状态和用户主动提供的平台凭据，`.tools/` 存二进制；两者都不进 git。
- 日志不打印完整分享链接、Cookie 值、Token。
- 下载只做字节流复制：不转码、不二次有损压缩；平台源本身可能是压缩/转码版本。
- 任何外部请求都必须走域名白名单；短链跳转逐跳校验，不允许任意 URL 代理。
- 平台接口只做「拿平台公开给匿名访问的数据」，不绕过登录、付费或 DRM；去水印只使用平台提供的干净源，不做像素处理。
- 实况动图需要用户主动提供本人平台 Cookie 时才调用需签名的官方详情接口；凭据只用于读取该用户可见的公开作品，不进日志、不回传前端。
- 第三方解析 API 只能由用户显式配置并确认隐私风险后作为最后兜底；默认关闭，原始分享链接会离开本机，不能静默启用。
- 测试与真实平台解耦：单元测试用固定 HTML / JSON 样本；真实链接验证单独手工做，不写进常规测试。

### 前端

- 数据只存本机 localStorage；所有读写都包 `try/catch`，隐私模式 / 容量满时不能崩。
- 用户输入只通过 `{{ }}` 渲染，**禁止 `v-html`**。
- 加工具必须懒加载（`() => import(...)`），不要把所有工具打进首页主包。
- 改 `apps/web/public/sw.js` 的应用壳 URL 或缓存策略时，**必须递增 `CACHE_NAME`**（当前 `toolbox-v7`）。`apps/android/ui` 不做 Service Worker。
- `apps/web/index.html` 内联主题脚本与 `src/stores/settings.ts` 的键名和判断逻辑**必须一致**，否则首屏会闪。
- 不引入 UI 组件库；图标优先 lucide，其次内联 SVG。
- `lucide-vue-next` 在 `package.json` 里用 tarball URL 锁版本；不要随手改回 `^0.468.0` 后不验证安装。
- 不手改 `pnpm-lock.yaml`；新增依赖前先确认必要性。
- 改 UI 或使用现代 Web API 前，可按需加载 `modern-web-guidance` skill 查相关指南；指南只是参考，不覆盖本项目约束，落地后仍要跑测试和 UI 冒烟。
- 新特性以 Baseline Widely available 为底线；不够 Baseline 时必须特性检测或给轻量回退，不引入 polyfill 依赖。
- 视频解析只调用本机服务或已配置的云端解析服务，不要把链接发给第三方解析 API；去水印只使用平台返回的干净源，不做像素处理。
- `apps/android/ui` 只放 App 专用界面；通用类型、错误映射、格式化、解析客户端放 `packages/media-core`，不要复制 `apps/web/src/views`。
- Web / App 都通过 `packages/media-core` 的 `HttpResolverApi` 调用解析服务，不在 view 里拼 `/api/*`；直链仍走 `/api/direct`。

## 常用命令

```bash
pnpm install        # 安装依赖（根目录一次装完所有 workspace）
pnpm dev:web        # Web 开发服务器（5173）
pnpm dev:android-ui        # App 前端开发服务器（5174）
pnpm dev:api        # 服务开发模式（自动重启）
pnpm start:api      # 前台运行 media-resolver
pnpm build          # 构建 Web + App 两个入口
pnpm build:web      # 只构建 Web
pnpm build:android-ui      # 只构建 App 前端
pnpm preview        # 预览 Web dist
pnpm test           # Web + App + 服务端 + 共享包测试
pnpm typecheck      # 前端 / App / 服务端 / 共享包类型检查
pnpm lint           # 前端 / App / 服务端 ESLint
pnpm format         # Prettier 写入
pnpm format:check   # Prettier 只检查
pnpm smoke          # Web + App 的 Playwright UI 冒烟（需先 build）
pnpm smoke:web      # 只跑 Web
pnpm smoke:android-ui      # 只跑 App
pnpm shot           # 截页面图 / 动效帧
pnpm icons          # 重新生成 PWA 图标
```

本机网络有 IPv6 黑洞，安装依赖或访问平台卡住时用：

```bash
NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection" \
  pnpm install --network-concurrency=1
```

## 服务清单

| 服务           | 目录                           | 端口 | 说明                                                            |
| -------------- | ------------------------------ | ---- | --------------------------------------------------------------- |
| media-resolver | `apps/services/media-resolver` | 8787 | 抖音 / 快手 / B 站视频与图文解析、直链、下载，供 Web / App 调用 |

## 客户端入口

| 入口       | 目录              | 说明                                                       |
| ---------- | ----------------- | ---------------------------------------------------------- |
| Web        | `apps/web`        | 只做直链解析和浏览器下载，另提供 App 下载入口              |
| App 前端   | `apps/android/ui` | Android 完整功能界面（解析、任务、下载、历史、设置）       |
| Android 壳 | `apps/android`    | WebView 加载 App 前端与 parse bundle，内置 ffmpeg，无 Node |
| iOS 壳     | `apps/ios`        | 占位，后续 SwiftUI + AVFoundation                          |

## 环境

- 运行在 Android 手机上的 Ubuntu（aarch64），无显示器；Node 24，pnpm 10。
- `ffmpeg` 已通过 apt 安装；`yt-dlp` 在 `apps/services/.tools/venv`（三个平台都走官方 HTTP 接口，当前未使用）。
- 内存 / CPU 有限：任务并发固定为 1，不要并行跑多个下载、ffmpeg 或 Chromium；用完关掉临时服务。
- 服务按需启动：OpenCode Mobile 的 Ubuntu 被系统回收后进程会停止，不做开机自启。

## 完成标准

改前端或接口时，按顺序执行：

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

改 UI 再加：

```bash
pnpm build && pnpm smoke
```

只改服务端时可只跑服务端检查：

```bash
pnpm -C apps/services/media-resolver test
pnpm -C apps/services/media-resolver typecheck
```

Playwright MCP 只用于开发中的探索式检查，不能替代 `pnpm smoke`。
