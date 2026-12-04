# 视频解析（抖音 / 快手 / B 站）

## 定位

- 粘贴抖音或快手分享文案，解析标题、作者、封面和时长，下载无水印视频或图文，以及实况动图的静态原图与真实动轨。视频和实况结果还可以单独下载封面。
- **解析与下载不在浏览器里做**：由本机的 `media-resolver` 服务完成，PWA 只负责界面和任务轮询。
- 服务目录：`apps/services/media-resolver`（与本前端同属单仓），默认 `http://127.0.0.1:8787`。
- 平台目前支持抖音、快手和 B 站；代码结构支持按平台继续加适配器。B 站支持视频、分 P、图文动态、视频分享动态和转发动态。

## 使用前

1. 启动服务：

   ```bash
   cd /root/projects/my-toolbox
   pnpm start:api
   ```

   启动时会打印 Token，并写入 `apps/services/data/token.txt`。

2. 打开「视频解析」，点状态条右侧的「设置」按钮，在弹窗里填服务地址和 Token，保存。
3. 状态条显示「解析服务已连接」即就绪。服务没启动时页面会给出上面的启动命令。

设置弹窗里还有两个子窗口：

- 「Cookie 配置」：抖音 / 快手 / B 站 Cookie 和清除凭据。
- 「第三方 API」：第三方兜底地址、密钥、启用开关和隐私确认。

每个按钮右侧的「?」点击弹出小窗说明；Cookie 的「?」包含平台凭据用途和获取 Cookie 的步骤。小窗点外面或按 Esc 关闭。子窗口里改完点「完成」回到设置弹窗，再点「保存设置」生效。

Token 只保存在本机浏览器 localStorage（键 `toolbox:resolver`），不会上传。

## 交互流程

- 输入框接受完整分享文案、短视频短链和网页长链；服务端自己提取第一个受支持的平台 URL。
  - 抖音：`v.douyin.com` 短链、`douyin.com/video/...` 长链、图文 `note` 链接。
  - 快手：`v.kuaishou.com` 短链、`www.kuaishou.com/short-video/...` 长链、图文图集链接。
- 提交后 `POST /api/resolve` 创建任务，前端每 1 秒轮询 `GET /api/jobs/:id`。
- 解析和下载阶段显示原生 `<progress>`：解析时是不确定进度，下载时是百分比。
- 完成后显示标题、作者、时长、封面；视频和实况的媒体列表第一行为封面，显示为「封面（原图）」「封面（抽帧）」或「封面（缩略图）」，后面跟实测分辨率，文件名以作品标题开头。
- 视频条目显示的分辨率由服务下载完成后用 `ffprobe` 实测得到，不是平台元数据里的原始分辨率；文件名也带同样的实测分辨率。
- 视频一行带「下载」，同时会多一行「音频」提供 `<标题>_音频.m4a` 下载；平台直接给音频流时显示「音频（AAC）」，从视频无损抽轨时显示「音频（AAC_抽轨）」。图文显示缩略图网格并逐张下载，普通图文没有音频行。
- 实况动图的每个动图片段也会附带一行抽轨音频；快手实况即使拿不到动图轨，只要平台给了音轨也会提供「音频（AAC）」。
- 实况作品的时长按动图片段实际长度显示（抖音动图常见只有 2–3 秒）；分享页里的背景音乐时长（可能几十秒）不代表视频长度。
- 「清空结果 / 取消解析」和离开页面都会调用 `DELETE /api/jobs/:id`，同时删掉临时文件。
- 下载链接是任务级 URL（带短时 Token 和 `Range` 支持），直接用 `<a download>` 流式保存，不先转 Blob，避免手机内存被大文件撑爆。
- 服务以字节流复制为主，不转码、不二次有损压缩；平台直给的音频流（快手 `soundTrack`、B 站 DASH）也是原样字节。抖音和 B 站 720p 没有独立音频地址，音频用 `ffmpeg -vn -c:a copy` 从已下载视频无损抽轨，只换容器、不重新编码。平台源本身可能已经压缩或转码，例如抖音图文是 q75 WebP。

## 实况动图与凭据

- 抖音 / 快手的「实况 / live 动图」作品，匿名只能拿到静态原图；真实动轨只有官方详情接口提供，且需要你自己的平台 Cookie。
- 在「设置 → Cookie 配置」里可选填抖音 / 快手 / B 站 Cookie，保存到本机 `media-resolver` 服务（`data/state/credentials.json`，权限 600），不会回传页面，也不会写服务日志。
- B 站视频匿名最高 720p（单文件带音轨）；保存含 `SESSDATA` 的 B 站 Cookie 后，服务会取 1080p DASH 并用 `ffmpeg -c copy` 无损合流。B 站图文动态不需要 Cookie。
- 拿到动轨时结果 `kind` 为 `live`，同时有静态图缩略图和「实况动图」视频下载行。
- 拿不到时结果仍是 `images`，静态图照常保留，并显示原因：`NO_CREDENTIAL` / `CREDENTIAL_INVALID` / `CAPTCHA_REQUIRED` / `MOTION_NOT_FOUND`。快手若提示需验证，请先在浏览器打开该作品完成验证，再更新 Cookie。
- 优先使用浏览器里已经通过验证的完整 Cookie；快手需要先过一次验证码。凭据只用于读取你本人可见的公开作品。

