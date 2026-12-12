# 参考数据（只读）

> **历史参考，不是当前规则**：本文记录旧实现的事实，只用于迁移 / 对齐。Flutter 现役实现以 `AGENTS.md` 和 `docs/plan.md` 为准，**不使用 WebView**。

这里放的是**旧实现里的事实**，不是代码：数据结构、设计 token、页面清单。用途只有两个：

- Phase 1 重建主题系统时对照设计意图
- Phase 5 做数据迁移时对照旧格式

旧代码本体不在本工程里，需要看实现去 `backup/2026-12-11` 分支，或用户备份目录 `/storage/emulated/0/Download/OpenCode/Projects/my-toolbox-2026-12-11/`（只读参考，不要改）：

```bash
git worktree add /tmp/legacy backup/2026-12-11
```

## 文件

| 文件                | 内容                                  |
| ------------------- | ------------------------------------- |
| `theme-tokens.json` | 8 套内置主题的全部 token（机器可读）  |
| `theme-tokens.md`   | token 的使用说明与各包设计意图        |
| `storage.md`        | 本机存储键名与 JSON 结构（迁移用）    |
| `ui-inventory.md`   | 四个 tab 的页面与交互清单（对齐用）   |
| `errors.md`         | 错误码 → 用户动作映射（服务端仍在用） |

**规则**：这里只允许出现描述性内容与数据，不允许复制旧工程的源码片段。
