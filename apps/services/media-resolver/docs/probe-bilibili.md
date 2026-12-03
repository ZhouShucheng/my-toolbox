# B 站接口探测记录

## 链接

- 短链 `https://b23.tv/<id>`、`https://bili2233.cn/<id>`：302 到 `www.bilibili.com/video/BV...` 或 `/opus/...`
- 视频：`/video/BV1...`、`/video/av123`，分 P 参数 `?p=2`
- 动态：`https://t.bilibili.com/<id>`、`https://www.bilibili.com/opus/<id>`

## 视频

`GET https://api.bilibili.com/x/web-interface/view?bvid=...`（或 `aid=...`）匿名可用，返回标题、`pic` 封面、作者、`pages[].cid`、`dimension`。

`GET https://api.bilibili.com/x/player/playurl`：

| 参数                      | 匿名结果                                   |
| ------------------------- | ------------------------------------------ |
| `fnval=1&qn=64`           | 渐进式 MP4，`durl` 单文件带音轨，最高 720p |
| `fnval=16&qn=116&fourk=1` | DASH，匿名只给到 480p，视频/音频分开       |

- 1080p 需要登录 Cookie（`SESSDATA`）
- 实测 `ratio` / `qn` 匿名请求 1080p 拿不到，只能取平台实际下发的档位
- 视频 CDN 必须带 `Referer: https://www.bilibili.com/`，否则 403
- 封面 `pic` 在 `i0/i1/i2.hdslb.com`，不强制 Referer

## 动态

`GET https://api.bilibili.com/x/polymer/web-dynamic/v1/detail?id=<id>` 匿名可用。

实测类型：

| `type`                 | 媒体位置                                        |
| ---------------------- | ----------------------------------------------- |
| `DYNAMIC_TYPE_DRAW`    | `modules.module_dynamic.major.draw.items[].src` |
| `DYNAMIC_TYPE_OPUS`    | `modules.module_dynamic.major.opus.pics`        |
| `DYNAMIC_TYPE_AV`      | `modules.module_dynamic.major.archive.bvid`     |
| `DYNAMIC_TYPE_FORWARD` | 外层是转发文字，媒体在 `orig`                   |
| `DYNAMIC_TYPE_WORD`    | 纯文字，无媒体                                  |
| `DYNAMIC_TYPE_ARTICLE` | 专栏，详情只有标题/摘要，图片是占位符           |

- 图片 CDN `i0/i1/i2.hdslb.com` 不需要 Referer
- 空间动态列表接口 `x/polymer/web-dynamic/v1/feed/space` 匿名会返回 `-412 request was banned`，不做批量抓取，只解析单条动态

## 未支持

- 番剧、课程、充电专属、地区限制内容
- 专栏正文图片（详情接口不给可下载地址）
- 直播分享、番剧分享等非媒体动态

## 错误对照

- `-101`：Cookie 失效
- `-403` / `-10403`：平台限制或地区限制
- `-404`：作品不存在
- `-412`：风控校验失败
