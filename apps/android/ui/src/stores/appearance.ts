import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

export type ThemeMode = 'system' | 'light' | 'dark' | 'custom' | 'preset'

export interface CustomTheme {
  id: string
  name: string
  tokens: string
  updatedAt: number
}

export interface BuiltinPreset {
  id: string
  name: string
  tokens: string
}

export const BUILTIN_PRESETS: BuiltinPreset[] = [
  {
    id: 'warm',
    name: '暖砂纸',
    tokens: [
      '--bg: #f7f3ea;',
      '--surface: #fffdf8;',
      '--surface-2: #f1eadf;',
      '--border: #e3d8c8;',
      '--text: #241f19;',
      '--muted: #7d6e5d;',
      '--primary: #b45309;',
      '--primary-soft: rgba(180, 83, 9, 0.12);',
      '--on-primary: #ffffff;',
      '--success: #2f7d5c;',
      '--danger: #b91c1c;',
      '--radius: 16px;',
      '--font-size: 16px;'
    ].join('\n')
  },
  {
    id: 'lime',
    name: '青柠夜',
    tokens: [
      '--bg: #07120f;',
      '--surface: #0d1a16;',
      '--surface-2: #12231d;',
      '--border: #1f3a30;',
      '--text: #e7f5ee;',
      '--muted: #93b3a5;',
      '--primary: #4ade80;',
      '--primary-soft: rgba(74, 222, 128, 0.14);',
      '--on-primary: #052e16;',
      '--success: #34d399;',
      '--danger: #fb7185;',
      '--radius: 14px;',
      '--font-size: 16px;'
    ].join('\n')
  }
]

const STORAGE_KEY = 'toolbox:appearance'
const STYLE_ID = 'toolbox-custom-theme'

const TOKEN_TYPES: Record<string, 'color' | 'radius' | 'font-size'> = {
  '--bg': 'color',
  '--surface': 'color',
  '--surface-2': 'color',
  '--border': 'color',
  '--text': 'color',
  '--muted': 'color',
  '--primary': 'color',
  '--primary-soft': 'color',
  '--on-primary': 'color',
  '--success': 'color',
  '--danger': 'color',
  '--radius': 'radius',
  '--font-size': 'font-size'
}

interface StoredAppearance {
  mode?: ThemeMode
  activeCustomId?: string
  customThemes?: CustomTheme[]
  presetId?: string
  quickButton?: boolean
  /** 旧版兼容字段 */
  useCustom?: boolean
  customLight?: string
  customDark?: string
}

function normalizeMode(value: unknown): ThemeMode {
  return value === 'light' || value === 'dark' || value === 'custom' || value === 'preset'
    ? value
    : 'system'
}

function normalizePresetId(value: unknown): string {
  if (value === 'midnight') return 'lime'
  return typeof value === 'string' && BUILTIN_PRESETS.some((preset) => preset.id === value)
    ? value
    : BUILTIN_PRESETS[0].id
}

function normalizeThemes(value: unknown): CustomTheme[] {
  if (!Array.isArray(value)) return []
  const themes: CustomTheme[] = []
  const names = new Set<string>()
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const raw = item as Partial<CustomTheme>
    if (typeof raw.id !== 'string' || typeof raw.tokens !== 'string') continue

    const base = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '未命名主题'
    let name = base
    let index = 2
    while (names.has(name.toLowerCase())) {
      name = `${base} ${index}`
      index += 1
    }
    names.add(name.toLowerCase())

    themes.push({
      id: raw.id,
      name,
      tokens: raw.tokens,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now()
    })
  }
  return themes
}

export function themeNameFromTokens(text: string): string {
  const match = text.match(/\/\*\s*(?:主题名称|主题名|theme\s*name)\s*[:：]\s*([^*\n]+?)\s*\*\//i)
  return match ? match[1].trim().slice(0, 40) : ''
}

function readStored(): StoredAppearance {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as StoredAppearance
    const customThemes = normalizeThemes(parsed.customThemes)

    // 旧版是“覆盖层”结构，迁移成一套独立自定义主题。
    if (customThemes.length === 0) {
      const legacyLight = typeof parsed.customLight === 'string' ? parsed.customLight : ''
      const legacyDark = typeof parsed.customDark === 'string' ? parsed.customDark : ''
      const legacyTokens =
        parsed.mode === 'dark' ? legacyDark || legacyLight : legacyLight || legacyDark
      if (legacyTokens.trim()) {
        customThemes.push({
          id: 'custom-legacy',
          name: '我的主题',
          tokens: legacyTokens,
          updatedAt: Date.now()
        })
      }
    }

    let activeCustomId =
      typeof parsed.activeCustomId === 'string'
        ? parsed.activeCustomId
        : (customThemes[0]?.id ?? '')
    if (!customThemes.some((theme) => theme.id === activeCustomId)) {
      activeCustomId = customThemes[0]?.id ?? ''
    }

    let mode = normalizeMode(parsed.mode)
    if (parsed.useCustom === true && customThemes.length > 0) mode = 'custom'
    if (mode === 'custom' && !activeCustomId && customThemes.length > 0) {
      activeCustomId = customThemes[0].id
    }
    if (mode === 'custom' && !activeCustomId) mode = 'system'

    return {
      mode,
      activeCustomId,
      customThemes,
      presetId: normalizePresetId(parsed.presetId),
      quickButton: parsed.quickButton !== false
    }
  } catch {
    return {}
  }
}

