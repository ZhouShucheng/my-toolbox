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
        <component :is="tab.icon" :size="21" :stroke-width="2" aria-hidden="true" />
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
  padding-bottom: calc(88px + env(safe-area-inset-bottom));
}

.app-tabbar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 40;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
  border-top: 1px solid var(--border);
  background: var(--surface);
  box-shadow: 0 -4px 16px rgb(15 23 42 / 4%);
}

.app-tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-height: 48px;
  padding: 6px 4px;
  border-radius: 12px;
  color: var(--label);
  font-size: var(--fs-sm);
  font-weight: 500;
  text-decoration: none;
  -webkit-tap-highlight-color: transparent;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;
}

.app-tab.is-active {
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}

.app-tab:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: -2px;
}
</style>
