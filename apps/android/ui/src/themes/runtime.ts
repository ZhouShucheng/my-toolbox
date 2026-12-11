/**
 * 主题运行时：把一份 ThemePack 变成一段可注入的 CSS。
 *
 * 三件事：`@font-face`（字体二进制来自全局字体表，主题文本里永远不出现 url()）、
 * 变量块（挂在 `:root[data-theme='pack']` 上）、以及主题自带的高级样式。
 */

import { parseThemeCss, serializeThemeCss } from './css'
import type { FontFormat } from './fonts'
import { fontKey } from './fonts'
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
 * `--font-family` 的值可以是 sans / serif / mono，也可以是字体表里的族名。
 * 认得的族名排在系统字体栈前面，加载失败时自动回退。
 */
export function resolveFontStack(value: string, families: readonly string[] = []): string {
  const keyword = KEYWORD_STACKS[value]
  if (keyword) return keyword
  const match = families.find((family) => family.toLowerCase() === value.toLowerCase())
  return `${quoteFamily(match ?? value)}, ${SANS}`
}

export interface ResolvedFont {
  url: string
  format: FontFormat
}

export interface RuntimeContext {
  /** 字体表里能供给这个包的全部族名 */
  families?: readonly string[]
  /** `fonts[].path` 是包内文件地址；全局字体表用 family 解析 */
  resolveFont?: (font: ThemePackFont) => ResolvedFont | null
}

/** 字体表里这个字体的键，供存储层复用。 */
export function packFontKey(font: ThemePackFont): string {
  return fontKey(font.family, font.weight ?? 400, font.style ?? 'normal')
}

function fontFace(font: ThemePackFont, resolved: ResolvedFont): string {
  return [
    '@font-face {',
    `  font-family: ${quoteFamily(font.family)};`,
    `  src: url("${resolved.url}") format("${resolved.format}");`,
    `  font-weight: ${font.weight ?? 400};`,
    `  font-style: ${font.style ?? 'normal'};`,
    '  font-display: swap;',
    '}'
  ].join('\n')
}

function variablesBlock(
  tokens: Record<string, string>,
  families: readonly string[],
  themeName: string
): string {
  const declarations = [tokensToCss(tokens)]
  const family = tokens['--font-family']
  if (family) declarations.push(`--font-ui: ${resolveFontStack(family, families)};`)
  return `:root[data-theme='${themeName}'] {\n${declarations.filter(Boolean).join('\n')}\n}`
}

/** 主题包自带的样式总是排在变量块后面，方便覆盖个别组件。 */
export function buildPackCss(pack: ThemePack, ctx: RuntimeContext = {}): string {
  const parts: string[] = []
  const families = ctx.families ?? []

  for (const font of pack.fonts ?? []) {
    const resolved = ctx.resolveFont?.(font) ?? null
    if (resolved) parts.push(fontFace(font, resolved))
  }

  parts.push(variablesBlock(pack.tokens, families, 'pack'))

  // 组件自己的选择器带 [data-v-xxx]，这里加主题前缀压过它们。
  const extra = pack.css?.trim()
  if (extra) {
    const parsed = parseThemeCss(extra)
    if (parsed.error) {
      // 校验失败时整段样式会被丢掉，主题只剩变量；这里要能看见原因
      console.warn(`[theme] ${pack.name} 的高级样式被跳过：${parsed.error}`)
    }
    if (!parsed.error && parsed.rules.length) {
      parts.push(serializeThemeCss(parsed.rules, ":root[data-theme='pack']"))
    }
  }

  return parts.join('\n\n')
}

/** 编辑器实时预览：变量 + 正在编辑的高级样式。 */
export function buildPreviewCss(
  tokens: Record<string, string>,
  css = '',
  families: readonly string[] = []
): string {
  const parts = [variablesBlock(tokens, families, 'preview')]
  const parsed = parseThemeCss(css)
  if (!parsed.error && parsed.rules.length) {
    parts.push(serializeThemeCss(parsed.rules, ":root[data-theme='preview']"))
  }
  return parts.join('\n\n')
}
