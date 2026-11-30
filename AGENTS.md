# AGENTS.md

这个文件面向后续接手项目的 AI agent 和开发者。`README.md` 面向使用者，本文件记录**怎么改、为什么这样改、改完检查什么**。

## 维护规则（重要）

- 每次修改代码后，如果涉及**命令、架构、依赖、PWA/缓存策略、存储键、部署方式、已知问题**，必须在同一次改动中更新本文件。
- 在文末「变更记录」追加一条：日期 + 摘要（不必逐文件，写清楚行为变化即可）。
- 不要只改代码不改文档；也不要只改 README 而漏掉 AGENTS.md。
- 提交前至少跑 `pnpm test` 和 `pnpm build`。
- 当前仓库**没有配置远程仓库**。未经用户明确要求，不要 `git push`、不要创建 GitHub 仓库。

## 项目概览

- 一个自用的 **JSON 工具 PWA**：格式化、压缩、校验，纯前端、数据不上传。
- 目标：手机 / 电脑浏览器可用，可安装到 Android / iOS 主屏幕，离线可用。
- 当前只有 **JSON 格式化** 一个工具；后续加工具时再抽「工具注册表 + 懒加载」，不要提前过度设计。
- 不用后端；数据只存在本机。

## 技术栈

| 用途 | 选择 |
|---|---|
| 框架 | Vue 3 + TypeScript（`<script setup>`） |
| 构建 | Vite 6 |
| 路由 | Vue Router 4，**hash 模式** |
| 状态 | Pinia 3（仅主题） |
| 图标 | `lucide-vue-next` 0.468（已标记废弃，后续可迁 `@lucide/vue`） |
| PWA | 手写 `public/sw.js` + `public/manifest.webmanifest` |
| 样式 | 原生 CSS + CSS 变量，无 UI 库 |
| 包管理 | pnpm 10.18.3 |
| Node | >= 22.18（测试脚本直接用 Node 原生 TS 支持） |

`lucide-vue-next` 在 `package.json` 里用 tarball URL 锁版本，是因为本机网络对 registry 元数据请求不稳定；不要随意改回 `^0.468.0` 后不验证安装。

## 常用命令

