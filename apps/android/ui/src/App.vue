<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { Bookmark, Clapperboard, Settings2, Wrench } from 'lucide-vue-next'
import ThemeQuickButton from './components/ThemeQuickButton.vue'

const route = useRoute()

const tabs = [
  { id: 'media', label: '解析', to: '/media', icon: Clapperboard },
  { id: 'bookmarks', label: '书签', to: '/bookmarks', icon: Bookmark },
  { id: 'tools', label: '工具', to: '/tools', icon: Wrench },
  { id: 'settings', label: '设置', to: '/settings', icon: Settings2 }
] as const

const activeId = computed(() => {
  const path = route.path
  if (path.startsWith('/bookmarks')) return 'bookmarks'
  if (path.startsWith('/tools')) return 'tools'
  if (path.startsWith('/settings')) return 'settings'
  return 'media'
})
</script>

<template>
  <div class="app-shell">
    <main class="app-main app-main-with-tabbar">
      <RouterView v-slot="{ Component }">
        <KeepAlive include="MediaView">
          <component :is="Component" />
        </KeepAlive>
      </RouterView>
    </main>

    <nav class="app-tabbar" aria-label="主导航">
      <RouterLink
        v-for="tab in tabs"
        :key="tab.id"
        :to="tab.to"
        class="app-tab"
        :class="{ 'is-active': activeId === tab.id }"
        :aria-current="activeId === tab.id ? 'page' : undefined"
      >
        <component :is="tab.icon" :size="21" aria-hidden="true" />
        <span>{{ tab.label }}</span>
      </RouterLink>
    </nav>

    <ThemeQuickButton />
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
  min-height: 100dvh;
}

.app-main-with-tabbar {
  padding-bottom: calc(88px * var(--density) + env(safe-area-inset-bottom));
}

.app-tabbar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 40;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: calc(4px * var(--density));
  padding: calc(6px * var(--density)) calc(8px * var(--density))
    calc(6px * var(--density) + env(safe-area-inset-bottom));
  border-top: var(--border-width) solid var(--border);
  background: var(--bar-bg);
  backdrop-filter: blur(var(--backdrop-blur));
  -webkit-backdrop-filter: blur(var(--backdrop-blur));
}

.app-tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: calc(2px * var(--density));
  min-height: 48px;
  padding: calc(6px * var(--density)) calc(4px * var(--density));
  border-radius: var(--radius-sm);
  color: var(--label);
  font-size: var(--fs-sm);
  font-weight: var(--weight-base);
  text-decoration: none;
  -webkit-tap-highlight-color: transparent;
  transition:
    color calc(0.15s * var(--motion-scale)) ease,
    background-color calc(0.15s * var(--motion-scale)) ease;
}

.app-tab.is-active {
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: var(--weight-strong);
}

.app-tab:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
}
</style>