### 如何获取 Cookie

**电脑 Chrome / Edge**

1. 打开并登录 `https://www.douyin.com` 或 `https://www.kuaishou.com`。
2. 快手如果出现验证，先手动完成滑块 / 安全验证。
3. 按 `F12` → 「Network / 网络」→ 刷新页面。
4. 点第一个主文档请求（`www.douyin.com/...` 或 `www.kuaishou.com/...`）。
5. 在「Headers / 标头」的 `Request Headers` 里找到 `cookie:`。
6. 复制 `cookie:` 后面的完整值，粘贴到设置里的对应输入框。

Firefox 步骤类似：F12 → 网络 → 主文档请求 → 标头 → 复制 `Cookie` 请求头值。

**Android 手机**

- 推荐 Kiwi Browser：登录网页版，安装 Cookie-Editor 扩展，Export → 复制「Header String」。
- 或 Firefox Android / Nightly 安装 Cookie-Editor，步骤类似。
- 也可以电脑复制后，用密码管理器 / 剪贴板同步发到手机再粘贴。

抖音 Cookie 必须包含 `UIFID`；快手需要先在浏览器里手动通过验证。Cookie 等同于临时登录凭据，不要发到聊天或第三方网站。

## 第三方 API 兜底（可选）

- 默认关闭。开启后只在本机 Cookie 也拿不到动轨时才调用，并且会把**原始分享链接**发送给你填写的第三方服务。
- 在「设置 → 第三方 API」里填写地址和密钥，并同时勾选「启用第三方兜底」和「我已知晓链接会发送给我配置的第三方服务」。
- 请求格式：`POST <API 地址>`，`Authorization: Bearer <API 密钥>`，body `{ "url": 原分享链接, "platform": "douyin" | "kuaishou" }`。
- 响应里常见的 `video` / `video_url` / `url` / `download_url` / `media[].url` 会被递归扫描，只取视频地址；返回的媒体域名仍要做白名单校验。
- 第三方失败不会让任务失败，会保留静态图并显示原来的降级原因。
- 第三方服务可能收费、限流、改接口，也可能自行处理验证码；相关风险由所选服务承担。仓库不实现自动打码。

## 接口契约

完整版在 `apps/services/media-resolver/docs/api.md`。前端用到的是：

| 方法   | 路径                               | 说明                           |
| ------ | ---------------------------------- | ------------------------------ |
| GET    | `/health`                          | 判断服务是否启动，不需要 Token |
| POST   | `/api/resolve`                     | `{ text }` → `202 { job }`     |
| GET    | `/api/credentials`                 | 查询凭据配置状态（不含明文）   |
| PUT    | `/api/credentials`                 | 保存平台 Cookie                |
| DELETE | `/api/credentials/:platform`       | 删除平台 Cookie                |
| GET    | `/api/third-party`                 | 查询第三方兜底配置状态         |
| PUT    | `/api/third-party`                 | 保存第三方地址、密钥和开关     |
| DELETE | `/api/third-party`                 | 删除第三方配置                 |
| GET    | `/api/jobs/:id`                    | 任务状态、进度、结果           |
| GET    | `/api/jobs/:id/file`               | 下载媒体文件                   |
| GET    | `/api/jobs/:id/cover`              | 下载封面（视频 / 实况）        |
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
- 可选的实况动图 Cookie 保存在本机服务，不进浏览器 localStorage。
- 第三方兜底默认关闭；只有你主动配置并勾选确认后，分享链接才会发给该第三方服务。
- 书签和 JSON 数据仍然只在浏览器里处理，和以前一样。
- 去水印只使用平台返回的无水印源，不做像素擦除；拿不到干净源时明确失败。

## 限制

- 服务必须在本机运行；OpenCode Mobile 的 Ubuntu 被系统回收后服务会停，需要重新启动。
- 只处理公开可访问的内容；需要登录才能看的内容仍会失败，不绕过付费或 DRM。
- 图文最多 40 张；单文件上限 512 MB；任务结果保留 60 分钟，过期自动清理。
- 真实平台可能改版，解析失败时先看服务端日志和 `apps/services/media-resolver/docs/probe-douyin.md` 或 `probe-kuaishou.md`。

## 测试

- `node scripts/test-media.mjs`：URL 归一化、字节 / 时长格式化、错误码文案、任务状态判断。
- `pnpm smoke` 里用本地 mock 服务覆盖：设置弹窗、Cookie / 第三方子窗口、两个「?」说明、设置保存、健康检查、解析进度、标题 / 作者、下载链接、清空调用 DELETE、图文缩略图、错误映射、服务离线提示。smoke 不访问真实平台。
- 真实链接验证手动做，不作为常规测试。
