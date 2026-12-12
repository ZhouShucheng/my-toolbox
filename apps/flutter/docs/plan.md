# Flutter 重写执行计划

> 状态：Phase 0 已过（Spike A / A2 / C）。Phase 2 进行中（Android 优先）：错误模型、MediaPlan、下载器、解析宿主与异步桥、解析信息与选择下载、任务队列（暂停 / 恢复）、解析历史、保存到系统下载、主题 token 接口、ffmpeg 合流 / 抽轨、下载项选择与 >2 项 ZIP、固定签名 APK 已完成；通知与前台服务、任务持久化、解析设置、更多主题待做。iOS / Web 分别在 Phase 6 / 7。
> 相关：`architecture.md`（怎么搭）、`capabilities.md`（三端差异）、`theming.md`（主题降级）、`decisions.md`（为什么这么选）。

## 1. 目标

- 用一套 Flutter 代码交付 Android、iOS、Web，Android 为主战场
- 复用现有解析能力：`media-resolver` 的 TypeScript parse bundle（100 KB IIFE），不在 Dart 里重写平台适配器
- 保留现有产品能力：解析、完整下载、合流、抽音频、封面、历史、书签、JSON、主题包、账号与同步
- 体积可观察：不设 APK 硬上限，CI 每次报告；单次明显变胖要说明原因

## 2. 非目标

- 不重写抖音 / 快手 / B 站适配器
- 不改造 Node 服务的部署形态；接口只做向后兼容的小增补（例如可选的 `coverFileName`）
- 不做桌面端（只保留能力层结构）
- 不为了重写而冻结用户明确要求的新功能；新功能只落在 `apps/flutter`，不回填旧 Web / 旧 App
- 不追求「三端能力完全一致」：Web 天然没有后台下载与本地合流

## 3. 不可协商的约束

| 约束               | 落地方式                                              |
| ------------------ | ----------------------------------------------------- |
| 不用 WebView       | 解析走 `flutter_js`；Web 因 CORS 走同源 `/api/direct` |
| 依赖按体积决策     | ≤2 MB 直接用；>2 MB 先确认；体积以 CI 实测为准        |
| 平台差异隔离       | 只在 `lib/capabilities/`，`features` 禁止平台判断     |
| 旧代码不污染新工程 | 独立目录、零 import、旧工程冻结                       |
| 媒体不中转         | 只消费 CDN 直链                                       |

## 4. 阶段

### Phase 0 · 可行性验证（3–5 天）· 决策点

| 任务         | 内容                                                                   | 通过标准                                                                  |
| ------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 0.1          | 安装 Flutter（固定版本），`flutter create --platforms=android,ios,web` | `flutter doctor` 无阻塞项；`flutter run -d web-server` 能在手机浏览器打开 |
| 0.2 Spike A  | `flutter_js` 执行 parse bundle，跑固定样本                             | 输出与 Node 侧样本逐字段一致                                              |
| 0.3 Spike A2 | **异步桥 + 真实网络**：JS 里 `host.request()` 打一次真实平台接口       | 拿到真实响应；UI 无长时间卡顿                                             |
| 0.4 Spike B  | MethodChannel 调 `jniLibs` 里的 ffmpeg 合流一个样本                    | 产物可播放，时长与轨道正确                                                |
| 0.5 Spike C  | Dart 复刻「设置页 + 工具页」，与旧截图并排                             | 字体、间距、描边、抖动纹理达到可接受水平                                  |
| 0.6          | 把结论写进 `docs/compatibility.md`                                     | 记录 shim 清单、坑、版本号                                                |

**Gate**：0.2 / 0.3 / 0.4 / 0.5 任一不过就停下来找用户，**不许换回 WebView**。可选调整：追加 `es2020` bundle 变体、把 `state`/`hash` 改为纯 JS 实现、用后台 isolate 跑解析。

### Phase 1 · 骨架与设计系统（部分完成，主题扩到后续阶段）

