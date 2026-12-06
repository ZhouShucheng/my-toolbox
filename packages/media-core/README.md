# media-core

Web 与 App 共用的 TypeScript 核心。当前只有版本常量和类型检查配置，功能在 P1 / P2 逐步加入。

## 放什么

- `MediaPlan` 类型与校验
- `ResolverClient` 接口和 HTTP 实现
- 错误码到中文文案的映射
- 文件大小、时长、日期格式化
- 本地历史记录的数据结构

## 不放什么

- Vue 组件、页面、路由、样式
- 平台解析适配器
- Cookie、Token、下载实现
- Node / 浏览器专用能力

## 命令

```bash
pnpm -C packages/media-core typecheck
```

## 消费方式

```ts
import { MEDIA_CORE_VERSION } from '@my-toolbox/media-core'
```

包直接导出 `src/index.ts`，由 Vite / vue-tsc 消费；当前不需要单独构建产物。
