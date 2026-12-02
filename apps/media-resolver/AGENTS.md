# media-resolver

抖音、快手视频 / 图文解析与下载服务，供 PWA `/media` 页面调用。

## 结构

```text
server.ts            启动入口：建目录、读 Token、起队列、监听 8787
src/                 与平台无关的核心：配置、错误、任务队列、HTTP 路由
douyin/              抖音适配器（短链、分享页、播放地址、下载）
kuaishou/            快手适配器（短链、INIT_STATE、图集、下载）
docs/                接口契约、探测记录
test/                单元测试（固定样本，不访问真实平台）
```

新增平台时在 `apps/media-resolver/<platform>/` 下写适配器，并在 `src/adapters.ts` 注册；不改 `src/` 里的队列和路由。

## 平台实现要点（抖音）

- 不需要账号 Cookie，也不需要浏览器。首次请求前用字节官方 `ttwid` 注册接口拿一个匿名访问 ID，缓存在 `data/state/ttwid.json`，失效时自动重取一次。
- 短链 `v.douyin.com/...` 用 302 `Location` 展开，逐跳校验域名。
- 分享页 `https://m.douyin.com/share/{video|note|slides}/<id>` 的 `_ROUTER_DATA` 里有完整作品数据；`video/note/slides` 三种都试。
- 视频下载用 `aweme.snssdk.com/aweme/v1/play/?video_id=<uri>&ratio=1080p|720p|540p`，从高到低尝试；返回 `video/mp4` 才算成功。
- 图文只用 `images[].url_list`（无水印）。`download_url_list` 带 `~tplv-dy-water-v2`，是水印图，禁止使用。
- 详情见 `docs/probe-douyin.md`。

## 平台实现要点（快手）

- 不需要 Cookie 或浏览器。分享页 `https://v.m.chenzhongtech.com/fw/photo/<id>`（备用 `m.gifshow.com`）里有 `window.INIT_STATE`。
- **请求分享页必须带 `Accept: */*`**；带 `text/html` 时页面返回 200 但 `INIT_STATE` 是空对象。
- `INIT_STATE` 顶层 key 被逐字符混淆，不按 key 取；递归查找带 `photoId` + `photoType` 的节点。
- 短链 `v.kuaishou.com/...` 302 展开，逐跳校验域名；长链 `/short-video/<id>`、`/fw/photo/<id>` 直接取 ID。
- 视频从 `manifest.adaptationSet[].representation[]` 按分辨率选，同分辨率优先 `avc`；`mainMvUrls[0]` 兜底。
- 图集用 `ext_params.atlas.list[]` 拼 `cdnList` 里的 host；单图用 `coverUrls[0]`。
- 本机网络会重置部分 `*.a.yximgs.com` 节点；图片在 `p6 / p17 / p24 / p3` 之间重试，封面也换到可用节点。
- 详情见 `docs/probe-kuaishou.md`。

## 环境变量

| 变量              | 默认                   | 说明                      |
| ----------------- | ---------------------- | ------------------------- |
| `HOST`            | `127.0.0.1`            | 不要改成 `0.0.0.0`        |
| `PORT`            | `8787`                 |                           |
| `DATA_DIR`        | 仓库根 `data/`         | 临时文件、Token、会话状态 |
| `MAX_FILE_MB`     | `512`                  | 单个文件上限              |
| `JOB_TTL_MINUTES` | `60`                   | 完成后保留时长            |
| `MAX_QUEUE`       | `20`                   | 排队上限，超过返回 `BUSY` |
| `ALLOWED_ORIGINS` | 4173 / 5173 的本地地址 | CORS 白名单               |

## 运行

```bash
pnpm install
pnpm dev      # 自动重启
pnpm start    # 前台运行
```

首次启动会在 `data/token.txt` 生成 Token 并打印一次；PWA 需要它才能调用 `/api/*`。
