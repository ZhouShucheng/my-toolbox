import { builtinFiles, builtinFileSize } from './assets'
import type { ThemePack, ThemePackEntry } from './types'
import { cyberLightPack } from './packs/cyber-light'
import { cyberPack } from './packs/cyber'
import { inkLightPack } from './packs/ink-light'
import { inkPack } from './packs/ink'
import { limePack } from './packs/lime'
import { pixelLightPack } from './packs/pixel-light'
import { pixelPack } from './packs/pixel'
import { warmPack } from './packs/warm'

/** 内置主题包：随应用一起发布，不可卸载、不可编辑。 */
export const BUILTIN_PACKS: ThemePack[] = [
  warmPack,
  limePack,
  pixelPack,
  pixelLightPack,
  cyberPack,
  cyberLightPack,
  inkPack,
  inkLightPack
]

const builtinEntryList: ThemePackEntry[] = BUILTIN_PACKS.map((pack) => ({
  pack,
  source: 'builtin',
  files: builtinFiles(pack.id),
  bytes: builtinFileSize(pack.id),
  updatedAt: 0
}))

/** 不允许被用户包占用的 ID，避免覆盖内置主题或与运行模式撞名。 */
export const RESERVED_PACK_IDS = new Set<string>([
  ...BUILTIN_PACKS.map((pack) => pack.id),
  'system',
  'light',
  'dark',
  'pack',
  'preview'
])

export const PACK_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/

export function isReservedPackId(id: string): boolean {
  return RESERVED_PACK_IDS.has(id)
}

export function builtinEntries(): ThemePackEntry[] {
  return builtinEntryList.map((entry) => ({ ...entry, files: { ...entry.files } }))
}

export function findBuiltinPack(id: string): ThemePack | undefined {
  return BUILTIN_PACKS.find((pack) => pack.id === id)
}

export function findBuiltinEntry(id: string): ThemePackEntry | undefined {
  return builtinEntryList.find((entry) => entry.pack.id === id)
}

/** 主题自带的字体族名，`--font-family` 可以直接引用。 */
export function packFontFamilies(pack: ThemePack | null | undefined): string[] {
  if (!pack?.fonts?.length) return []
  return [...new Set(pack.fonts.map((font) => font.family).filter(Boolean))]
}

/** 生成一个不与现有包冲突的 ID。 */
export function nextPackId(existing: readonly { pack: ThemePack }[]): string {
  const used = new Set([...existing.map((entry) => entry.pack.id), ...RESERVED_PACK_IDS])
  let id: string
  do {
    id = `pack-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  } while (used.has(id))
  return id
}

/** 名称不区分大小写去重，重名自动加序号。 */
export function uniquePackName(base: string, used: readonly string[]): string {
  const clean = base.trim().slice(0, 40) || 'AI 生成'
  const taken = new Set(used.map((name) => name.toLowerCase()))
  let name = clean
  let index = 2
  while (taken.has(name.toLowerCase())) {
    name = `${clean} ${index}`
    index += 1
  }
  return name
}