function supports(property: string, value: string): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    ? CSS.supports(property, value)
    : true
}

/** 只接受 `--变量: 值;`，避免用户把选择器或脚本注入页面。 */
export function sanitizeThemeTokens(text: string): { css: string; error: string } {
  const lines = text.split(/\r?\n/)
  const declarations: string[] = []

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim()
    if (!line || line.startsWith('/*')) continue

    const match = line.match(/^(--[\w-]+)\s*:\s*(.+?)\s*;?$/)
    if (!match) {
      return { css: '', error: `第 ${index + 1} 行格式不对，应为 --变量: 值;` }
    }

    const name = match[1]
    const value = match[2].trim()
    const type = TOKEN_TYPES[name]
    if (!type) {
      return { css: '', error: `第 ${index + 1} 行不支持变量 ${name}` }
    }

    if (/[{}<>]|@import|url\s*\(|expression|javascript:|behavior:|-moz-binding/i.test(value)) {
      return { css: '', error: `第 ${index + 1} 行包含不允许的内容` }
    }

    const ok =
      type === 'color'
        ? supports('color', value)
        : type === 'radius'
          ? supports('border-radius', value)
          : supports('font-size', value)

    if (!ok) {
      return { css: '', error: `第 ${index + 1} 行的值不合法` }
    }

    declarations.push(`${name}: ${value};`)
  }

  return { css: declarations.join('\n'), error: '' }
}

