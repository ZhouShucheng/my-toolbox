<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import { Braces, Monitor, Moon, ShieldCheck, Sun } from 'lucide-vue-next'
import { APP_NAME, APP_TAGLINE } from './site'
import { useSettingsStore } from './stores/settings'

const settings = useSettingsStore()

const themeIcon = computed(() => {
  if (settings.theme === 'system') return Monitor
  return settings.theme === 'dark' ? Moon : Sun
})

const themeLabel = computed(() => {
  if (settings.theme === 'system') return '跟随系统'
  return settings.theme === 'dark' ? '深色模式' : '浅色模式'
})
</script>

<template>
  <div class="app">
    <header class="app-header">
      <div class="app-header-inner">
        <RouterLink class="brand" to="/">
          <span class="brand-mark" aria-hidden="true">
            <Braces :size="21" :stroke-width="2.2" />
          </span>
          <span class="brand-text">
            <strong>{{ APP_NAME }}</strong>
            <span>{{ APP_TAGLINE }}</span>
          </span>
        </RouterLink>

        <button
          class="icon-btn"
          type="button"
          :aria-label="`切换主题，当前${themeLabel}`"
          :title="`主题：${themeLabel}`"
          @click="settings.cycleTheme()"
        >
          <component :is="themeIcon" :size="19" />
        </button>
      </div>
    </header>

    <main class="app-main">
      <RouterView />
    </main>

    <footer class="app-footer">
      <ShieldCheck :size="14" aria-hidden="true" />
      <span>书签与 JSON 数据仅在本机处理</span>
    </footer>
  </div>
</template>
