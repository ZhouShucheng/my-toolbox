# my-app-services

配合本机 PWA 工具箱（`/root/projects/my-app`）使用的本机服务集合。只监听 `127.0.0.1`，不做公网部署。

## 服务

| 服务             | 端口 | 说明                                                           |
| ---------------- | ---- | -------------------------------------------------------------- |
| `media-resolver` | 8787 | 抖音 / 快手视频与图文解析、下载，供 PWA 的「视频解析」页面调用 |

## 快速开始

```bash
pnpm install

cd apps/media-resolver
pnpm start
```

启动后会打印 Token，并写入仓库根目录的 `data/token.txt`。在 PWA 的视频解析页「设置」里填入地址 `http://127.0.0.1:8787` 和这个 Token。

常用命令（在仓库根目录）：

```bash
pnpm dev           # 开发模式，自动重启
pnpm start         # 前台运行 media-resolver
pnpm test          # 单元测试
pnpm typecheck     # TypeScript 检查
pnpm lint          # ESLint
pnpm format        # Prettier 写入
pnpm format:check  # Prettier 只检查
```

## 目录

```text
apps/media-resolver/   抖音 / 快手解析服务
  src/                 与平台无关的核心：配置、任务队列、HTTP 路由
  douyin/              抖音适配器：短链、分享页、播放地址、下载
  kuaishou/            快手适配器：短链、INIT_STATE、图集、下载
  docs/                接口契约、平台探测记录
  test/                单元测试（固定样本，不访问真实平台）
docs/                  端口分配、接口索引
data/                  Token、临时文件、ttwid 状态（不进 git）
.tools/                yt-dlp 等二进制（不进 git）
```

## 依赖

- Node >= 22.18（直接运行 TypeScript）
- `ffmpeg`：`apt-get install ffmpeg`（当前抖音链路暂未用到，B 站合流会用到）
- `yt-dlp`：装在 `.tools/venv`，留给后续 B 站；抖音不需要

## 说明

- 抖音使用官方匿名访问标识 `ttwid` 和移动分享页 SSR 数据，不需要账号 Cookie 或浏览器。
- 快手使用移动分享页的 `window.INIT_STATE`，仍不需要 Cookie 或浏览器；请求分享页必须带 `Accept: */*`。
- 视频只下载平台提供的无水印源；抖音图文使用 `url_list`，不使用带 `~tplv-dy-water-v2` 的 `download_url_list`；快手图集使用 `ext_params.atlas.list`。
- 下载只做字节流复制：不转码、不二次有损压缩；平台下发的源本身可能已经是压缩/转码版本。
- 实况动图的静态原图匿名可取；真实动轨需要用户主动提供本人 Cookie，服务端才调官方详情接口，拿不到时只保留静态图并给出提示。
- 可选第三方解析 API 默认关闭；用户显式配置并确认隐私风险后，才在本地动图失败时作为最后兜底。
- 不绕过登录、付费或 DRM；只处理公开可访问内容，仅个人使用。
- 平台改版导致失效时，先看 `apps/media-resolver/docs/probe-douyin.md` 或 `probe-kuaishou.md` 的排查顺序。
