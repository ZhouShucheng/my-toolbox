# 长期架构与执行计划

- 状态：执行中（P0 / P1 / P2 完成；P3 客户端与本机验证完成，云端待定）
- 目标：Web 免费直链；Android / iOS 软件提供完整功能；解析只维护一份。

## 0. 当前建议顺序

1. **回归验证新 APK**：共享客户端迁移后的真机回归（默认模板下载、音频、通知、直接打开、历史、B 站 1080P）。
2. **云端解析**：选 VPS / 容器 / Cloudflare Tunnel，部署 `ALLOW_SERVER_DOWNLOAD=0` 服务，用不同公网 IP 跑 `verify-bilibili.mjs`。
3. **公网 Web**：把 `apps/web/dist` 部署到 Cloudflare Pages，验证 HTTPS、PWA、CORS 和直链保存。
4. **Android 瘦身**：P4 的 `MediaEngine`，评估云端解析 + 原生合流，减少 Node / ffmpeg 依赖。
5. **iOS**：先用 SwiftUI 验证 `/api/plan` + AVFoundation 合流，再决定 MVP。
6. **发布与 CI**：GitHub Actions、Release APK、TestFlight。

原则：云端解析和公网 Web 先落地，再投入 Android 瘦身与 iOS；不要同时开三条战线。

## 1. 已确认的决策

1. **云端解析只返回下载地址**，不代理媒体字节；视频 / 音频 / 图片流量由用户设备直连平台 CDN。
2. Web 只做直链下载；完整功能只在软件里。
3. 不维护两套完整前端；采用「一个共享核心 + 两个前端入口」。
4. Android 继续保留内置 Node 作为短期方案；长期可切到云端解析 + 原生媒体处理。
5. iOS 使用云端解析 + SwiftUI + AVFoundation，不嵌入 Node / ffmpeg 可执行文件。
6. 契约优先：先把 `MediaPlan` 定下来，再接客户端。
7. 先做结构、契约和前端拆分，不急着写 iOS 界面。

## 2. 目标架构

```text
                    ┌─────────────────────────────┐
                    │ 云端解析服务（Node/TS）      │
                    │ /api/plan → MediaPlan       │
                    │ 只返回 URL，不转发媒体字节   │
                    └──────────────┬──────────────┘
                                   │
          ┌────────────────────────┼────────────────────────┐
          │                        │                        │
     Web（直链）              Android App                iOS App
     浏览器下载               WebView + 原生媒体           SwiftUI + AVFoundation
     零媒体流量               MediaMuxer / ffmpeg          URLSession + AVAssetWriter
```

职责边界：

- **解析**：只有服务端一份 TypeScript 适配器。
- **媒体**：各平台原生实现，不共享代码。
- **界面**：Web、Android、iOS 各自实现，不强行共用页面。
- **契约**：`MediaPlan`、错误码、文件名由服务端统一输出。

## 3. 目录结构

当前：

```text
apps/
  web/                         Web 入口：直链 + JSON / 书签
  app/                         Android 完整功能前端
  android/                     WebView + 内置 Node，加载 apps/android/ui/dist
  ios/                         方案占位，无工程
  services/media-resolver/     解析服务
packages/
  contract/                    MediaPlan JSON Schema + 契约测试
  media-core/                  共享类型、错误、格式化、HttpResolver
docs/
  roadmap.md                   本计划
```

目标：

```text
apps/
  web/                         Web 入口：只直链 + App 下载 CTA
  app/                         Android 前端入口：完整功能
  android/                     Android 壳（加载 apps/android/ui）
  ios/                         iOS SwiftUI 客户端
  services/media-resolver/     解析服务（本地 / 云端同一份代码）
packages/
  contract/                    MediaPlan JSON Schema / OpenAPI
  media-core/                  TS 类型、错误映射、格式化、解析客户端
docs/
  roadmap.md
```

当前缺口：

- App 页面仍通过 `apiFetch` 直连 `/api/resolve` / `/api/jobs`；P3 要收敛到共享客户端。
- 没有 `MediaEngine` 抽象，ffmpeg 调用仍在服务端。
- `/api/direct` 还没有改成由 `MediaPlan` 映射。
- B 站云端 1080P 签名地址是否绑 IP 尚未验证。
- iOS 只有方案占位，没有工程。

