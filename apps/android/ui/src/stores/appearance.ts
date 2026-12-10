import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  MAX_ARCHIVE_BYTES,
  archiveFileName,
  buildPackArchive,
  openPackArchive
} from '../themes/archive'
import { normalizeThemeCss } from '../themes/css'
import { builtinFontUrl, formatFromPath, normalizeFont, type FontRecord } from '../themes/fonts'
import {
  BUILTIN_PACKS,
  RESERVED_PACK_IDS,
  builtinEntries,
  findBuiltinEntry,
  nextPackId,
  uniquePackName
} from '../themes/registry'
import {
  buildPackCss,
  buildPreviewCss,
  fontMime,
  packFontKey,
  type ResolvedFont
} from '../themes/runtime'
import {
  loadFonts,
  loadPackEntries,
  removeFont,
  removePackEntry,
  saveFont,
  savePackEntry,
  type StorageKind
} from '../themes/storage'
import {
  FONT_KEYWORDS,
  TOKEN_DOCS,
  THEME_TOKENS,
  currentThemeTokens,
  parseThemeText,
  schemeFromTokens,
  themeNameFromTokens,
  themeTemplateText
} from '../themes/tokens'
import type { PackSource, ThemePack, ThemePackEntry, ThemePackFont } from '../themes/types'

export { THEME_TOKENS, TOKEN_DOCS, currentThemeTokens, themeNameFromTokens, themeTemplateText }
export { BUILTIN_PACKS as BUILTIN_PRESETS }
export type { PackSource, ThemePack, ThemePackEntry }

export type ThemeMode = 'system' | 'light' | 'dark' | 'pack'

export interface InstallConflict {
  id: string
  name: string
  version: string
  incoming: string
}

export interface InstallResult {
  error: string
  /** 同 ID 已存在，等用户确认是否覆盖 */
  conflict: InstallConflict | null
}
export type ResolvedTheme = 'light' | 'dark' | 'pack'

/** v2 存储：只有轻量字段，主题包本体在 IndexedDB。 */
interface StoredAppearanceV2 {
  version: 2
  mode: ThemeMode
  activePackId?: string
  quickButton?: boolean
  /** 上次生效的包，用于首屏无闪；字体在 IDB 加载后再生效 */
  snapshot?: ThemePack
}

interface StoredAppearanceV1 {
  mode?: string
  activeCustomId?: string
  customThemes?: Array<{ id?: unknown; name?: unknown; tokens?: unknown; updatedAt?: unknown }>
  presetId?: string
  quickButton?: boolean
  useCustom?: boolean
  customLight?: string
  customDark?: string
}

const STORAGE_KEY = 'toolbox:appearance'
const BACKUP_KEY = 'toolbox:appearance.backup'
const STYLE_ID = 'toolbox-custom-theme'

function isMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark' || value === 'pack'
}

function packBytes(pack: ThemePack): number {
  try {
    return new TextEncoder().encode(JSON.stringify(pack)).length
  } catch {
    return 0
  }
}

function makePack(input: {
  id: string
  name: string
  tokens: Record<string, string>
  base: 'light' | 'dark'
  description?: string
}): ThemePack {
  return {
    schema: 1,
    id: input.id,
    name: input.name,
    version: '1.0.0',
    author: '我自己',
    ...(input.description ? { description: input.description } : {}),
    base: input.base,
    tokens: input.tokens
  }
}