export const useAppearanceStore = defineStore('appearance', () => {
  const initial = readStored()
  const mode = ref<ThemeMode>(normalizeMode(initial.mode))
  const customThemes = ref<CustomTheme[]>(initial.customThemes ?? [])
  const activeCustomId = ref(initial.activeCustomId ?? '')
  const presetId = ref(normalizePresetId(initial.presetId))
  const quickButton = ref(initial.quickButton !== false)
  const systemDark = ref(false)
  const previewTokens = ref<string | null>(null)
  let initialized = false

  const activeCustomTheme = computed(
    () => customThemes.value.find((theme) => theme.id === activeCustomId.value) ?? null
  )

  const resolvedTheme = computed<'light' | 'dark' | 'custom' | 'preset'>(() => {
    if (mode.value === 'custom') return 'custom'
    if (mode.value === 'preset') return 'preset'
    return mode.value === 'system' ? (systemDark.value ? 'dark' : 'light') : mode.value
  })

  function persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          mode: mode.value,
          activeCustomId: activeCustomId.value,
          customThemes: customThemes.value,
          presetId: presetId.value,
          quickButton: quickButton.value
        })
      )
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

  function apply() {
    if (typeof document === 'undefined') return
    const style = ensureStyle()
    if (!style) return

    if (previewTokens.value !== null) {
      const preview = sanitizeThemeTokens(previewTokens.value)
      if (!preview.error) {
        document.documentElement.dataset.theme = 'preview'
        style.textContent = `:root[data-theme='preview'] {\n${preview.css}\n}`
        return
      }
    }

    document.documentElement.dataset.theme = resolvedTheme.value

    if (mode.value === 'preset') {
      const preset = BUILTIN_PRESETS.find((item) => item.id === presetId.value)
      style.textContent = preset ? `:root[data-theme='preset'] {\n${preset.tokens}\n}` : ''
      return
    }

    if (mode.value !== 'custom' || !activeCustomTheme.value) {
      style.textContent = ''
      return
    }

    const result = sanitizeThemeTokens(activeCustomTheme.value.tokens)
    if (result.error) {
      style.textContent = ''
      return
    }

    style.textContent = `:root[data-theme='custom'] {\n${result.css}\n}`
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
    apply()
  }

  function setMode(next: ThemeMode) {
    if (next === 'custom' && !activeCustomTheme.value) return
    mode.value = normalizeMode(next)
    persist()
    apply()
  }

  function setPreset(id: string) {
    if (!BUILTIN_PRESETS.some((preset) => preset.id === id)) return
    presetId.value = id
    mode.value = 'preset'
    persist()
    apply()
  }

  function setQuickButton(next: boolean) {
    quickButton.value = next
    persist()
  }

  function setPreview(tokens: string) {
    previewTokens.value = tokens
    apply()
  }

  function clearPreview() {
    if (previewTokens.value === null) return
    previewTokens.value = null
    apply()
  }

  function selectCustomTheme(id: string) {
    const theme = customThemes.value.find((item) => item.id === id)
    if (!theme) return
    activeCustomId.value = theme.id
    mode.value = 'custom'
    persist()
    apply()
  }

  /** 名称不区分大小写去重；重名自动加序号，不再允许两个相同主题名。 */
  function uniqueThemeName(base: string, excludeId?: string): string {
    const clean = base.trim().slice(0, 40) || 'AI 生成'
    const used = new Set(
      customThemes.value
        .filter((theme) => theme.id !== excludeId)
        .map((theme) => theme.name.toLowerCase())
    )
    let name = clean
    let index = 2
    while (used.has(name.toLowerCase())) {
      name = `${clean} ${index}`
      index += 1
    }
    return name
  }

  function createCustomTheme(tokens: string): string {
    const result = sanitizeThemeTokens(tokens)
    if (result.error) return result.error

    const theme: CustomTheme = {
      id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: uniqueThemeName(themeNameFromTokens(tokens) || 'AI 生成'),
      tokens,
      updatedAt: Date.now()
    }
    customThemes.value = [...customThemes.value, theme]
    activeCustomId.value = theme.id
    mode.value = 'custom'
    persist()
    apply()
    return ''
  }

  function updateCustomTheme(id: string, tokens: string): string {
    const result = sanitizeThemeTokens(tokens)
    if (result.error) return result.error

    const index = customThemes.value.findIndex((theme) => theme.id === id)
    if (index < 0) return '主题不存在'

    const current = customThemes.value[index]
    const parsedName = themeNameFromTokens(tokens)
    const next = [...customThemes.value]
    next[index] = {
      ...current,
      name: uniqueThemeName(parsedName || current.name, id),
      tokens,
      updatedAt: Date.now()
    }
    customThemes.value = next
    persist()
    apply()
    return ''
  }

  function deleteCustomTheme(id: string) {
    customThemes.value = customThemes.value.filter((theme) => theme.id !== id)
    if (activeCustomId.value === id) {
      activeCustomId.value = customThemes.value[0]?.id ?? ''
    }
    if (mode.value === 'custom' && !activeCustomId.value) mode.value = 'system'
    persist()
    apply()
  }

  function exportThemes(): string {
    return JSON.stringify(
      {
        version: 1,
        type: 'toolbox-theme',
        themes: customThemes.value.map((theme) => ({
          name: theme.name,
          tokens: theme.tokens
        }))
      },
      null,
      2
    )
  }

  function importThemes(json: string): { added: number; error: string } {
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

    const imported: CustomTheme[] = []
    const usedNames = new Set(customThemes.value.map((theme) => theme.name.toLowerCase()))

    function importedName(base: string): string {
      let name = base.trim().slice(0, 40) || 'AI 生成'
      let suffix = 2
      while (usedNames.has(name.toLowerCase())) {
        name = `${base.trim().slice(0, 40) || 'AI 生成'} ${suffix}`
        suffix += 1
      }
      usedNames.add(name.toLowerCase())
      return name
    }

    for (let index = 0; index < data.themes.length; index += 1) {
      const item = data.themes[index]
      if (!item || typeof item !== 'object') {
        return { added: 0, error: `第 ${index + 1} 套主题格式不正确` }
      }
      const raw = item as { name?: unknown; tokens?: unknown }
      if (typeof raw.tokens !== 'string') {
        return { added: 0, error: `第 ${index + 1} 套主题缺少 tokens` }
      }
      const result = sanitizeThemeTokens(raw.tokens)
      if (result.error) {
        return { added: 0, error: `第 ${index + 1} 套主题：${result.error}` }
      }

      const nameSource =
        (typeof raw.name === 'string' && raw.name.trim()) ||
        themeNameFromTokens(raw.tokens) ||
        'AI 生成'
      imported.push({
        id: `custom-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 7)}`,
        name: importedName(nameSource),
        tokens: raw.tokens,
        updatedAt: Date.now()
      })
    }

    if (imported.length === 0) {
      return { added: 0, error: '文件里没有主题' }
    }

    customThemes.value = [...customThemes.value, ...imported]
    persist()
    apply()
    return { added: imported.length, error: '' }
  }

  return {
    mode,
    customThemes,
    activeCustomId,
    activeCustomTheme,
    presets: BUILTIN_PRESETS,
    presetId,
    resolvedTheme,
    quickButton,
    init,
    setMode,
    setPreset,
    setQuickButton,
    setPreview,
    clearPreview,
    exportThemes,
    importThemes,
    selectCustomTheme,
    createCustomTheme,
    updateCustomTheme,
    deleteCustomTheme
  }
})
