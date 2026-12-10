/**
 * `.tooltheme` 主题包的读写。
 *
 * 包就是一个 zip：`theme.json` + 可选 `fonts/*.woff2`、`preview.png`、`LICENSE`。
 * 解压只在内存里做，不落盘；路径和体积都在这里挡住。
 *
 * 字体两条来源：包里自带（有 `fonts[].path` + 对应文件）或引用本机全局字体表
 * （没有 path）。导出时由引擎反查字体表把二进制补进 zip，保证导出的包自洽。
 */

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { fontSlug } from './fonts'
import type { FontFormat } from './fonts'
import { fontMime, imageMime } from './runtime'
import type { ThemePack, ThemePackEntry, ThemePackFont } from './types'
import { validatePack } from './validate'

export const PACK_EXTENSION = '.tooltheme'
export const PACK_MIME = 'application/zip'
export const MAX_ARCHIVE_BYTES = 32 * 1024 * 1024
export const MAX_TOTAL_BYTES = 16 * 1024 * 1024
export const MAX_ENTRY_BYTES = 8 * 1024 * 1024
export const MAX_ENTRIES = 30

const ALLOWED_ENTRY =
  /^(theme\.json|fonts\/[a-z0-9][a-z0-9._-]*\.(woff2|woff|ttf)|preview\.(png|jpg|jpeg|webp)|LICENSE[^/]*)$/i

const FORMAT_EXTENSION: Record<FontFormat, string> = {
  woff2: 'woff2',
  woff: 'woff',
  truetype: 'ttf'
}

export interface ExtractedFont {
  font: ThemePackFont
  /** 包内路径，用于判断格式 */
  path: string
  data: Uint8Array
}

export interface OpenResult {
  entry: ThemePackEntry | null
  /** 包里自带的字体二进制，调用方负责写进全局字体表 */
  fonts: ExtractedFont[]
  error: string
}

function safePath(raw: string): string | null {
  const path = raw.replace(/\\/g, '/').trim()
  if (!path || path.startsWith('/') || path.endsWith('/')) return null
  if (path.split('/').some((segment) => segment === '..' || segment === '.' || !segment))
    return null
  return path
}

/** 解压并校验一个主题包，返回可直接入库的条目与待入库字体。 */
export function openPackArchive(bytes: Uint8Array): OpenResult {
  const fail = (error: string): OpenResult => ({ entry: null, fonts: [], error })

  if (bytes.byteLength > MAX_ARCHIVE_BYTES) return fail('主题包太大了（上限 32MB）')

  let raw: Record<string, Uint8Array>
  try {
    raw = unzipSync(bytes)
  } catch {
    return fail('不是有效的主题包（zip 解压失败）')
  }

  const files: Record<string, Uint8Array> = {}
  let total = 0
  let count = 0

  for (const [rawPath, data] of Object.entries(raw)) {
    if (rawPath.endsWith('/')) continue
    const path = safePath(rawPath)
    if (!path) return fail(`主题包里有不安全的路径：${rawPath}`)
    if (!ALLOWED_ENTRY.test(path)) return fail(`主题包里有不需要的文件：${path}`)
    if (data.byteLength > MAX_ENTRY_BYTES) return fail(`单个文件太大了：${path}`)
    total += data.byteLength
    if (total > MAX_TOTAL_BYTES) return fail('主题包解压后超过 16MB')
    count += 1
    if (count > MAX_ENTRIES) return fail('主题包文件数量太多')
    files[path] = data
  }

  const manifestBytes = files['theme.json']
  if (!manifestBytes) return fail('主题包缺少 theme.json')

  let parsed: unknown
  try {
    parsed = JSON.parse(strFromU8(manifestBytes))
  } catch {
    return fail('theme.json 不是合法的 JSON')
  }

  const result = validatePack(parsed)
  if (result.error || !result.value) return fail(result.error)
  const pack = result.value

  const fonts: ExtractedFont[] = []
  for (const font of pack.fonts ?? []) {
    if (!font.path) continue
    const data = files[font.path]
    if (!data) return fail(`主题包缺少字体文件：${font.path}`)
    fonts.push({ font, path: font.path, data })
  }
  if (pack.preview && !files[pack.preview]) {
    return fail(`主题包缺少预览图：${pack.preview}`)
  }

  const blobs: Record<string, Blob> = {}
  let ownBytes = 0
  for (const [path, data] of Object.entries(files)) {
    if (path === 'theme.json') continue
    if (fonts.some((item) => item.font.path === path)) continue
    const type = path.startsWith('preview.')
      ? imageMime(path)
      : path.startsWith('fonts/')
        ? fontMime(path)
        : 'text/plain'
    // Uint8Array 的 buffer 可能带偏移，切成独立副本再交给 Blob。
    blobs[path] = new Blob([data.slice()], { type })
    ownBytes += data.byteLength
  }

  return {
    entry: {
      pack,
      source: 'zip',
      files: blobs,
      // 包体积按「除字体外」算，字体单独记在字体表里
      bytes: ownBytes,
      updatedAt: Date.now()
    },
    fonts,
    error: ''
  }
}