/** v1 → v2：预设和自建主题都变成主题包，自建主题落到存储层。 */
function migrateFromV1(raw: StoredAppearanceV1): {
  stored: StoredAppearanceV2
  legacy: ThemePackEntry[]
} {
  const legacy: ThemePackEntry[] = []
  const idMap = new Map<string, string>()
  const usedNames: string[] = BUILTIN_PACKS.map((pack) => pack.name)
  const usedIds = new Set<string>([...RESERVED_PACK_IDS])

  const source = Array.isArray(raw.customThemes) ? raw.customThemes : []
  const fallbackSource: Array<{ id: string; name: string; tokens: string }> = []
  if (source.length === 0) {
    // 更早的版本把自定义主题存成覆盖层，迁移成一套独立主题。
    const legacyLight = typeof raw.customLight === 'string' ? raw.customLight : ''
    const legacyDark = typeof raw.customDark === 'string' ? raw.customDark : ''
    const legacyTokens = raw.mode === 'dark' ? legacyDark || legacyLight : legacyLight || legacyDark
    if (legacyTokens.trim()) {
      fallbackSource.push({ id: 'custom-legacy', name: '我的主题', tokens: legacyTokens })
    }
  }

  const items = source.length
    ? source.map((theme, index) => ({
        id: typeof theme.id === 'string' && theme.id ? theme.id : `custom-v1-${index}`,
        name: typeof theme.name === 'string' ? theme.name : '',
        tokens: typeof theme.tokens === 'string' ? theme.tokens : ''
      }))
    : fallbackSource

  for (const item of items) {
    if (!item.tokens.trim()) continue
    const parsed = parseThemeText(item.tokens)
    if (parsed.error || Object.keys(parsed.tokens).length === 0) continue

    let id = /^[a-z0-9][a-z0-9-]{0,63}$/.test(item.id) ? item.id : `pack-${legacy.length}`
    while (usedIds.has(id)) id = `${id}-2`
    usedIds.add(id)
    idMap.set(item.id, id)

    const name = uniquePackName(item.name || parsed.name || '我的主题', usedNames)
    usedNames.push(name)

    const pack = makePack({
      id,
      name,
      tokens: parsed.tokens,
      base: schemeFromTokens(parsed.tokens) ?? 'light'
    })
    legacy.push({
      pack,
      source: 'editor',
      files: {},
      bytes: packBytes(pack),
      updatedAt: Date.now()
    })
  }

  const previousMode = raw.useCustom === true ? 'custom' : (raw.mode ?? 'system')
  let mode: ThemeMode = 'system'
  let activePackId = ''

  if (previousMode === 'light' || previousMode === 'dark' || previousMode === 'system') {
    mode = previousMode
  } else if (previousMode === 'preset') {
    const presetId = raw.presetId === 'midnight' ? 'lime' : raw.presetId
    const preset = BUILTIN_PACKS.find((pack) => pack.id === presetId) ?? BUILTIN_PACKS[0]
    mode = 'pack'
    activePackId = preset.id
  } else if (previousMode === 'custom') {
    const previousId = typeof raw.activeCustomId === 'string' ? raw.activeCustomId : ''
    const mapped = idMap.get(previousId) ?? legacy[0]?.pack.id
    if (mapped) {
      mode = 'pack'
      activePackId = mapped
    }
  }

  const snapshot = legacy.find((entry) => entry.pack.id === activePackId)?.pack

  return {
    stored: {
      version: 2,
      mode,
      activePackId: activePackId || undefined,
      quickButton: raw.quickButton !== false,
      ...(snapshot ? { snapshot } : {})
    },
    legacy
  }
}

function readStored(): StoredAppearanceV2 {
  if (typeof localStorage === 'undefined') return { version: 2, mode: 'system' }
  let raw: string
  try {
    raw = localStorage.getItem(STORAGE_KEY) ?? ''
  } catch {
    return { version: 2, mode: 'system' }
  }
  if (!raw) return { version: 2, mode: 'system' }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { version: 2, mode: 'system' }
  }
  const record = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>

  if (Number(record.version) === 2) {
    const snapshot = record.snapshot as ThemePack | undefined
    return {
      version: 2,
      mode: isMode(record.mode) ? record.mode : 'system',
      activePackId: typeof record.activePackId === 'string' ? record.activePackId : undefined,
      quickButton: record.quickButton !== false,
      ...(snapshot && typeof snapshot === 'object' && snapshot.tokens ? { snapshot } : {})
    }
  }

  // 先备份一份 v1 原文，迁移失败也不会把用户主题弄丢。
  try {
    if (!localStorage.getItem(BACKUP_KEY)) localStorage.setItem(BACKUP_KEY, raw)
  } catch {
    /* 容量满时跳过备份 */
  }

  const migrated = migrateFromV1(record as StoredAppearanceV1)
  pendingLegacyPacks = migrated.legacy
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated.stored))
  } catch {
    /* 写不进去时本次会话仍按迁移结果跑 */
  }
  return migrated.stored
}

/** 迁移出来的包，等 init() 之后异步写进存储层。 */
let pendingLegacyPacks: ThemePackEntry[] = []

let schemeProbe: HTMLDivElement | null = null

