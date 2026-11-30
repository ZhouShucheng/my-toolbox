import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'

export type ThemeMode = 'system' | 'light' | 'dark'

const THEME_KEY = 'json-toolbox:theme'

function readTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved
  } catch {
    /* localStorage 不可用时忽略 */
  }
  return 'system'
}

export const useSettingsStore = defineStore('settings', () => {
  const theme = ref<ThemeMode>(readTheme())
  const media = window.matchMedia('(prefers-color-scheme: dark)')

  const isDark = computed(
    () => theme.value === 'dark' || (theme.value === 'system' && media.matches)
  )

  function applyTheme() {
    document.documentElement.dataset.theme = isDark.value ? 'dark' : 'light'
  }

  function cycleTheme() {
    theme.value = theme.value === 'system' ? 'light' : theme.value === 'light' ? 'dark' : 'system'
  }

  watch(
    theme,
    (value) => {
      try {
        localStorage.setItem(THEME_KEY, value)
      } catch {
        /* 忽略写入失败 */
      }
      applyTheme()
    },
    { immediate: true }
  )

  media.addEventListener('change', () => {
    if (theme.value === 'system') applyTheme()
  })

  return { theme, isDark, cycleTheme }
})
