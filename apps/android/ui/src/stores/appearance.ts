import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

export type ThemeMode = 'system' | 'light' | 'dark'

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
  useCustom?: boolean
  customLight?: string
  customDark?: string
}

function normalizeMode(value: unknown): ThemeMode {
  return value === 'light' || value === 'dark' ? value : 'system'
}

function readStored(): StoredAppearance {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as StoredAppearance
    return {
      mode: normalizeMode(parsed.mode),
      useCustom: parsed.useCustom === true,
      customLight: typeof parsed.customLight === 'string' ? parsed.customLight : '',
      customDark: typeof parsed.customDark === 'string' ? parsed.customDark : ''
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
  const useCustom = ref(initial.useCustom === true)
  const customLight = ref(initial.customLight ?? '')
  const customDark = ref(initial.customDark ?? '')
  const systemDark = ref(false)
  let initialized = false

  const resolvedMode = computed<'light' | 'dark'>(() =>
    mode.value === 'system' ? (systemDark.value ? 'dark' : 'light') : mode.value
  )

  function persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          mode: mode.value,
          useCustom: useCustom.value,
          customLight: customLight.value,
          customDark: customDark.value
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
    document.documentElement.dataset.theme = resolvedMode.value

    const style = ensureStyle()
    if (!style) return
    if (!useCustom.value) {
      style.textContent = ''
      return
    }

    const light = sanitizeThemeTokens(customLight.value)
    const dark = sanitizeThemeTokens(customDark.value)
    if (light.error || dark.error) {
      style.textContent = ''
      return
    }

    style.textContent = [
      `:root[data-theme='light'] {`,
      light.css,
      `}`,
      `:root[data-theme='dark'] {`,
      dark.css,
      `}`
    ]
      .filter(Boolean)
      .join('\n')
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
    mode.value = normalizeMode(next)
    persist()
    apply()
  }

  function setUseCustom(next: boolean) {
    useCustom.value = next
    persist()
    apply()
  }

  /** 保存前同时校验浅色和深色，任何一边失败都不写入。 */
  function saveCustom(light: string, dark: string): string {
    const lightResult = sanitizeThemeTokens(light)
    if (lightResult.error) return `浅色：${lightResult.error}`
    const darkResult = sanitizeThemeTokens(dark)
    if (darkResult.error) return `深色：${darkResult.error}`

    customLight.value = light
    customDark.value = dark
    useCustom.value = true
    persist()
    apply()
    return ''
  }

  function resetCustom() {
    customLight.value = ''
    customDark.value = ''
    useCustom.value = false
    persist()
    apply()
  }

  return {
    mode,
    useCustom,
    customLight,
    customDark,
    resolvedMode,
    init,
    setMode,
    setUseCustom,
    saveCustom,
    resetCustom
  }
})
