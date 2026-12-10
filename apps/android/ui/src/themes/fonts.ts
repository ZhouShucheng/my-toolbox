/**
 * 全局字体表。
 *
 * 主题包只说「我要哪个字体族」，二进制统一放在这里：
 * 内置字体给构建产物地址（不进 IndexedDB），安装包的字体给 Blob。
 * 导出主题包时按引用反查二进制，把字体重新打进 zip，保证导出的包自洽。
 */

import { builtinAssetUrl } from './assets'
import type { ThemePackFont } from './types'

export type FontFormat = 'woff2' | 'woff' | 'truetype'

export interface FontRecord {
  /** `family|weight|style`，小写规范化 */
  key: string
  family: string
  weight: number
  style: 'normal' | 'italic'
  format: FontFormat
  source: 'builtin' | 'archive'
  /** 内置字体用构建产物地址，不占本机存储 */
  url?: string
  blob?: Blob
  bytes: number
  /** 授权说明，来自主题包或字体文件 */
  license?: string
  addedAt: number
}

/** 已经注册的内置字体：key → 资源地址。 */
const builtinFonts = new Map<string, { url: string; format: FontFormat }>()

export function fontKey(family: string, weight = 400, style = 'normal'): string {
  return `${family.trim().toLowerCase()}|${weight}|${style}`
}

export function formatFromPath(path: string): FontFormat {
  const lower = path.toLowerCase()
  if (lower.endsWith('.woff2')) return 'woff2'
  if (lower.endsWith('.woff')) return 'woff'
  return 'truetype'
}

export function normalizeFont(font: ThemePackFont): {
  key: string
  family: string
  weight: number
  style: 'normal' | 'italic'
} {
  const family = font.family.trim()
  const weight = font.weight ?? 400
  const style = font.style === 'italic' ? 'italic' : 'normal'
  return { key: fontKey(family, weight, style), family, weight, style }
}

/** 内置包在模块初始化时登记自己的字体。 */
export function registerBuiltinFont(packId: string, font: ThemePackFont, path: string): void {
  const url = builtinAssetUrl(packId, path)
  if (!url) return
  const { key } = normalizeFont(font)
  builtinFonts.set(key, { url, format: formatFromPath(path) })
}

export function builtinFontUrl(key: string): { url: string; format: FontFormat } | undefined {
  return builtinFonts.get(key)
}

/** 导出时的文件名：ASCII 安全，中文族名退回短哈希。 */
export function fontSlug(family: string, weight: number, style: string): string {
  const ascii = family
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
  const suffix = style === 'italic' ? `-${weight}-italic` : weight === 400 ? '' : `-${weight}`
  if (ascii) return `${ascii}${suffix}`

  let hash = 0
  for (const char of family.toLowerCase()) {
    hash = (hash * 31 + char.codePointAt(0)!) % 0xffffff
  }
  return `font-${hash.toString(36)}${suffix}`
}
