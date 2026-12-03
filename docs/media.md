# 视频解析（抖音 / 快手）

## 定位

- 粘贴抖音或快手分享文案，解析标题、作者、封面和时长，下载无水印视频或图文，以及实况动图的静态原图与真实动轨。
- **解析与下载不在浏览器里做**：由本机的 `media-resolver` 服务完成，PWA 只负责界面和任务轮询。
- 服务仓库：`/root/projects/my-app-services/apps/media-resolver`，默认 `http://127.0.0.1:8787`。
- 平台目前支持抖音和快手；代码结构支持按平台继续加适配器。

## 使用前

1. 启动服务：

   ```bash
   cd /root/projects/my-app-services/apps/media-resolver
   pnpm start
   ```

   启动时会打印 Token，并写入 `my-app-services/data/token.txt`。

2. 打开「视频解析」，点状态条右侧的「设置」，填服务地址和 Token，保存。
3. 状态条显示「解析服务已连接」即就绪。服务没启动时页面会给出上面的启动命令。

Token 只保存在本机浏览器 localStorage（键 `toolbox:resolver`），不会上传。

## 交互流程

- 输入框接受完整分享文案、短视频短链和网页长链；服务端自己提取第一个受支持的平台 URL。
  - 抖音：`v.douyin.com` 短链、`douyin.com/video/...` 长链、图文 `note` 链接。
  - 快手：`v.kuaishou.com` 短链、`www.kuaishou.com/short-video/...` 长链、图文图集链接。
- 提交后 `POST /api/resolve` 创建任务，前端每 1 秒轮询 `GET /api/jobs/:id`。
- 解析和下载阶段显示原生 `<progress>`：解析时是不确定进度，下载时是百分比。
- 完成后显示标题、作者、时长、封面；视频一行带「下载」，图文显示缩略图网格并逐张下载。
- 「清空结果 / 取消解析」和离开页面都会调用 `DELETE /api/jobs/:id`，同时删掉临时文件。
- 下载链接是任务级 URL（带短时 Token 和 `Range` 支持），直接用 `<a download>` 流式保存，不先转 Blob，避免手机内存被大文件撑爆。

## 实况动图与凭据

- 抖音 / 快手的「实况 / live 动图」作品，匿名只能拿到静态原图；真实动轨只有官方详情接口提供，且需要你自己的平台 Cookie。
- 在「设置」里可选填抖音 / 快手 Cookie，保存到本机 `media-resolver` 服务（`data/state/credentials.json`，权限 600），不会回传页面，也不会写服务日志。
- 拿到动轨时结果 `kind` 为 `live`，同时有静态图缩略图和「实况动图」视频下载行。
- 拿不到时结果仍是 `images`，静态图照常保留，并显示原因：`NO_CREDENTIAL` / `CREDENTIAL_INVALID` / `CAPTCHA_REQUIRED` / `MOTION_NOT_FOUND`。快手若提示需验证，请先在浏览器打开该作品完成验证，再更新 Cookie。
- 优先使用浏览器里已经通过验证的完整 Cookie；快手需要先过一次验证码。凭据只用于读取你本人可见的公开作品。

## 接口契约

完整版在 `my-app-services/apps/media-resolver/docs/api.md`。前端用到的是：

| 方法   | 路径                               | 说明                           |
| ------ | ---------------------------------- | ------------------------------ |
| GET    | `/health`                          | 判断服务是否启动，不需要 Token |
| POST   | `/api/resolve`                     | `{ text }` → `202 { job }`     |
| GET    | `/api/credentials`                 | 查询凭据配置状态（不含明文）   |
| PUT    | `/api/credentials`                 | 保存平台 Cookie                |
| DELETE | `/api/credentials/:platform`       | 删除平台 Cookie                |
| GET    | `/api/jobs/:id`                    | 任务状态、进度、结果           |
| GET    | `/api/jobs/:id/file?index=&token=` | 下载文件，支持 Range           |
| DELETE | `/api/jobs/:id`                    | 取消并清理                     |

任务状态：`queued` / `resolving` / `downloading` / `ready` / `failed` / `canceled`。

## 错误提示

界面把错误码映射成中文：

| code                   | 用户看到的提示                         |
| ---------------------- | -------------------------------------- |
| `UNSUPPORTED_PLATFORM` | 暂不支持这个平台或链接格式             |
| `INVALID_URL`          | 链接里没有找到作品 ID                  |
| `SHORTLINK_FAILED`     | 短链展开失败                           |
| `RESOLVE_FAILED`       | 作品不存在、已删除，或平台暂时无法解析 |
| `DOWNLOAD_FAILED`      | 媒体下载失败，链接可能已过期           |
| `UNAUTHORIZED`         | Token 不正确，并自动打开设置           |
| `BUSY`                 | 队列已满，稍后再试                     |
| `TIMEOUT`              | 平台响应超时                           |
| 连接失败               | 解析服务未启动，并显示启动命令         |

## 隐私

- 解析时，链接会发送到本机 `127.0.0.1:8787`，再由本机服务访问抖音或快手获取媒体。
- 可选的实况动图 Cookie 保存在本机服务，不进浏览器 localStorage，也不发给第三方。
- 不接入第三方解析 API，链接不会发给其他服务。
- 书签和 JSON 数据仍然只在浏览器里处理，和以前一样。
- 去水印只使用平台返回的无水印源，不做像素擦除；拿不到干净源时明确失败。

## 限制

- 服务必须在本机运行；OpenCode Mobile 的 Ubuntu 被系统回收后服务会停，需要重新启动。
- 只处理匿名可访问的公开内容，不绕过登录、付费或 DRM。
- 图文最多 40 张；单文件上限 512 MB；任务结果保留 60 分钟，过期自动清理。
- 真实平台可能改版，解析失败时先看服务端日志和 `apps/media-resolver/docs/probe-douyin.md` 或 `probe-kuaishou.md`。

## 测试

- `node scripts/test-media.mjs`：URL 归一化、字节 / 时长格式化、错误码文案、任务状态判断。
- `pnpm smoke` 里用本地 mock 服务覆盖：设置保存、健康检查、解析进度、标题 / 作者、下载链接、清空调用 DELETE、图文缩略图、错误映射、服务离线提示。smoke 不访问真实平台。
- 真实链接验证手动做，不作为常规测试。