- 目录骨架、路由、四 tab Shell（`IndexedStack` 保活）已完成
- `ThemeTokens`（四组：colors / type / metrics / patterns）与像素主题已完成；**8 套内置主题只剩像素（深）**，其余并入 Phase 4
- 通用组件：按钮、输入框、面板、复选框、分段控件、背景纹理已落地；弹窗 / Toast / 空状态 / 加载态按页面需要补
- `lib/capabilities/` 接口与 Android 实现已落地（download / merge / files / parse / probe）；iOS / Web 桩实现按 Phase 6 / 7 补
- 存储层：JSON 文件读写、目录规划、原子写已完成
- 主题包模型与 `.tooltheme` 安装 / 导出未开始（Phase 4）

**退出标准（调整后）**：四个页面可切换；像素主题 golden 通过；`flutter build web` 在 CI 绿。8 套主题改由 Phase 4 验收。

### Phase 2 · 解析与下载（2–3 周）· 价值核心

- Dart 版解析客户端：`MediaPlan` 反序列化、错误码映射、超时与取消
- parse 宿主：JS 侧 `host` 适配器、`URL`/`AbortSignal` shim、`state` 快照注入与回写、Dart 侧哈希（同步通道）
- 异步桥：request id 关联、并发上限、超时、取消、错误透传
- ~~任务状态机（含暂停 / 恢复）~~、并发 1 的分块下载、`.part` 清理、内容类型校验
- `MediaMerger` 接口 + ffmpeg 实现（合流 / 抽轨；封面与分辨率用 `MediaMetadataRetriever`）。ffmpeg 保留默认组件，不再逐个裁剪 API
- 解析结果选择面板：一行式下载项、全选 / 全不选、图片分组选择；超过 2 个下载项打包为 ZIP
- Android 原生层：保存到 Downloads 已完成；**前台服务、通知进度与完成通知待做**
- 历史记录：解析历史与下载历史已完成；**进行中 / 暂停任务尚未持久化**

**Phase 2 剩余任务（按优先级）**：

1. 下载通知 + Android 前台服务（离开页面不被系统杀掉，完成后可点开文件）
2. 进行中 / 已暂停任务落盘，重启后恢复；清理任务临时目录
3. 解析设置：画质上限、文件名模板、平台 Cookie、第三方兜底
4. B 站 DASH 真实场景验证（配 `SESSDATA` 后合流）
5. 下载项选择与 ZIP 的真机回归（图文多图、抽轨、封面）

**退出标准（Android）**：Android 上视频 / 图文 / 实况都能完整下载；音频抽轨可用；杀进程后临时文件能清理；后台下载有通知；`MediaMerger` 的 iOS 实现留空且接口稳定。

### Phase 3 · 书签 / JSON / 工具（1–2 周）

- 把 `packages/toolbox-core` 的书签树 / 回收站 / JSON 语义移植到 Dart：拖拽排序、排序记忆、批量操作、搜索
- 导入导出（浏览器 HTML / 自有 JSON）、云同步客户端
- JSON 校验 / 格式化 / 压缩 / 草稿

**退出标准**：功能清单逐项对齐，纯 Dart 单测覆盖核心逻辑。

### Phase 4 · 设置 / 主题包 / 账号（1–2 周）

- 设置页全量：外观、画质、历史、Cookie、第三方、文件名模板、账号与同步
- `.tooltheme` 安装 / 覆盖确认 / 导出（含字体与授权）/ 卸载回收 / 重名序号
- 字体全局表与引用计数
- `style` 段（JSON）替代 CSS 沙箱；「问 AI」提示词改为输出 JSON

**退出标准**：安装 → 覆盖 → 导出 → 卸载往返通过；换设备还原字体；旧包导入有明确提示。

### Phase 5 · 数据迁移 + Android 验收（1 周）· 发布点

- 迁移输入：旧 Web 的 localStorage（书签 / JSON / 设置）与用户已导出的旧数据文件；旧 App 源码已移除，不再为它新增导出功能
- parity 清单逐项打勾（见第 8 节）
- 重出 golden 基线
- CI 出 `--split-per-abi` APK，固定 `android/app/debug.keystore` 签名以支持覆盖安装，并复制到 `/storage/emulated/0/Download/OpenCode/`