```bash
pnpm install        # 安装依赖
pnpm dev            # 开发服务器
pnpm test           # JSON 工具函数测试（Node 原生跑 TS）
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
│   └── test-json.mjs          # JSON 工具函数测试
├── src/
│   ├── App.vue                # 应用壳：顶栏、主题按钮、页脚
│   ├── main.ts                # 挂载 + 生产环境注册 SW
│   ├── router/index.ts        # hash 路由
│   ├── stores/settings.ts     # 主题 + localStorage
│   ├── utils/json.ts          # 解析 / 格式化 / 压缩 / 语法校验
│   ├── views/JsonToolView.vue # 唯一工具页面
│   └── styles/main.css        # 设计变量、布局、深色模式、响应式
├── vite.config.ts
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
              └─ RouterView → JsonToolView.vue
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
- 格式化/压缩后记录 `formattedFrom`；输入或选项再变化会清空旧输出，避免复制到过期结果。
- 所有 localStorage 读写都包 `try/catch`，隐私模式/存储满时不能崩。

### PWA

- `public/manifest.webmanifest`：`display: standalone`、`id: "/"`、192/512/maskable 图标。
- `public/sw.js`：
  - 安装时预缓存应用壳（`./`、`index.html`、manifest、图标）。
  - 页面导航：**网络优先**，失败回退缓存 `index.html`。
  - 同源静态资源：**缓存优先 + 后台更新**（stale-while-revalidate）。
  - 只处理同源 `GET`。
- `src/main.ts` 只在 `import.meta.env.PROD` 注册 SW，开发环境不注册。
- 改动应用壳 URL 或缓存策略时，**必须递增 `CACHE_NAME`**（如 `json-toolbox-v2`）。
- 以后加后端 API：在 `sw.js` 里排除 `/api/` 等路径，不要缓存接口响应。
- 当前假设部署在域名根路径 `/`。如果改到子路径：同步改 `index.html` 的 manifest 链接、manifest 的 `start_url`/`scope`、SW 注册的 `BASE_URL`。
- iOS 限制：必须 Safari「添加到主屏幕」；无后台同步/蓝牙等；存储可能被系统回收。

### 样式与响应式

- 内容最大宽度 1120px；顶栏内部也限制在 1120px。
- 断点：`820px` 以下编辑区单列；`560px` 以下按钮铺满、隐藏次要提示。
- 使用 `env(safe-area-inset-*)` 适配刘海和底部手势区。
- 编辑区固定高度（桌面 360px / 移动 260px，最大 60-70vh）+ 内部滚动，避免大 JSON 把页面撑长。
- 移动端 textarea 字号 16px，避免 iOS 聚焦自动放大。
- 深色模式通过 `prefers-color-scheme` + 手动切换，`color-scheme` 同步设置。
- 动效遵循 `prefers-reduced-motion`。

### 可访问性

- 主题按钮有 `aria-label`，缩进按钮有 `aria-pressed`，状态条 `role="status"` + `aria-live="polite"`。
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

## 本机环境注意（OpenCode Mobile）

- 运行在 Android 手机上的 Ubuntu，无显示器、无 Chromium。
- Node 的 DNS 会同时返回 IPv6；本机 IPv6 不通，表现为 npm/pnpm 请求超时。安装依赖时用上面的 `NODE_OPTIONS` + 单连接。
- 没有无头浏览器，UI 交互无法自动化点测；以类型检查、构建、函数测试、`curl` 静态资源验证为主。改动 UI 后要说清楚哪些没在浏览器里验证。
- 不要在手机上跑 Gradle / Android SDK / 大型构建；这个项目只做 Web/PWA。
- 本地服务器只绑定 `127.0.0.1`。

## 验证清单

每次改完至少执行：

```bash
pnpm test
pnpm build
```

涉及 PWA / 部署时再执行：

```bash
pnpm preview --host 127.0.0.1 --port 4173
curl -I http://127.0.0.1:4173/
curl -I http://127.0.0.1:4173/manifest.webmanifest
curl -I http://127.0.0.1:4173/sw.js
curl -I http://127.0.0.1:4173/icons/icon-192.png
```

手动验证项（有浏览器时）：

- 格式化 / 压缩 / 校验 / 错误行列号
- 复制、下载、导入、拖拽
- 刷新后草稿还在；输入变化后旧输出被清空
- 主题三态切换；刷新不闪
- 手机宽度单列布局；桌面双列
- 安装到主屏幕；断网后重新打开仍可用

## 已知限制 / 待办

- `lucide-vue-next` 已废弃，后续迁移到 `@lucide/vue`（需同步改 import）。
- SW 缓存版本靠手动递增；旧 hash 资源会留在缓存里，暂未做容量清理。
- 没有 ESLint / Prettier；靠 `vue-tsc` 和约定。
- 没有无头浏览器 UI 测试。
- 只有一个工具，尚未抽工具注册表；加第二个工具时再做。
- manifest 没有 screenshots，安装弹窗较基础。
- 数据只在本机，导出仅支持下载当前结果，没有完整备份/恢复。
- iOS 状态栏样式固定为 `default`，深色模式下由系统决定。

## 变更记录

- **2026-11-30**：初始版本。
  - Vue 3 + Vite + TS + hash 路由 + Pinia；JSON 格式化/压缩/校验/排序/文件导入导出/草稿/深色模式。
  - 手写 service worker + manifest + 图标生成脚本。
  - 自写 JSON 语法校验器，提供行/列错误定位与 512 层深度保护。
  - 添加 `scripts/test-json.mjs`、`pnpm test`、本文件。
  - 顶栏内容居中、缩进按钮 `aria-pressed`、manifest 增加 `id` / `categories`。
  - 建立本地 git 提交（无远程仓库）。
- **2026-11-30**：收尾优化。
  - 输入或缩进/排序选项变化时清空旧输出，避免复制过期结果。
  - 编辑区固定高度 + 内部滚动，避免大 JSON 撑长页面。
  - `.gitignore` 补充 `.env` / `*.tsbuildinfo` 规则。