## 4. MediaPlan 契约（草案）

```json
{
  "planVersion": 1,
  "platform": "bilibili",
  "kind": "video",
  "title": "示例视频",
  "author": "示例作者",
  "cover": "https://example.com/cover.jpg",
  "publishedAt": 1796242781624,
  "durationMs": 120000,
  "fileName": "B站_作者_标题_20261206_1080p.mp4",
  "archiveBase": null,
  "format": "dash",
  "requiresMerge": true,
  "authRequired": false,
  "expiresAt": 1796499999,
  "notices": [],
  "assets": [
    {
      "role": "video",
      "url": "https://example.com/video.m4s",
      "fetchUrl": null,
      "codec": "avc1",
      "width": 1920,
      "height": 1080,
      "size": 0,
      "headers": { "referer": "https://www.bilibili.com/" }
    },
    {
      "role": "audio",
      "url": "https://example.com/audio.m4s",
      "fetchUrl": null,
      "codec": "mp4a",
      "size": 0
    }
  ]
}
```

约定：

- `format`：`progressive` / `dash` / `image` / `live`。
- `assets[].role`：`video` / `audio` / `image`。
- `fetchUrl` 只对浏览器有意义；原生客户端忽略。
- `headers` 是需要附加的请求头，可能为空。
- 文件名、`archiveBase` 由服务端生成，客户端不再实现模板。
- 旧 `/api/direct` 保留，逐步映射到 `MediaPlan`，避免一次性破坏 Web。

## 5. 阶段与任务

### P0：结构占位与决策落地（已完成）

- [x] 新建 `apps/android/ui/`，放最小 Vite + Vue 骨架和 README。
- [x] 新建 `apps/ios/README.md` 占位，说明后续 SwiftUI 方案。
- [x] 新建 `packages/contract/README.md` 和 `schema/` 目录占位。
- [x] 新建 `packages/media-core/README.md` 和 `src/index.ts` 占位。
- [x] 更新 `pnpm-workspace.yaml`：加入 `apps/android/ui`、`packages/*`。
- [x] 根 `package.json` 增加 `dev:android-ui`、`build:web`、`build:android-ui`。
- [x] 根 `AGENTS.md` 更新目录结构。
- [x] 新建 `apps/android/ui/AGENTS.md`、`apps/ios/AGENTS.md`、`packages/AGENTS.md`。
- [x] 新建 `apps/android/AGENTS.md`。

验收：`pnpm install`、`pnpm -C apps/android/ui build`、`pnpm -C packages/media-core typecheck` 通过。

### P1：契约与解析接口（进行中）

- [x] 在 `packages/contract/schema/media-plan.schema.json` 定义 `MediaPlan`。
- [x] 在 `packages/media-core` 提供 TS 类型、`ResolverClient` 接口、`HttpResolver`、错误映射。
- [x] 服务端新增 `POST /api/plan`，内部复用现有 resolve 结果。
- [x] 输出 `assets`、`requiresMerge`、`headers`、`fileName`；`expiresAt` 暂缺省。
- [ ] `/api/direct` 改成由 `/api/plan` 映射，保持旧字段兼容（推迟到 P2，避免破坏 Web）。
- [x] 契约单测：progressive / dash / images / live / extractAudio。
- [ ] 验证云端解析 B 站 1080P 的签名地址是否绑 IP；需要先部署云端服务，未验证前 B 站 1080P 仍视为风险。

验收：`/api/plan` 可返回 MediaPlan，schema、类型、服务端映射和客户端调用有测试；Web 仍走 `/api/direct`，客户端迁移在 P2 / P3 / P5。

### P2：前端拆分（完成）

