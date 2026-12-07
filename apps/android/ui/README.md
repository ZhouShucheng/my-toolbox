# 工具箱 App 入口

Android 完整功能前端（Vue 3 + Vite），由 WebView 加载。Web 只做直链；iOS 使用原生 SwiftUI，不加载这里的页面。完整下载、任务进度、历史、书签、JSON 工具、账号同步和设置都在这里；底部标签分为解析 / 书签 / 工具 / 设置。

## 功能

- 粘贴抖音 / 快手 / B 站分享文案，提交到 App 内的本地解析接口。
- 任务事件流接收进度，断开后自动降级为轮询。
- 完整结果：标题、作者、封面、实测分辨率、视频 / 音频 / 图片行。
- 下载视频、图片、封面；图文可多选并打包 ZIP。
- 下载历史（本机 localStorage）、画质上限、平台 Cookie、第三方兜底、文件名模板。
- 服务地址和 Token 由本地接口层自动配置（页面同源 + 本地占位 Token），界面不要求用户手填；媒体解析与本机下载不依赖登录。
- 书签管理：导入 / 导出浏览器书签 HTML、文件夹、排序、搜索、拖动、批量操作和回收站，和 Web 共用同一套数据结构。
- 工具：JSON 格式化、压缩、校验，支持缩进、键排序、草稿和文件导入导出。
- 设置：登录云端账号后可同步**书签**（与 Web 互通）和**平台 Cookie**（仅 App，加密上传）；默认关闭，删除云端副本后同步随之关闭。

## 命令

```bash
pnpm -C apps/android/ui dev        # 开发服务器，端口 5174
pnpm -C apps/android/ui build      # 类型检查 + 构建到 dist/
pnpm -C apps/android/ui test       # 媒体工具函数 + 本地接口任务流测试
pnpm -C apps/android/ui smoke      # Playwright UI 冒烟（需先 build）
pnpm -C apps/android/ui type-check
pnpm -C apps/android/ui lint
```

在仓库根也可以：

```bash
pnpm dev:android-ui
pnpm build:android-ui
pnpm smoke:android-ui
```

## 边界

- 类型、错误映射、格式化和 `HttpResolverApi` 来自 `packages/media-core`；书签 / 回收站 / JSON 纯函数来自 `packages/toolbox-core`；不复制平台解析适配器。
- 页面不拼 `/api/*` 路径，全部通过共享客户端调用；事件流也走客户端的 `watchJob`。
- 构建产物被 Android WebView 读取，`vite.config.ts` 使用相对 `base`，不要改成绝对路径。
- iOS 使用原生 SwiftUI，不加载这里的页面；这里主要服务 Android WebView。
- 用户在 App 内可直接下载文件；WebView 的 Blob 保存交给 `window.ToolboxNative.saveBase64`。
