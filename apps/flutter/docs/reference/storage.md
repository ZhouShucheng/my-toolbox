# 旧版本机存储结构

> **历史参考，不是当前规则**：本文记录旧实现的事实，只用于迁移 / 对齐。Flutter 现役实现以 `AGENTS.md` 和 `docs/plan.md` 为准，**不使用 WebView**。

Phase 5 数据迁移的依据。旧数据全部在 WebView 的 localStorage 与 IndexedDB 里。

> 书签 / 回收站 / JSON 的纯结构定义仍保留在 `packages/toolbox-core`，以那里为准；本文只记键名与容器形状。

## localStorage

| 键                               | 形状                                                           | 说明                                         |
| -------------------------------- | -------------------------------------------------------------- | -------------------------------------------- |
| `json-toolbox:bookmarks`         | `{ version: 1, root: BookmarkFolder }`                         | 书签树根节点                                 |
| `json-toolbox:bookmark-trash`    | `TrashEntry[]`                                                 | 回收站                                       |
| `toolbox:appearance`             | `{ version: 2, mode, activePackId?, quickButton?, snapshot? }` | 外观；`snapshot` 是首屏用的主题快照          |
| `toolbox:appearance.backup`      | v1 原文                                                        | 迁移备份，只读                               |
| `toolbox:auth`                   | `{ token, email }`                                             | 云端账号 Bearer                              |
| `toolbox:credential-vault`       | 按平台存 Cookie 明文：`douyin` / `kuaishou` / `bilibili`       | App scope                                    |
| `toolbox:credential-sync`        | `{ enabled, rev, lastSyncAt }`                                 | Cookie 同步状态                              |
| `toolbox:resolver`               | `{ baseUrl, token, maxHeight, fileNameTemplate }`              | 解析设置；`maxHeight ∈ {0, 720, 1080, 2160}` |
| `toolbox:media-history`          | `HistoryEntry[]`                                               | 最多 50 条                                   |
| `toolbox:media-history-settings` | `{ days }`                                                     | 保留天数：7 / 30 / 90 / 0（永久）            |

`fileNameTemplate` 三个键：`video` / `images` / `live`，值与 `DEFAULT_FILE_NAME_TEMPLATES` 对齐。

## IndexedDB `toolbox-themes`（DB v2）

| 对象仓库 | 主键                    | 内容                                                  |
| -------- | ----------------------- | ----------------------------------------------------- |
| `packs`  | 包 id                   | 主题包：tokens / css / fonts 声明 / preview / LICENSE |
| `fonts`  | `family\|weight\|style` | 字体二进制                                            |

## HistoryEntry

```json
{
  "id": "string",
  "input": "分享链接或文案",
  "platform": "douyin | kuaishou | bilibili",
  "kind": "video | images | live",
  "title": "string",
  "author": "string",
  "durationMs": 0,
  "cover": "https://...",
  "files": [{ "name": "文件名", "size": 0 }],
  "savedAt": 1700000000000
}
```

迁移注意：

- `cover` 是 CDN 地址，会过期；旧版 UI 用「封面过期」提示，不需要迁移图片本体
- `input` 是原始分享链接，迁移后仍可用于重新解析
- 凭据不随普通备份导出；要么用户重新填，要么走云端 Cookie 同步