- [x] `apps/web` 删除完整模式、`appMode` 分支、Cookie / 第三方 / 模板 / 历史入口。
- [x] `apps/web` 只保留直链结果、质量设置、App 下载 CTA。
- [x] `apps/android/ui` 实现 App 专用界面：完整结果、任务进度、历史、Cookie、模板。
- [x] `packages/media-core` 共享类型、错误文案、格式化、平台识别；Web / App 通过 `utils/media.ts` 重导出。
- [x] `apps/android/ui` 使用 App 专用布局；完整页面从 Web 移出，Web 页面重写为直链版。
- [x] 构建：`pnpm build:web`、`pnpm build:android-ui`；根 `pnpm build` 构建两者。
- [x] Android 构建复制 `apps/android/ui/dist` 到 `assets/web`；APK 已重新构建验证。
- [x] Web smoke / App smoke 分开；`pnpm smoke` 依次跑两个。

说明：历史、文件名模板、任务事件流和 Blob 保存留在 `apps/android/ui` 内部（只有 App 使用），没有放进 `packages/media-core`。

真机已验证：默认 / 自定义模板的文件名与扩展名、音频 `.m4a` MIME、原生流式保存、下载进度通知常驻、点击完成通知直接打开播放器 / 相册。下载文件不走系统下载管理器，避免文件名被改写。

验收：Web 包不含完整模式代码；App 包不含直链 CTA；Android 加载 `apps/android/ui/dist`。

### P3：共享解析客户端与云端验证（客户端 / 本机完成）

- [x] `ResolverClient.plan` / `HttpResolver` / `MediaPlan` 类型已在 P1 完成。
- [x] `packages/media-core` 增加统一 `ResolverApi`：health、config、credentials、third-party、direct、plan、resolve、job、事件流、取消、改名、文件 URL；统一带 Token 和错误映射。
- [x] `watchJob` / `parseJobStreamLine` 移到 `packages/media-core/src/job-stream.ts`，App 保留重导出。
- [x] `apps/android/ui/src/views/MediaView.vue` 改用 `HttpResolverApi`，删除页面里的 `apiFetch` 和裸 `/api/*` 路径。
- [x] `apps/web/src/views/MediaView.vue` 改用同一客户端的 `direct` / `config` / `health`。
- [x] 单测：mock fetch 覆盖鉴权、错误码、接口路径；Web / App smoke 全通过。
- [x] 验收方式：`grep -R "'/api/" apps/web/src apps/android/ui/src` 无结果（接口路径只留在客户端内部）。
- [x] 本机部署 `media-resolver`，默认只监听 `127.0.0.1`。
- [x] 本机同 IP 验证 B 站 1080P：`verify-bilibili.mjs` 对给定链接的视频 / 音频均返回 206；同时修正了 B 站 CDN 对 `user-agent` 的要求。
- [x] 云端部署 `media-resolver`：Render Free，`ALLOW_SERVER_DOWNLOAD=0`、Bearer Token、限流、域名白名单。
- [x] 跨公网 IP 验证 B 站签名地址：设备与 Render 不同 IP，1080P 视频 / 音频仍 206，未绑定解析服务器 IP。

验收：Web / App 只通过共享客户端访问解析服务；Android 在内置 Node 与云端之间只改 `baseUrl`；B 站风险有明确结论。

### P3.5：云端解析与公网 Web（2–3 天，取决于部署条件）

- [x] 选定优先方案：Render Free（不绑卡、会休眠）；备选 Koyeb / Oracle。
- [x] 部署前准备：`RESOLVER_TOKEN` 环境变量、120 秒冷启动超时、Dockerfile、`.dockerignore`、`render.yaml`。
- [x] 在 Render 创建免费 Web Service：`https://my-toolbox-resolver.onrender.com`，`/health` 200。
- [x] 跨 IP 验证：抖音、快手在 Render 上可用；抖音云端探测失败时下发播放地址，手机跟随 302 后 206；快手视频 / 音频 206。
- [x] 跨 IP 验证 B 站：412 来自机房 IP 缺少 `buvid` 指纹；补上匿名指纹并原样发送 `SESSDATA` 后，云端返回 1920×1080 DASH，连续 4 次 `/api/plan` 均 200，跨 IP 视频 / 音频 206。Cookie 失效时回落到匿名 480p。
- [x] 三个平台都能走云端：抖音、快手、B 站 1080P 均验证可用；B 站 1080P 依赖有效 `BILIBILI_COOKIE`，本机 App 不依赖它。
- [x] 部署 Web 到 Cloudflare Pages：`https://my-toolbox-dm8.pages.dev`，`/api/*` 由 Pages Worker 同源转发到 Render。
- [x] 验证 HTTPS、PWA、Service Worker、CORS 和三个平台直链：抖音 1080p、快手、B 站 720p 都可解析；断网重载仍能打开视频直链页。
- [x] Render 的 `ALLOWED_ORIGINS` / `DIRECT_PROBE_ORIGIN` 已设为该域名；Token 只存浏览器 localStorage，不进构建产物。
- [x] Web 自动部署：push `main` 后 GitHub Actions 构建并上传 Cloudflare Pages；Render 侧仍由 `render.yaml` 自动部署。
- [x] 云端抖音下载：Render 探测不到播放接口时，由 Pages 边缘函数 `/api/edge-redirect` 代跟 302，Web 恢复「保存文件」；媒体字节仍由设备直连 CDN。

