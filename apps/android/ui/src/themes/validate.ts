import { normalizeThemeCss } from './css'
import { THEME_TOKENS, describeSpec, isValueAllowed } from './tokens'
import { PACK_ID_PATTERN, isReservedPackId } from './registry'
import type { ThemePack, ThemePackFont } from './types'

export const MAX_TOKENS = 64
export const MAX_CSS_BYTES = 20 * 1024
export const MAX_NAME_LENGTH = 40

const FONT_PATH = /^fonts\/[a-z0-9][a-z0-9._-]*\.(woff2|woff|ttf)$/i
const PREVIEW_PATH = /^preview\.(png|jpg|jpeg|webp)$/i
const VERSION = /^\d+\.\d+\.\d+$/
/** 字体族名要能安全地包进 font-family: '...' */
const FAMILY_NAME = /^[\w\u4e00-\u9fa5][\w\u4e00-\u9fa5 -]{0,39}$/

export interface ValidationResult<T> {
  value: T | null
  error: string
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function text(value: unknown, max = 400): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/** 变量集合校验；`families` 是本包声明的字体名。 */
export function validateTokens(
  raw: unknown,
  families: readonly string[]
): ValidationResult<Record<string, string>> {
  const input = asRecord(raw)
  if (!input) return { value: null, error: '缺少 tokens' }
  const entries = Object.entries(input)
  if (entries.length === 0) return { value: null, error: 'tokens 是空的' }
  if (entries.length > MAX_TOKENS) return { value: null, error: 'tokens 变量过多' }

  const tokens: Record<string, string> = {}
  for (const [name, value] of entries) {
    const spec = THEME_TOKENS[name]
    if (!spec) return { value: null, error: `不支持变量 ${name}` }
    if (typeof value !== 'string') return { value: null, error: `${name} 的值不是字符串` }
    const clean = value.trim()
    if (!clean) return { value: null, error: `${name} 的值是空的` }
    if (!isValueAllowed(spec, clean, families)) {
      return { value: null, error: `${name} 的值不合法，应为${describeSpec(spec)}` }
    }
    tokens[name] = clean
  }
  return { value: tokens, error: '' }
}

function validateFonts(raw: unknown): ValidationResult<ThemePackFont[]> {
  if (raw === undefined) return { value: [], error: '' }
  if (!Array.isArray(raw)) return { value: null, error: 'fonts 必须是数组' }
  if (raw.length > 8) return { value: null, error: '一个主题包最多 8 个字体文件' }

  const fonts: ThemePackFont[] = []
  for (const item of raw) {
    const font = asRecord(item)
    if (!font) return { value: null, error: 'fonts 里有格式不对的条目' }
    const path = text(font.path, 200)
    const family = text(font.family, MAX_NAME_LENGTH)
    if (path && !FONT_PATH.test(path)) {
      return { value: null, error: `字体路径不合法：${path}，只允许 fonts/*.woff2` }
    }
    if (!FAMILY_NAME.test(family)) {
      return { value: null, error: `字体名不合法：${family || '(空)'}` }
    }
    const weight = font.weight === undefined ? undefined : Number(font.weight)
    if (weight !== undefined && (!Number.isFinite(weight) || weight < 100 || weight > 900)) {
      return { value: null, error: '字体 weight 只能是 100~900' }
    }
    const style =
      font.style === 'italic' ? 'italic' : font.style === undefined ? undefined : 'normal'
    const license = text(font.license, 80)
    fonts.push({
      ...(path ? { path } : {}),
      family,
      ...(weight ? { weight } : {}),
      ...(style ? { style } : {}),
      ...(license ? { license } : {})
    })
  }

  const families = new Set<string>()
  for (const font of fonts) {
    const key = font.family.toLowerCase()
    if (families.has(key)) return { value: null, error: `字体名重复：${font.family}` }
    families.add(key)
  }
  return { value: fonts, error: '' }
}

/**
 * 校验一份主题包清单。
 *
 * `strict` 为真时（导入安装）会额外检查 css 体积和资源路径；
 * 内置包和自建主题也走同一条校验，保证渲染路径不会遇到半成品。
 */
export function validatePack(raw: unknown): ValidationResult<ThemePack> {
  const input = asRecord(raw)
  if (!input) return { value: null, error: 'theme.json 不是对象' }

  const schema = Number(input.schema)
  if (schema !== 1) return { value: null, error: `不支持的主题包版本：${String(input.schema)}` }

  const id = text(input.id, 64)
  if (!PACK_ID_PATTERN.test(id)) {
    return { value: null, error: '主题包 id 只能是小写字母、数字和连字符' }
  }
  if (isReservedPackId(id)) return { value: null, error: `主题包 id 与内置主题冲突：${id}` }

  const name = text(input.name, MAX_NAME_LENGTH)
  if (!name) return { value: null, error: '缺少主题名称' }

  const version = text(input.version, 20) || '1.0.0'
  if (!VERSION.test(version)) return { value: null, error: 'version 应为 1.0.0 这样的格式' }

  const base = input.base === 'dark' ? 'dark' : 'light'

  const fonts = validateFonts(input.fonts)
  if (fonts.error || !fonts.value) return { value: null, error: fonts.error }

  const tokens = validateTokens(
    input.tokens,
    fonts.value.map((font) => font.family)
  )
  if (tokens.error || !tokens.value) return { value: null, error: tokens.error }

  let css: string | undefined
  if (typeof input.css === 'string' && input.css.trim()) {
    const clean = input.css.trim()
    if (new TextEncoder().encode(clean).length > MAX_CSS_BYTES) {
      return { value: null, error: '高级样式太长了' }
    }
    const normalized = normalizeThemeCss(clean)
    if (normalized.error) return { value: null, error: `高级样式：${normalized.error}` }
    if (normalized.css) css = normalized.css
  }

  let preview: string | undefined
  if (typeof input.preview === 'string' && input.preview.trim()) {
    const clean = input.preview.trim()
    if (!PREVIEW_PATH.test(clean)) return { value: null, error: '预览图路径只能是 preview.png' }
    preview = clean
  }

  const pack: ThemePack = {
    schema: 1,
    id,
    name,
    version,
    base,
    tokens: tokens.value,
    ...(text(input.author, MAX_NAME_LENGTH) ? { author: text(input.author, MAX_NAME_LENGTH) } : {}),
    ...(text(input.description, 160) ? { description: text(input.description, 160) } : {}),
    ...(text(input.license, 60) ? { license: text(input.license, 60) } : {}),
    ...(css ? { css } : {}),
    ...(fonts.value.length ? { fonts: fonts.value } : {}),
    ...(preview ? { preview } : {})
  }
  return { value: pack, error: '' }
}
