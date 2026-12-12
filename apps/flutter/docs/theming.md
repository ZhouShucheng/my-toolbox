# 主题系统

## 0. 代码里的主题层

```text
lib/core/theme/app_theme.dart     # AppTheme 接口、ThemeTokens、AppThemeScope
lib/core/theme/themes/            # 所有主题实现（当前只有 pixel_dark.dart）
lib/core/theme/themes/registry.dart
```

- `ThemeTokens` 分四组：`colors`（色板）、`type`（字体与字号）、`metrics`（描边 / 阴影 / 间距 / 控件尺寸）、`patterns`（底纹）
- 页面与组件**只允许**通过 `final t = context.tokens;` 取样式，不写死颜色、字号、间距、图标尺寸
- 新增主题：实现 `AppTheme`（id / name / tokens）→ 放进 `themes/` → 在 `registry.dart` 注册
- 主题切换只需要在根部替换 `AppThemeScope.theme`；`AppThemeScope` 会把变更传给整棵树

## 1. 与旧版的差异

| 项        | 旧版（Vue）              | 新版（Flutter）                  |
| --------- | ------------------------ | -------------------------------- |
| token     | 38 个 CSS 变量           | 38 个字段的 `ThemeTokens`        |
| 高级样式  | CSS 文本 + 沙箱          | `style` 段 JSON + 白名单属性     |
| 内置主题  | 8 套 CSS 包              | 8 套 Dart 常量包                 |
| 安装包    | `.tooltheme`（zip，CSS） | `.tooltheme`（zip，JSON）        |
| 字体      | 全局字体表 + 文件        | 同一套字体表 + 文件/`FontLoader` |
| AI 提示词 | 输出一段 CSS             | 输出 token + style 的 JSON       |

保留：有限色板、点阵字体、零圆角、硬阴影、抖动、步进动效、安装/覆盖/导出/卸载、重名序号。

## 2. Token

分四组，共 38 个：

| 组     | 内容                                                                                                                                                |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 调色板 | `bg` / `surface` / `surfaceAlt` / `text` / `muted` / `label` / `border` / `primary` / `onPrimary` / `danger` / `dangerText` / `success` / `warning` |
| 形状   | `radius` / `radiusSm` / `borderWidth` / `shadow` / `shadowSm`                                                                                       |
| 排版   | `fontFamily` / `fsXs`…`fs2xl`（派生）/ `lineHeight` / `letterSpacing` / `weight*`                                                                   |
| 质感   | `bgImage`（抖动/图案描述） / `bgSize` / `density` / `motionScale` / `iconStroke` / `backdropBlur`                                                   |

`bgImage` 不执行任意 CSS：Dart 侧把它解释为 `PatternSpec`（`checker` / `grid` / `dots` / `none` + 颜色 + 尺寸），由 `CustomPaint` 绘制。这样既保住像素底纹，又不引入 CSS 解析器。

## 3. 主题包格式

`.tooltheme` 是 zip，只允许：

```text
theme.json
fonts/*.woff2 | *.woff | *.ttf
preview.png | preview.jpg | preview.webp
LICENSE*
```

限制与旧版一致：拒绝 `..`、绝对路径、> 30 项、单文件 8 MB、解压总量 16 MB、压缩包 32 MB；只在内存解压。

`theme.json`：

```json
{
  "name": "像素（深）",
  "version": 1,
  "tokens": { "bg": "#000000", "primary": "#ffd23f", "radius": 0, "...": "" },
  "fonts": [
    {
      "family": "Fusion Pixel 12px Proportional SC",
      "file": "fonts/pixel.woff2",
      "weight": 400,
      "style": "normal"
    }
  ],
  "patterns": { "surface": { "type": "checker", "size": 8, "colors": ["#14141d", "#1a1a26"] } },
  "style": [
    { "component": "button", "props": { "borderColor": "#6a6a99", "shadow": "3px 3px 0 #26263c" } }
  ],
  "author": "...",
  "license": "OFL-1.1"
}
```

## 4. style 段的白名单

`component` 只允许：

```text
page surface panel card dialog listRow input select button buttonPrimary
buttonDanger buttonGhost tabBar stickyBar codeArea toast fab empty
```

`props` 只允许外观属性：

```text
background  backgroundAlt  borderColor  borderWidth  radius
textColor   mutedColor     shadow       shadowOffset  opacity
fontFamily  fontSize       letterSpacing  uppercase
```

明确拒绝：`position` / `display` / `width` / `height` / `padding` / `margin` / `z-index` / `transform` / 任意 `url()` / 任意代码。

校验失败时**整包拒绝**，并给出具体字段，不静默丢弃。

## 5. 字体

- 字体是全局资源，按 `family|weight|style` 存
- Flutter 只认 ttf/otf：内置像素字体的 woff2 已转成 ttf（4.0 MB，打包约 +2 MB）；woff2 保留给 Web 端和主题包导出
- 内置字体只登记资源路径，不占存储
- 安装包内的字体在导入时抽到全局表；导出时按引用反查并回填
- 卸载最后一个引用者时回收
- Web 端用 `FontLoader` 或 OPFS，不可用时降级为会话内有效

## 6. 旧包迁移

旧 `.tooltheme` 里 `style` 是 CSS 文本，无法等价执行：

1. 解析 `tokens`，全部映射
2. 尝试把 CSS 里的 `background` / `border` / `radius` / `color` / `box-shadow` 映射到 `style`
3. 映射不了的属性丢弃，导入结果显示「N 条样式已丢弃」
4. 内置 8 套主题由代码提供新版定义，不依赖迁移

## 7. AI 提示词

和旧版一样先问 6 个问题（明暗 / 气质 / 主色 / 形状 / 字体 / 精细度），答完只输出一个 ```json 代码块，内容是上面的 `theme.json`。提示词由 token 文档自动生成，新增 token 时同步更新。

## 8. 安全

- 主题只影响外观，不影响布局与可点击区域
- 不执行任意 Dart / JS / CSS
- 图案只能用 `PatternSpec` 预置类型，不允许远程图片
- 文件读取全部有大小上限与路径校验