验收：公网 Web 能直链下载；云端解析服务只返回地址、不代理媒体；B 站风险有跨 IP 结论。

### P3.6：账号与数据同步（已实现）

小规模多用户：邀请码注册、会话登录、书签与平台 Cookie 同步，继续用免费额度。

- [x] 后端骨架：`users` / `sessions` / `invites` / `user_data`、scrypt 密码、会话 Cookie / Bearer、邀请码、登录限流、`/api/auth/*`、书签与 Cookie 同步接口；`file:` 数据库单测通过。
- [x] Web：默认解析地址改同源，`_worker.js` 转发 `/api/*` 并透传 `Set-Cookie`；顶栏设置弹窗集中管理账号与同步，书签防抖上传与 409 冲突选择。
- [x] 云端启用：Turso（Singapore），`AUTH_ENABLED=1`、`TURSO_*`、`INVITE_CODES`、`SYNC_ENCRYPTION_KEY`、`TRUST_PROXY=1`；线上验证登录与同步。
- [x] App：底部解析 / 书签 / 工具 / 设置四个标签；书签管理、JSON 格式化与 Web 对齐；账号登录、书签同步（与 Web 互通）、Cookie 同步（获取 / 上传 / 删除云端副本）。
- [x] 安全：登录限流、CORS 追加 `http://127.0.0.1:18787`、Cookie 仅 App scope、服务端加密。
- [ ] 后续：删除账号与级联清理。

本机模式保持无登录；不拆网关 / BFF；不做端到端加密和 CRDT。细节见 [`accounts-sync.md`](accounts-sync.md)。

验收：Web / App 可注册登录；两台设备书签同步；Cookie 同步后另一台设备能解析 B 站 1080P；本机模式行为不变。

### P4：Android 对齐（3–5 天）

- [ ] 抽 `MediaEngine` 接口：`merge`、`extractAudio`、`probe`、`cover`。
- [ ] ffmpeg 实现 + 可选 MediaMuxer 实现。
- [ ] 解析服务去掉对 ffmpeg 路径的硬编码依赖，统一走引擎接口。
- [ ] 评估云端解析 + MediaMuxer 的 APK 体积（目标 15 MB 内）。
- [ ] 保留内置 Node 作为离线 / 短期方案，标记为可移除。

验收：Android 完整功能在两种解析来源下一致；APK 体积目标可选。

### P5：iOS 可行性验证（3–5 天）

- [ ] 确认 Apple Developer 账号 / 真机签名方式（TestFlight 必需）。
- [ ] `apps/ios` 建 SwiftUI 最小工程。
- [ ] URLSession 调 `/api/plan`。
- [ ] AVAssetWriter / AVAssetExportSession 合流 B 站 DASH。
- [ ] 保存到「文件」/「照片」。
- [ ] Keychain 存 Cookie；B 站 1080P / 实况走本机请求或显式同意。
- [ ] 真机验证：抖音、快手、B 站 720P / 1080P、封面、音频、实况。

验收：iOS 不依赖 Node / ffmpeg，能完成一条 1080P DASH 下载合流。

