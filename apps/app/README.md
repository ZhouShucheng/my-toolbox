# 工具箱 App 入口

Android / iOS 共用的完整功能前端入口（Vue 3 + Vite）。这里只做软件内的界面和交互，解析、下载与媒体处理由各自平台负责。

当前状态：**骨架**。只有最小页面，尚未接入媒体解析。

## 计划

- 共享 `packages/media-core` 的类型、错误映射、格式化和解析客户端。
- 完整功能界面：粘贴解析、任务进度、下载、历史、设置、Cookie。
- 构建产物由 Android WebView 加载；iOS 使用原生 SwiftUI，不复用这里的页面。

## 命令

```bash
pnpm -C apps/app dev        # 开发服务器，端口 5174
pnpm -C apps/app build      # 类型检查 + 构建到 dist/
pnpm -C apps/app type-check
pnpm -C apps/app lint
```

在仓库根也可以：

```bash
pnpm dev:app
pnpm build:app
```

## 边界

- 不复制 `apps/web` 的完整页面，Web 入口只保留直链下载。
- 不直接拼解析服务的 URL，统一走 `packages/media-core` 的客户端接口。
- 构建产物被 WebView 读取，`vite.config.ts` 使用相对 `base`，不要改成绝对路径。