export interface ExportFont {
  bytes: Uint8Array
  format: FontFormat
}

export interface BuildOptions {
  /** 按族名反查字体表，把二进制补进 zip */
  resolveFont?: (font: ThemePackFont) => Promise<ExportFont | null>
}

/** 把一份主题包导出成 `.tooltheme`；字体表里能拿到的字体都会被打进去。 */
export async function buildPackArchive(
  pack: ThemePack,
  files: Record<string, Blob> = {},
  options: BuildOptions = {}
): Promise<{ blob: Blob | null; error: string }> {
  const entries: Record<string, Uint8Array | [Uint8Array, { level: 0 | 6 }]> = {}
  const fonts: ThemePackFont[] = []

  for (const font of pack.fonts ?? []) {
    const bundled = font.path ? files[font.path] : undefined
    if (bundled && font.path) {
      entries[font.path] = [new Uint8Array(await bundled.arrayBuffer()), { level: 0 }]
      fonts.push(font)
      continue
    }

    const resolved = await options.resolveFont?.(font)
    if (!resolved) {
      // 字体表里也没有，只能作为引用导出，装到别的设备会回退系统字体
      fonts.push({
        family: font.family,
        ...(font.weight ? { weight: font.weight } : {}),
        ...(font.style ? { style: font.style } : {}),
        ...(font.license ? { license: font.license } : {})
      })
      continue
    }
    const weight = font.weight ?? 400
    const style = font.style ?? 'normal'
    const path = `fonts/${fontSlug(font.family, weight, style)}.${FORMAT_EXTENSION[resolved.format]}`
    entries[path] = [resolved.bytes, { level: 0 }]
    fonts.push({ ...font, path })
  }

  const manifest: Record<string, unknown> = {
    schema: pack.schema,
    id: pack.id,
    name: pack.name,
    version: pack.version,
    base: pack.base,
    tokens: pack.tokens
  }
  if (pack.author) manifest.author = pack.author
  if (pack.description) manifest.description = pack.description
  if (pack.license) manifest.license = pack.license
  if (pack.css) manifest.css = pack.css
  if (fonts.length) manifest.fonts = fonts
  if (pack.preview) manifest.preview = pack.preview

  entries['theme.json'] = [strToU8(JSON.stringify(manifest, null, 2)), { level: 6 }]

  if (pack.preview) {
    const blob = files[pack.preview]
    if (blob) entries[pack.preview] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }]
  }

  for (const [path, blob] of Object.entries(files)) {
    if (entries[path]) continue
    if (!ALLOWED_ENTRY.test(path) || !/^LICENSE/i.test(path)) continue
    entries[path] = [new Uint8Array(await blob.arrayBuffer()), { level: 6 }]
  }

  try {
    return { blob: new Blob([zipSync(entries)], { type: PACK_MIME }), error: '' }
  } catch {
    return { blob: null, error: '打包失败，可能是字体文件太大' }
  }
}

export function archiveFileName(pack: Pick<ThemePack, 'name' | 'version'>): string {
  const base = (pack.name || '主题')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  const version = /^\d+\.\d+\.\d+$/.test(pack.version) ? `-${pack.version}` : ''
  return `${base || '主题'}${version}${PACK_EXTENSION}`
}