### P6：iOS MVP（2–3 周）

- [ ] 粘贴链接、解析、任务列表、进度、取消。
- [ ] 下载、合流、抽音频、封面、文件名。
- [ ] 历史记录、设置、Cookie / Keychain。
- [ ] 实况动图 → Live Photo。
- [ ] 后台下载（URLSession background）。
- [ ] 保存到照片 / 文件；分享。

验收：TestFlight 可安装，覆盖主要平台和格式。

### P7：发布与 CI（持续）

- [ ] GitHub Actions：format / lint / typecheck / test / build；Web 部署；Android APK 构建。
- [ ] 解析服务部署（限流、鉴权、`ALLOW_SERVER_DOWNLOAD=0`）。
- [ ] Android Release APK / GitHub Releases。
- [ ] iOS TestFlight。
- [ ] 契约测试在三个客户端共用。
- [ ] 文档收尾（见第 8 节）。

## 6. 关键风险

1. **B 站签名 URL 绑 IP**：云端解析后设备下载可能 403。P3 部署云端后必须真实验证；失败则 B 站改客户端本地请求。
2. **iOS 合流**：AVFoundation 对 fMP4 的支持要真机验证；不行再考虑 LGPL 动态库，不执行二进制。
3. **Cookie 隐私**：B 站 1080P / 实况 Cookie 默认留设备；上云必须显式同意且不落盘。
4. **云端滥用**：解析接口要 Token / 限流；媒体仍然直连。
5. **双解析路径**：Android 内置 Node + iOS 云端可能行为不一致；长期统一到云端，Node 只做离线兜底。
6. **两套 UI 漂移**：共享核心、不共享页面；用契约测试和 smoke 防回归。
7. **空目录占位**：git 不跟踪空目录，必须放 README 或 `.gitkeep`。

## 7. 验收标准（整体）

- Web 只直链；`ALLOW_SERVER_DOWNLOAD=0` 时无法调用 `/api/resolve`。
- App 不再要求用户填服务地址 / Token。
- Android、iOS 都只依赖 `MediaPlan`，不复制解析器。
- 服务端不转发媒体字节。
- `pnpm format:check` / `lint` / `typecheck` / `test` / `build` / `smoke` 通过。
- 文档与目录一致。

## 8. 文档更新清单

- [x] 根 `AGENTS.md`：目录、服务、云端 / App 边界。
- [x] `apps/web/AGENTS.md`：只直链，不再提完整模式。
- [x] `apps/android/ui/AGENTS.md`：App UI 规则、共享 core、构建方式。
- [x] `apps/android/AGENTS.md`：端口、内置 Node、MediaEngine、APK 构建。
- [x] `apps/ios/AGENTS.md`：SwiftUI、AVFoundation、无 Node / ffmpeg。
- [x] `packages/AGENTS.md`、`packages/contract/AGENTS.md`、`packages/media-core/AGENTS.md`。
- [x] `apps/services/media-resolver/AGENTS.md`：`/api/plan`、计划模式。
- [x] `packages/contract/README.md`、`packages/media-core/README.md`：实际契约与客户端用法。
- [x] `docs/roadmap.md`：本计划。
- [x] `apps/web/docs/architecture.md`、`media.md`、`testing.md`。
- [x] 根 `README.md`、`apps/services/README.md` 的目录与架构说明。

## 9. 执行顺序

1. P0 结构占位 + workspace + AGENTS（已完成）。
2. P1 契约 + `/api/plan`（已完成）。
3. P2 前端拆分 + Android 真机下载修复（已完成）。
4. P3 共享 API 客户端 + 本机部署与 B 站同 IP 验证（已完成）。
5. P3.5 云端解析 + 公网 Web（已完成）。
6. P3.6 账号与数据同步（已完成；剩余账号删除，见 [`accounts-sync.md`](accounts-sync.md)）。
7. P4 Android 媒体处理引擎与体积优化。
8. P5 / P6 iOS 可行性验证与 MVP。
9. P7 发布与 CI。

原则：**先把接口调用收敛到共享客户端并验证云端，再谈原生媒体引擎和 iOS；不要先写 iOS UI。**
