# AGENTS.md

面向接手本仓库的 AI agent。这是一个单仓（monorepo）：前端 PWA 工具箱 + 它依赖的本机解析服务。

## 结构

```text
apps/web/                        PWA 工具箱（Vue 3 + Vite，纯前端，端口 5173）
apps/android/                   安卓 App 壳（WebView + 内置 Node 解析服务）
apps/services/media-resolver/    抖音 / 快手 / B 站视频与图文解析、直链、下载服务（127.0.0.1:8787）
apps/services/data/              Token、临时文件、会话状态、平台凭据（不进 git）
apps/services/.tools/            yt-dlp 等二进制（不进 git）
apps/services/docs/              端口分配、服务侧文档
docs/                            文档索引
```

子项目细节见各自的 `AGENTS.md`：

- `apps/web/AGENTS.md`：页面、路由、PWA、书签与 JSON 工具、测试与冒烟
- `apps/services/AGENTS.md`：服务集合约定、凭据、第三方兜底
- `apps/services/media-resolver/AGENTS.md`：抖音 / 快手 / B 站适配器实现要点

## 维护规则（重要）

- **文档只在任务收尾更新一次**：代码、测试、构建通过后（改 UI 再加 smoke），统一更新相关文档并随最后一次提交；纯讨论、调研不改文档。
- 文档记录**当前状态**，不写变更日志；只改受影响章节，不按日期追加“今天改了什么”。之前不能用、后来能用的能力要删掉旧限制。
- 提交前在仓库根跑：`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test`；改 UI 再加 `pnpm build && pnpm smoke`。
- 只做本地提交；当前仓库没有配置远程仓库，不要 `git push`、不要创建 GitHub 仓库。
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
- 改 `public/sw.js` 的应用壳 URL 或缓存策略时，**必须递增 `CACHE_NAME`**（当前 `toolbox-v3`）。
- `index.html` 内联主题脚本与 `src/stores/settings.ts` 的键名和判断逻辑**必须一致**，否则首屏会闪。
- 不引入 UI 组件库；图标优先 lucide，其次内联 SVG。
- `lucide-vue-next` 在 `package.json` 里用 tarball URL 锁版本；不要随手改回 `^0.468.0` 后不验证安装。
- 不手改 `pnpm-lock.yaml`；新增依赖前先确认必要性。
- 改 UI 或使用现代 Web API 前，可按需加载 `modern-web-guidance` skill 查相关指南；指南只是参考，不覆盖本项目约束，落地后仍要跑测试和 UI 冒烟。
- 新特性以 Baseline Widely available 为底线；不够 Baseline 时必须特性检测或给轻量回退，不引入 polyfill 依赖。
- 视频解析只调用本机 `127.0.0.1:8787`，不要把链接发给第三方解析 API；去水印只使用平台返回的干净源，不做像素处理。

## 常用命令

```bash
pnpm install        # 安装依赖（根目录一次装完两个子项目）
pnpm dev:web        # 前端开发服务器
pnpm dev:api        # 服务开发模式（自动重启）
pnpm start:api      # 前台运行 media-resolver
pnpm build          # 前端类型检查 + 构建
pnpm preview        # 预览前端 dist
pnpm test           # 前端 + 服务端单元测试
pnpm typecheck      # 前端 vue-tsc + 服务端 tsc
pnpm lint           # 两个子项目的 ESLint
pnpm format         # Prettier 写入
pnpm format:check   # Prettier 只检查
pnpm smoke          # Playwright UI 冒烟测试（需先 build）
pnpm shot           # 截页面图 / 动效帧
pnpm icons          # 重新生成 PWA 图标
```

本机网络有 IPv6 黑洞，安装依赖或访问平台卡住时用：

```bash
NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection" \
  pnpm install --network-concurrency=1
```

## 服务清单

| 服务           | 目录                           | 端口 | 说明                                                                   |
| -------------- | ------------------------------ | ---- | ---------------------------------------------------------------------- |
| media-resolver | `apps/services/media-resolver` | 8787 | 抖音 / 快手 / B 站视频与图文解析、直链、下载，供 PWA `/media` 页面调用 |

## 环境

- 运行在 Android 手机上的 Ubuntu（aarch64），无显示器；Node 24，pnpm 10。
- `ffmpeg` 已通过 apt 安装；`yt-dlp` 在 `apps/services/.tools/venv`（当前用不到，留给后续 B 站）。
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
