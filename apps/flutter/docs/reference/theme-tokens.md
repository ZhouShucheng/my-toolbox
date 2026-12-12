# 旧版主题 token 参考

> **历史参考，不是当前规则**：本文记录旧实现的事实，只用于迁移 / 对齐。Flutter 现役实现以 `AGENTS.md` 和 `docs/plan.md` 为准，**不使用 WebView**。

`theme-tokens.json` 是从旧实现里导出的 8 套内置主题的全部 token，**只作为设计参考**。

| 包 id         | 名称           | token 数 | 说明                         |
| ------------- | -------------- | -------- | ---------------------------- |
| `warm`        | 暖砂纸         | 18       | 只覆盖差异项，其余用默认值   |
| `lime`        | 青柠夜         | 18       | 同上                         |
| `pixel`       | 像素（深）     | 36       | 固定 8 色板 + 棋盘格         |
| `pixel-light` | 像素（浅）     | 31       | 米色纸面，复用同一份像素字体 |
| `cyber`       | 赛博朋克（深） | 35       | 霓虹 + 发光                  |
| `cyber-light` | 赛博朋克（浅） | 35       | 同上，浅底                   |
| `ink`         | 中国风（深）   | 35       | 宋体 + 墨色                  |
| `ink-light`   | 中国风（浅）   | 35       | 同上，宣纸底                 |

## 怎么用

- 缺省的 token 由默认值补齐（旧版来自 `styles/tokens.css`）；新工程在 `ThemeTokens` 里给同样的默认值，才能得到一致外观
- 像素包的字体：`fusion-pixel-12px-proportional-sc.woff2`（589 KB，OFL-1.1，TakWolf），已放进 `assets/fonts/`
- 像素包的底纹不是 CSS 渐变，而是 **8px 棋盘格**：`--bg-image` + `--bg-size: 16px 16px`。新工程用 `PatternSpec{type: checker, size: 8}` 绘制
- 像素按钮是「2px 描边 + 3px 纯色偏移块」，按下时偏移消失
- 圆角全部为 `0`，行高 `1`，`--motion-scale: 0`（步进、无缓动）

## 不迁移的部分

旧主题的 `css` 高级样式段（选择器 + 属性）在 Flutter 里没有等价物，按 ADR-0004 改成 JSON `style` 段。迁移旧 `.tooltheme` 时只提取 token，样式能映射的映射，其余丢弃并提示用户。