**退出标准**：覆盖安装成功、可迁移的数据不丢、视觉与旧版等价、体积达标。**此后才允许讨论删除旧 Web。**

### Phase 6 · iOS（2–3 周，需 macOS runner）

- `flutter_js` 走系统 JavaScriptCore，复用同一份 bundle 与桥协议
- `MediaMerger` 的 AVFoundation 实现（合流 / 抽轨 / 封面）
- 后台下载（URLSession）、通知、Keychain
- TestFlight 内测

### Phase 7 · Web（1–2 周）

- 解析走同源 `/api/direct`（浏览器无法直连平台接口），不加载 bundle
- 能力降级：无后台下载、无合流、大文件新标签打开
- Service Worker、Cloudflare Pages 部署、体积优化

**退出标准**：PWA 可安装、直链可复制、首屏 ≤ 2 MB gzip。

## 5. 里程碑

| 里程碑    | 时间点       | 判定              |
| --------- | ------------ | ----------------- |
| M0 立项   | Phase 0 结束 | 4 个 Spike 全过   |
| M1 可看   | Phase 1 结束 | 8 套主题 + 四页面 |
| M2 可用   | Phase 2 结束 | 三个平台能下能合  |
| M3 可迁移 | Phase 4 结束 | 数据与主题可搬    |
| M4 可发布 | Phase 5 结束 | 覆盖安装验收      |
| M5 双端   | Phase 6 结束 | iOS 内测          |
| M6 三端   | Phase 7 结束 | Web 上线          |

## 6. 变更控制

- **旧工程冻结**：`apps/web` 只接受发版级修复；旧 Android 客户端已移除（`backup/2026-12-11`）；新功能一律落在 `apps/flutter`
- **单点决策**：Phase 0 未过不进入 Phase 1；Phase 5 未过不删除旧代码
- **依赖变更**：≤2 MB 直接用并在提交说明写用途；>2 MB 先确认；同步更新 `docs/decisions.md`
- **计划变更**：只改本文件，并在 `decisions.md` 追加一条 ADR

## 7. 风险

| 风险                                 | 影响            | 对策                                           |
| ------------------------------------ | --------------- | ---------------------------------------------- |
| QuickJS 缺 Web API（`URL` 等）       | 解析直接失败    | 手写 ~2 KB shim；Phase 0 先验                  |
| 同步接口（`state` / `hash`）无法桥接 | 解析逻辑要改    | 二者改为纯 JS + 快照注入，不改 bundle 语义     |
| 异步桥在 JS↔Dart 间卡 UI             | 体验崩          | 请求 id + isolate 兜底，Phase 0 做真实网络压测 |
| 手机跑 Gradle                        | 构建不可用      | APK 全部交 CI                                  |
| 包体积 3.7 MB → 17 MB                | 体验退化        | split-per-abi、图标 tree-shaking、字体子集     |
| 主题 CSS 沙箱降级                    | 功能缩水        | 提前确认；旧包导入给出明确提示                 |
| iOS 不能带 ffmpeg                    | 与 Android 分叉 | `MediaMerger` 从 Phase 2 就是接口              |

## 8. Parity 验收清单（Phase 5 目标，当前未全部完成）

- 解析：3 平台 × 视频 / 图文 / 实况（含 Cookie 增强路径与匿名降级）
- 下载：单流 + 分块、断点清理、并发 1、流式写盘不整包进内存
- 媒体：合流、抽音频（含抽轨降级）、封面三级候选、实况音频、实测分辨率命名
- 数据：书签树 / 回收站 / 排序记忆 / 导入导出 / 搜索 / 批量操作
- 工具：JSON 校验 / 格式化 / 压缩 / 草稿
- 主题：8 套内置、安装→覆盖→导出→卸载、字体随包、重名序号、AI 提示词
- 系统：账号、书签同步、Cookie 同步、通知、保存到 Downloads

## 9. 每阶段收尾

```text
dart format --output=none --set-exit-if-changed .
flutter analyze
dart test
flutter test
flutter build web
```

改 UI 追加 golden 对比与真机验证。文档在本阶段收尾统一更新一次。
