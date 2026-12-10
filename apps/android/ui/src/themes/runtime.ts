/**
 * 主题运行时：把一份 ThemePack 变成一段可注入的 CSS。
 *
 * 三件事：`@font-face`（资源地址由引擎生成，主题文本里永远不出现 url()）、
 * 变量块（挂在 `:root[data-theme='pack']` 上）、以及主题自带的高级 CSS。
 */

import { parseThemeCss, serializeThemeCss } from './css'
import type { ThemePack, ThemePackFont } from './types'
import { tokensToCss } from './tokens'

const SANS =
  "system-ui, -apple-system, 'Segoe UI', Roboto, 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Microsoft YaHei', sans-serif"
const SERIF = "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', STSong, 'SimSun', serif"
const MONO = 'var(--mono)'

const KEYWORD_STACKS: Record<string, string> = {
  sans: SANS,
  serif: SERIF,
  mono: MONO
}

export function fontMime(path: string): string {
  const lower = path.toLowerCase()
  if (lower.endsWith('.woff2')) return 'font/woff2'
  if (lower.endsWith('.woff')) return 'font/woff'
  if (lower.endsWith('.ttf')) return 'font/ttf'
  return 'application/octet-stream'
}

export function imageMime(path: string): string {
  const lower = path.toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.webp')) return 'image/webp'
  return 'application/octet-stream'
}

function quoteFamily(family: string): string {
  return `'${family.replace(/['"\\]/g, '')}'`
}

/**
 * `--font-family` 的值可以是 sans / serif / mono，也可以是主题包声明的字体名。
 * 声明过的字体名会排在系统字体栈前面，加载失败时自动回退。
 */
export function resolveFontStack(value: string, pack: ThemePack | null): string {
  const keyword = KEYWORD_STACKS[value]
  if (keyword) return keyword
  const font = pack?.fonts?.find((item) => item.family.toLowerCase() === value.toLowerCase())
  if (!font) return SANS
  return `${quoteFamily(font.family)}, ${SANS}`
}

export interface RuntimeContext {
  /** 字体路径 → 可访问地址（内置包是构建产物地址，外部包是 blob 地址） */
  fontUrls: Record<string, string>
}

function fontFace(font: ThemePackFont, url: string): string {
  const format = font.path.toLowerCase().endsWith('.woff2')
    ? 'woff2'
    : font.path.toLowerCase().endsWith('.woff')
      ? 'woff'
      : 'truetype'
  return [
    '@font-face {',
    `  font-family: ${quoteFamily(font.family)};`,
    `  src: url("${url}") format("${format}");`,
    `  font-weight: ${font.weight ?? 400};`,
    `  font-style: ${font.style ?? 'normal'};`,
    '  font-display: swap;',
    '}'
  ].join('\n')
}

function variablesBlock(
  tokens: Record<string, string>,
  pack: ThemePack | null,
  themeName: string
): string {
  const declarations = [tokensToCss(tokens)]
  const family = tokens['--font-family']
  if (family) declarations.push(`--font-ui: ${resolveFontStack(family, pack)};`)
  return `:root[data-theme='${themeName}'] {\n${declarations.filter(Boolean).join('\n')}\n}`
}

/** 主题包自带的样式总是排在变量块后面，方便覆盖个别组件。 */
export function buildPackCss(pack: ThemePack, ctx: RuntimeContext = { fontUrls: {} }): string {
  const parts: string[] = []

  for (const font of pack.fonts ?? []) {
    const url = ctx.fontUrls[font.path]
    if (url) parts.push(fontFace(font, url))
  }

  parts.push(variablesBlock(pack.tokens, pack, 'pack'))

  // 组件自己的选择器带 [data-v-xxx]，这里加主题前缀压过它们。
  const extra = pack.css?.trim()
  if (extra) {
    const parsed = parseThemeCss(extra)
    if (!parsed.error && parsed.rules.length) {
      parts.push(serializeThemeCss(parsed.rules, ":root[data-theme='pack']"))
    }
  }

  return parts.join('\n\n')
}

/** 编辑器实时预览：变量 + 正在编辑的高级样式。 */
export function buildPreviewCss(tokens: Record<string, string>, css = ''): string {
  const parts = [variablesBlock(tokens, null, 'preview')]
  const parsed = parseThemeCss(css)
  if (!parsed.error && parsed.rules.length) {
    parts.push(serializeThemeCss(parsed.rules, ":root[data-theme='preview']"))
  }
  return parts.join('\n\n')
}
