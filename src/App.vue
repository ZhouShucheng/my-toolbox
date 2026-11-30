<script setup lang="ts">
import { computed } from 'vue'
import { RouterView } from 'vue-router'
import { Braces, Monitor, Moon, ShieldCheck, Sun } from 'lucide-vue-next'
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
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">
            <Braces :size="21" :stroke-width="2.2" />
          </span>
          <div class="brand-text">
            <strong>JSON 工具箱</strong>
            <span>格式化 · 压缩 · 校验</span>
          </div>
        </div>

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
      <span>所有数据仅在本机处理，不会上传</span>
    </footer>
  </div>
</template>