/** 自定义主题和预设没有 color-scheme，按背景亮度补一个，原生控件才不会串色。 */
function detectScheme(fallback: 'light' | 'dark' | null = null): 'light' | 'dark' {
  if (typeof document === 'undefined' || !document.body) return fallback ?? 'light'
  try {
    if (!schemeProbe) {
      schemeProbe = document.createElement('div')
      schemeProbe.setAttribute('aria-hidden', 'true')
      schemeProbe.style.cssText =
        'position:fixed;top:-1px;left:-1px;width:1px;height:1px;opacity:0;pointer-events:none'
      document.body.appendChild(schemeProbe)
    }
    schemeProbe.style.backgroundColor = 'var(--bg)'
    const resolved = getComputedStyle(schemeProbe).backgroundColor
    const match = resolved.match(
      /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?/
    )
    if (!match) return fallback ?? 'light'
    if (match[4] !== undefined && Number(match[4]) === 0) return fallback ?? 'light'
    const luminance =
      (0.2126 * Number(match[1]) + 0.7152 * Number(match[2]) + 0.0722 * Number(match[3])) / 255
    return luminance < 0.45 ? 'dark' : 'light'
  } catch {
    return fallback ?? 'light'
  }
}

export const useAppearanceStore = defineStore('appearance', () => {
  const initial = readStored()
  const mode = ref<ThemeMode>(initial.mode)
  const activePackId = ref(initial.activePackId ?? '')
  const quickButton = ref(initial.quickButton !== false)
  const snapshot = ref<ThemePack | null>(initial.snapshot ?? null)
  const installed = ref<ThemePackEntry[]>([])
  const fontRecords = ref<FontRecord[]>([])
  const storageKind = ref<StorageKind>('idb')
  const storageError = ref('')
  const loaded = ref(false)
  const systemDark = ref(false)
  const previewTokens = ref<string | null>(null)
  const previewCss = ref('')
  let initialized = false

  const allEntries = computed<ThemePackEntry[]>(() => [...builtinEntries(), ...installed.value])

  const activeEntry = computed(
    () => allEntries.value.find((entry) => entry.pack.id === activePackId.value) ?? null
  )

  const activePack = computed<ThemePack | null>(() => {
    if (activeEntry.value) return activeEntry.value.pack
    if (snapshot.value && snapshot.value.id === activePackId.value) return snapshot.value
    return null
  })

  const activePackMissing = computed(
    () => Boolean(activePackId.value) && !activeEntry.value && Boolean(snapshot.value)
  )

  const resolvedTheme = computed<ResolvedTheme>(() => {
    if (mode.value === 'pack') return 'pack'
    return mode.value === 'system' ? (systemDark.value ? 'dark' : 'light') : mode.value
  })

  const installedPacks = computed(() =>
    installed.value.slice().sort((left, right) => right.updatedAt - left.updatedAt)
  )

  /** 主题包本体占用的空间（不含全局字体）。 */
  const packBytesTotal = computed(() =>
    installed.value.reduce((total, entry) => total + entry.bytes, 0)
  )

  /** 已装字体的体积；字体是全局共享的，装一次算一次。 */
  const fontBytesTotal = computed(() =>
    fontRecords.value.reduce((total, record) => total + record.bytes, 0)
  )

  /** 本机实际占用：包本体 + 字体（内置字体在 APK 里，不计入）。 */
  const installedBytes = computed(() => packBytesTotal.value + fontBytesTotal.value)

  const usedNames = computed(() => allEntries.value.map((entry) => entry.pack.name))

  function persist() {
    try {
      const pack = activePack.value
      const value: StoredAppearanceV2 = {
        version: 2,
        mode: mode.value,
        activePackId: activePackId.value || undefined,
        quickButton: quickButton.value,
        ...(mode.value === 'pack' && pack ? { snapshot: pack } : {})
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
    } catch {
      /* 隐私模式 / 容量满时只保留本次会话 */
    }
  }

  function ensureStyle(): HTMLStyleElement | null {
    if (typeof document === 'undefined') return null
    let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null
    if (!style) {
      style = document.createElement('style')
      style.id = STYLE_ID
      document.head.appendChild(style)
    }
    return style
  }

  const objectUrls = new Map<string, string>()

  const fontIndex = computed(() => {
    const map = new Map<string, FontRecord>()
    for (const record of fontRecords.value) map.set(record.key, record)
    return map
  })

  /** 能用的字体族：内置字体 + 已装字体 + 当前包声明的 */
  const availableFamilies = computed(() => {
    const names = new Set<string>()
    for (const record of fontRecords.value) names.add(record.family)
    for (const pack of BUILTIN_PACKS) {
      for (const font of pack.fonts ?? []) names.add(font.family)
    }
    for (const font of activePack.value?.fonts ?? []) names.add(font.family)
    return [...names]
  })

  function fontUrl(record: FontRecord): string | null {
    if (record.url) return record.url
    if (!record.blob) return null
    const cached = objectUrls.get(record.key)
    if (cached) return cached
    try {
      const url = URL.createObjectURL(record.blob)
      objectUrls.set(record.key, url)
      return url
    } catch {
      return null
    }
  }

  function revokeFontUrl(key: string) {
    const url = objectUrls.get(key)
    if (!url) return
    URL.revokeObjectURL(url)
    objectUrls.delete(key)
  }

  /** 按 family + weight + style 查全局字体表，内置字体优先。 */
  function resolveFont(font: ThemePackFont): ResolvedFont | null {
    const key = packFontKey(font)
    const builtin = builtinFontUrl(key)
    if (builtin) return builtin
    const record = fontIndex.value.get(key)
    if (!record) return null
    const url = fontUrl(record)
    return url ? { url, format: record.format } : null
  }

  /** 导出时要把字体一起打进包：声明过的 + `--font-family` 实际引用的。 */
  function fontsForExport(pack: ThemePack): ThemePackFont[] {
    const list = [...(pack.fonts ?? [])]
    const family = pack.tokens['--font-family']
    if (family && !(FONT_KEYWORDS as readonly string[]).includes(family)) {
      const known = list.some((font) => font.family.toLowerCase() === family.toLowerCase())
      if (!known) list.push({ family })
    }
    return list
  }

  /** 卸载最后一个引用某字体的包之后，把字体从表里清掉。 */
  async function collectUnusedFonts() {
    const used = new Set<string>()
    for (const entry of installed.value) {
      for (const font of entry.pack.fonts ?? []) used.add(font.family.toLowerCase())
      const family = entry.pack.tokens['--font-family']
      if (family) used.add(family.toLowerCase())
    }
    const orphans = fontRecords.value.filter((record) => !used.has(record.family.toLowerCase()))
    if (orphans.length === 0) return
    for (const record of orphans) {
      await removeFont(record.key)
      revokeFontUrl(record.key)
    }
    fontRecords.value = fontRecords.value.filter(
      (record) => !orphans.some((item) => item.key === record.key)
    )
  }

  function apply() {
    if (typeof document === 'undefined') return
    const style = ensureStyle()
    if (!style) return
    const root = document.documentElement

    let theme: string = resolvedTheme.value
    let css = ''

    const families = availableFamilies.value

    if (previewTokens.value !== null) {
      const preview = parseThemeText(previewTokens.value)
      if (!preview.error) {
        theme = 'preview'
        css = buildPreviewCss(preview.tokens, previewCss.value, families)
      }
    }

    if (!css && theme === 'pack') {
      const pack = activePack.value
      if (pack) css = buildPackCss(pack, { families, resolveFont })
    }

    if (theme === 'pack' && !css) {
      // 包已经不在了（例如清了应用数据），退回内置明暗，避免空样式。
      theme = systemDark.value ? 'dark' : 'light'
    }

    root.dataset.theme = theme
    style.textContent = css

    if (theme === 'pack' || theme === 'preview') {
      const fallback = theme === 'preview' ? null : (activePack.value?.base ?? null)
      root.style.colorScheme = detectScheme(fallback)
    } else {
      root.style.removeProperty('color-scheme')
    }
  }

  async function load() {
    for (const entry of pendingLegacyPacks) {
      const result = await savePackEntry(entry)
      if (!result.ok && result.error) storageError.value = result.error
    }
    pendingLegacyPacks = []
    const result = await loadPackEntries()
    const entries = result.entries
    storageKind.value = result.storage
    if (result.error) storageError.value = result.error

    // v1 的包把字体存在包里，搬到全局字体表后从包里摘掉。
    for (const entry of entries) {
      const carried = Object.keys(entry.files).filter((path) => path.startsWith('fonts/'))
      if (carried.length === 0) continue
      const migrated = await migratePackFonts(entry, carried)
      if (migrated) {
        const saved = await savePackEntry(migrated)
        if (saved.ok) Object.assign(entry, migrated)
      }
    }

    fontRecords.value = await loadFonts()
    installed.value = entries
    loaded.value = true
    apply()
  }

  /** 把旧包里自带的字体搬到字体表，并从文件表里删掉。 */
  async function migratePackFonts(
    entry: ThemePackEntry,
    carried: string[]
  ): Promise<ThemePackEntry | null> {
    const fonts: ThemePackFont[] = []
    for (const font of entry.pack.fonts ?? []) {
      const blob = font.path ? entry.files[font.path] : undefined
      if (!blob || !font.path) {
        fonts.push(font)
        continue
      }
      const normalized = normalizeFont(font)
      const saved = await saveFont({
        ...normalized,
        format: formatFromPath(font.path),
        source: 'archive',
        blob,
        bytes: blob.size,
        license: font.license ?? entry.pack.license,
        addedAt: entry.updatedAt || Date.now()
      })
      if (!saved.ok) {
        fonts.push(font)
        continue
      }
      fonts.push({ family: font.family, weight: font.weight, style: font.style })
    }

    if (fonts.every((font) => !font.path)) {
      const files = { ...entry.files }
      for (const path of carried) delete files[path]
      return {
        ...entry,
        pack: { ...entry.pack, fonts: fonts.length ? fonts : undefined },
        files
      }
    }
    return null
  }

  function init() {
    if (initialized) return
    initialized = true
    try {
      const query = window.matchMedia('(prefers-color-scheme: dark)')
      systemDark.value = query.matches
      query.addEventListener('change', (event) => {
        systemDark.value = event.matches
        apply()
      })
    } catch {
      systemDark.value = false
    }
    // 先用上次的快照渲染，首屏不闪；包本体到了再补一次。
    apply()
    void load()
  }

  function setMode(next: ThemeMode) {
    if (next === 'pack' && !activePack.value) return
    mode.value = next
    persist()
    apply()
  }

  function selectPack(id: string) {
    if (!allEntries.value.some((entry) => entry.pack.id === id)) return
    activePackId.value = id
    mode.value = 'pack'
    persist()
    apply()
  }

  function setQuickButton(next: boolean) {
    quickButton.value = next
    persist()
  }

  function setPreview(tokens: string, cssText = '') {
    previewTokens.value = tokens
    previewCss.value = cssText
    apply()
  }

  function clearPreview() {
    if (previewTokens.value === null) return
    previewTokens.value = null
    previewCss.value = ''
    apply()
  }

  function activate(entry: ThemePackEntry) {
    activePackId.value = entry.pack.id
    mode.value = 'pack'
    persist()
    apply()
  }

  async function createCustomTheme(text: string, cssText = ''): Promise<string> {
    const parsed = parseThemeText(text, { families: availableFamilies.value })
    if (parsed.error) return parsed.error
    if (Object.keys(parsed.tokens).length === 0) return '主题里没有变量'

    const extra = normalizeThemeCss(cssText)
    if (extra.error) return `高级样式：${extra.error}`

    const name = uniquePackName(parsed.name || 'AI 生成', usedNames.value)
    const id = nextPackId(allEntries.value)
    const pack = makePack({
      id,
      name,
      tokens: parsed.tokens,
      base: schemeFromTokens(parsed.tokens) ?? detectScheme()
    })
    if (extra.css) pack.css = extra.css
    const entry: ThemePackEntry = {
      pack,
      source: 'editor',
      files: {},
      bytes: packBytes(pack),
      updatedAt: Date.now()
    }
    const result = await savePackEntry(entry)
    if (!result.ok) return result.error

    installed.value = [...installed.value, entry]
    activate(entry)
    return ''
  }

  async function updateCustomTheme(id: string, text: string, cssText = ''): Promise<string> {
    const entry = installed.value.find((item) => item.pack.id === id)
    if (!entry) return '主题不存在'
    if (entry.source === 'builtin') return '内置主题不能编辑，先另存为我的主题'

    const parsed = parseThemeText(text, { families: availableFamilies.value })
    if (parsed.error) return parsed.error
    if (Object.keys(parsed.tokens).length === 0) return '主题里没有变量'

    const extra = normalizeThemeCss(cssText)
    if (extra.error) return `高级样式：${extra.error}`

    const others = usedNames.value.filter((name) => name !== entry.pack.name)
    const pack: ThemePack = {
      ...entry.pack,
      name: uniquePackName(parsed.name || entry.pack.name, others),
      tokens: parsed.tokens,
      base: schemeFromTokens(parsed.tokens) ?? entry.pack.base
    }
    if (extra.css) pack.css = extra.css
    else delete pack.css
    const next: ThemePackEntry = {
      ...entry,
      pack,
      bytes: packBytes(pack),
      updatedAt: Date.now()
    }
    const result = await savePackEntry(next)
    if (!result.ok) return result.error

    installed.value = installed.value.map((item) => (item.pack.id === id ? next : item))
    if (activePackId.value === id) apply()
    else persist()
    return ''
  }

  /** 把任意包复制成可编辑副本；字体是全局资源，不需要复制二进制。 */
  async function duplicatePack(id: string): Promise<string> {
    const entry = allEntries.value.find((item) => item.pack.id === id)
    if (!entry) return '主题不存在'

    const pack: ThemePack = {
      ...entry.pack,
      id: nextPackId(allEntries.value),
      name: uniquePackName(`${entry.pack.name} 副本`, usedNames.value),
      version: '1.0.0',
      author: '我自己'
    }
    const created: ThemePackEntry = {
      pack,
      source: 'editor',
      files: {},
      bytes: packBytes(pack),
      updatedAt: Date.now()
    }
    const result = await savePackEntry(created)
    if (!result.ok) return result.error

    installed.value = [...installed.value, created]
    activate(created)
    return ''
  }

  async function deletePack(id: string) {
    const entry = installed.value.find((item) => item.pack.id === id)
    if (!entry || entry.source === 'builtin') return
    await removePackEntry(id)
    installed.value = installed.value.filter((item) => item.pack.id !== id)
    await collectUnusedFonts()
    if (activePackId.value === id) {
      activePackId.value = ''
      snapshot.value = null
      mode.value = 'system'
      persist()
      apply()
    }
  }

  /** 安装一份 `.tooltheme`；同 ID 已装过时不覆盖，交给调用方确认。 */
  async function installArchive(
    bytes: Uint8Array,
    options: { replace?: boolean } = {}
  ): Promise<InstallResult> {
    const opened = openPackArchive(bytes)
    if (opened.error || !opened.entry) return { error: opened.error, conflict: null }
    const entry = opened.entry

    const collision = installed.value.find((item) => item.pack.id === entry.pack.id)
    if (collision && !options.replace) {
      return {
        error: '',
        conflict: {
          id: collision.pack.id,
          name: collision.pack.name,
          version: collision.pack.version,
          incoming: entry.pack.version
        }
      }
    }

    // 先把字体写进全局表，失败就不继续，避免留下半个包
    for (const item of opened.fonts) {
      const normalized = normalizeFont(item.font)
      const saved = await saveFont({
        ...normalized,
        format: formatFromPath(item.path),
        source: 'archive',
        blob: new Blob([item.data.slice()], { type: fontMime(item.path) }),
        bytes: item.data.byteLength,
        license: item.font.license ?? entry.pack.license,
        addedAt: Date.now()
      })
      if (!saved.ok) return { error: saved.error, conflict: null }
    }
    if (opened.fonts.length) fontRecords.value = await loadFonts()

    const result = await savePackEntry(entry)
    if (!result.ok) return { error: result.error, conflict: null }

    installed.value = collision
      ? installed.value.map((item) => (item.pack.id === entry.pack.id ? entry : item))
      : [...installed.value, entry]
    activate(entry)
    return { error: '', conflict: null }
  }

  /** 导出一份主题包；内置包的字体从构建产物地址取回。 */
  async function exportPack(
    id: string
  ): Promise<{ blob: Blob | null; name: string; error: string }> {
    const entry = allEntries.value.find((item) => item.pack.id === id)
    if (!entry) return { blob: null, name: '', error: '主题不存在' }
    const pack: ThemePack = { ...entry.pack, fonts: fontsForExport(entry.pack) }
    const built = await buildPackArchive(pack, entry.files, {
      resolveFont: async (font) => {
        const key = packFontKey(font)
        const builtin = builtinFontUrl(key)
        if (builtin) {
          try {
            const response = await fetch(builtin.url)
            if (!response.ok) return null
            return { bytes: new Uint8Array(await response.arrayBuffer()), format: builtin.format }
          } catch {
            return null
          }
        }
        const record = fontIndex.value.get(key)
        if (!record?.blob) return null
        return { bytes: new Uint8Array(await record.blob.arrayBuffer()), format: record.format }
      }
    })
    return {
      blob: built.blob,
      name: built.blob ? archiveFileName(entry.pack) : '',
      error: built.error
    }
  }

  async function installFile(
    file: File,
    options: { replace?: boolean } = {}
  ): Promise<InstallResult> {
    if (file.size > MAX_ARCHIVE_BYTES) return { error: '主题包太大了（上限 32MB）', conflict: null }
    const bytes = new Uint8Array(await file.arrayBuffer())
    return installArchive(bytes, options)
  }

  function exportThemes(): string {
    const themes = installed.value
      .filter((entry) => entry.source === 'editor')
      .map((entry) => ({
        name: entry.pack.name,
        tokens: Object.entries(entry.pack.tokens)
          .map(([name, value]) => `${name}: ${value};`)
          .join('\n')
      }))
    return JSON.stringify({ version: 1, type: 'toolbox-theme', themes }, null, 2)
  }

  async function importThemes(json: string): Promise<{ added: number; error: string }> {
    let parsed: unknown
    try {
      parsed = JSON.parse(json)
    } catch {
      return { added: 0, error: 'JSON 格式不正确' }
    }
    if (!parsed || typeof parsed !== 'object') {
      return { added: 0, error: 'JSON 内容不是主题文件' }
    }
    const data = parsed as { version?: unknown; type?: unknown; themes?: unknown }
    if (data.type !== 'toolbox-theme' || !Array.isArray(data.themes)) {
      return { added: 0, error: '不是有效的主题文件' }
    }

    const added: ThemePackEntry[] = []
    const names = usedNames.value.slice()
    const ids = allEntries.value.slice()

    for (let index = 0; index < data.themes.length; index += 1) {
      const item = data.themes[index] as { name?: unknown; tokens?: unknown }
      if (!item || typeof item.tokens !== 'string') {
        return { added: 0, error: `第 ${index + 1} 套主题缺少 tokens` }
      }
      const tokenized = parseThemeText(item.tokens)
      if (tokenized.error) {
        return { added: 0, error: `第 ${index + 1} 套主题：${tokenized.error}` }
      }
      const name = uniquePackName(
        (typeof item.name === 'string' && item.name.trim()) || tokenized.name || 'AI 生成',
        names
      )
      names.push(name)
      const id = nextPackId(ids)
      const pack = makePack({
        id,
        name,
        tokens: tokenized.tokens,
        base: schemeFromTokens(tokenized.tokens) ?? 'light'
      })
      const entry: ThemePackEntry = {
        pack,
        source: 'editor',
        files: {},
        bytes: packBytes(pack),
        updatedAt: Date.now()
      }
      ids.push(entry)
      added.push(entry)
    }

    if (added.length === 0) return { added: 0, error: '文件里没有主题' }

    for (const entry of added) {
      const result = await savePackEntry(entry)
      if (!result.ok) return { added: 0, error: result.error }
    }
    installed.value = [...installed.value, ...added]
    persist()
    apply()
    return { added: added.length, error: '' }
  }

  return {
    mode,
    activePackId,
    activeEntry,
    activePack,
    activePackMissing,
    allEntries,
    installedPacks,
    installedBytes,
    availableFamilies,
    fontRecords,
    storageKind,
    storageError,
    loaded,
    quickButton,
    resolvedTheme,
    fontKeywordOptions: FONT_KEYWORDS,
    init,
    setMode,
    selectPack,
    setQuickButton,
    setPreview,
    clearPreview,
    createCustomTheme,
    updateCustomTheme,
    duplicatePack,
    deletePack,
    installArchive,
    installFile,
    exportPack,
    exportThemes,
    importThemes,
    isBuiltin: (id: string) => Boolean(findBuiltinEntry(id))
  }
})
