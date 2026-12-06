# media-core

Web 与 App 共用的 TypeScript 核心。

## 当前导出

- `MediaPlan` / `MediaPlanAsset` / `PlanRequest` 等契约类型
- `ResolverClient` 接口
- `HttpResolver`：调用解析服务 `POST /api/plan`
- `ResolverError`：统一错误码、`action`、`retryable`、`hint`
- `media.ts`：任务 / 直链类型、错误文案、字节 / 时长格式化、平台识别和 URL 工具；Web / App 通过各自的 `utils/media.ts` 重导出

## 放什么

- `MediaPlan` 类型与校验
- 解析客户端接口和 HTTP 实现
- 错误码到中文文案的映射
- 文件大小、时长、日期格式化
- 本地历史记录的数据结构

## 不放什么

- Vue 组件、页面、路由、样式
- 平台解析适配器
- Cookie、Token 存储、下载实现
- Node / 浏览器专用能力

## 使用

```ts
import { HttpResolver } from '@my-toolbox/media-core'

const resolver = new HttpResolver({
  baseUrl: 'http://127.0.0.1:8787',
  token
})

const plan = await resolver.plan({ text: '分享文案', maxHeight: 1080 })
```

`token` 的保存方式由调用方决定：Web 用 localStorage，Android / iOS 由壳注入或存本机安全存储。

## 命令

```bash
pnpm -C packages/media-core typecheck
pnpm -C packages/media-core test
```

包直接导出 `src/index.ts`，由 Vite / vue-tsc / 服务端 tsc 消费；当前不需要单独构建产物。
