/**
 * `.tooltheme` 主题包的读写。
 *
 * 包就是一个 zip：`theme.json` + 可选 `fonts/*.woff2`、`preview.png`、`LICENSE`。
 * 解压只在内存里做，不落盘；路径和体积都在这里挡住。
 */

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { validatePack } from './validate'
import { imageMime, fontMime } from './runtime'
import type { ThemePack, ThemePackEntry } from './types'

export const PACK_EXTENSION = '.tooltheme'
export const PACK_MIME = 'application/zip'
export const MAX_ARCHIVE_BYTES = 32 * 1024 * 1024
export const MAX_TOTAL_BYTES = 16 * 1024 * 1024
export const MAX_ENTRY_BYTES = 8 * 1024 * 1024
export const MAX_ENTRIES = 30

const ALLOWED_ENTRY =
  /^(theme\.json|fonts\/[a-z0-9][a-z0-9._-]*\.(woff2|woff|ttf)|preview\.(png|jpg|jpeg|webp)|LICENSE[^/]*)$/i

export interface OpenResult {
  entry: ThemePackEntry | null
  error: string
}

function safePath(raw: string): string | null {
  const path = raw.replace(/\\/g, '/').trim()
  if (!path || path.startsWith('/') || path.endsWith('/')) return null
  if (path.split('/').some((segment) => segment === '..' || segment === '.' || !segment))
    return null
  return path
}

/** 解压并校验一个主题包，返回可直接入库的条目。 */
export function openPackArchive(bytes: Uint8Array): OpenResult {
  if (bytes.byteLength > MAX_ARCHIVE_BYTES) {
    return { entry: null, error: '主题包太大了（上限 32MB）' }
  }

  let raw: Record<string, Uint8Array>
  try {
    raw = unzipSync(bytes)
  } catch {
    return { entry: null, error: '不是有效的主题包（zip 解压失败）' }
  }

  const files: Record<string, Uint8Array> = {}
  let total = 0
  let count = 0

  for (const [rawPath, data] of Object.entries(raw)) {
    if (rawPath.endsWith('/')) continue
    const path = safePath(rawPath)
    if (!path) return { entry: null, error: `主题包里有不安全的路径：${rawPath}` }
    if (!ALLOWED_ENTRY.test(path)) {
      return { entry: null, error: `主题包里有不需要的文件：${path}` }
    }
    if (data.byteLength > MAX_ENTRY_BYTES) {
      return { entry: null, error: `单个文件太大了：${path}` }
    }
    total += data.byteLength
    if (total > MAX_TOTAL_BYTES) return { entry: null, error: '主题包解压后超过 16MB' }
    count += 1
    if (count > MAX_ENTRIES) return { entry: null, error: '主题包文件数量太多' }
    files[path] = data
  }

  const manifestBytes = files['theme.json']
  if (!manifestBytes) return { entry: null, error: '主题包缺少 theme.json' }

  let parsed: unknown
  try {
    parsed = JSON.parse(strFromU8(manifestBytes))
  } catch {
    return { entry: null, error: 'theme.json 不是合法的 JSON' }
  }

  const result = validatePack(parsed)
  if (result.error || !result.value) return { entry: null, error: result.error }
  const pack = result.value

  for (const font of pack.fonts ?? []) {
    if (!files[font.path]) {
      return { entry: null, error: `主题包缺少字体文件：${font.path}` }
    }
  }
  if (pack.preview && !files[pack.preview]) {
    return { entry: null, error: `主题包缺少预览图：${pack.preview}` }
  }

  const blobs: Record<string, Blob> = {}
  for (const [path, data] of Object.entries(files)) {
    if (path === 'theme.json') continue
    const type = path.startsWith('fonts/')
      ? fontMime(path)
      : path.startsWith('preview.')
        ? imageMime(path)
        : 'text/plain'
    // Uint8Array 的 buffer 可能带偏移，切成独立副本再交给 Blob。
    blobs[path] = new Blob([data.slice()], { type })
  }

  return {
    entry: {
      pack,
      source: 'installed',
      files: blobs,
      // 包体积按解压后的总量算，列表里才有意义
      bytes: total,
      updatedAt: Date.now()
    },
    error: ''
  }
}

export interface BuildOptions {
  /** 内置包的字体是构建产物地址，导出时需要取回二进制 */
  resolveFile?: (path: string) => Promise<Uint8Array | null>
}

/** 把一份主题包导出成 `.tooltheme`。 */
export async function buildPackArchive(
  pack: ThemePack,
  files: Record<string, Blob> = {},
  options: BuildOptions = {}
): Promise<{ blob: Blob | null; error: string }> {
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
  if (pack.fonts?.length) manifest.fonts = pack.fonts
  if (pack.preview) manifest.preview = pack.preview

  const entries: Record<string, Uint8Array | [Uint8Array, { level: 0 | 6 }]> = {
    'theme.json': [strToU8(JSON.stringify(manifest, null, 2)), { level: 6 }]
  }

  for (const font of pack.fonts ?? []) {
    let data: Uint8Array | null = null
    const blob = files[font.path]
    if (blob) {
      data = new Uint8Array(await blob.arrayBuffer())
    } else if (options.resolveFile) {
      data = await options.resolveFile(font.path)
    }
    if (!data) return { blob: null, error: `缺少字体文件，无法导出：${font.path}` }
    entries[font.path] = [data, { level: 0 }]
  }

  if (pack.preview) {
    const blob = files[pack.preview]
    if (blob) entries[pack.preview] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }]
  }

  for (const [path, blob] of Object.entries(files)) {
    if (path === 'theme.json' || entries[path]) continue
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
