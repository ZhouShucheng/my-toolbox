<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronDown, Monitor, Moon, Palette, Settings2, Sun } from 'lucide-vue-next'
import { useRoute, useRouter } from 'vue-router'
import AppDialog from './AppDialog.vue'
import { useAppearanceStore, type ThemeMode } from '../stores/appearance'

const appearance = useAppearanceStore()
const router = useRouter()
const route = useRoute()
const open = ref(false)
const visible = computed(() => appearance.quickButton && !route.path.startsWith('/settings'))

const modes: Array<{ id: Extract<ThemeMode, 'system' | 'light' | 'dark'>; label: string }> = [
  { id: 'system', label: '系统' },
  { id: 'light', label: '浅色' },
  { id: 'dark', label: '深色' }
]

const selectValue = computed(() => {
  if (appearance.mode === 'preset') return `preset:${appearance.presetId}`
  if (appearance.mode === 'custom' && appearance.activeCustomId) {
    return `custom:${appearance.activeCustomId}`
  }
  return ''
})

function onSelect(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value.startsWith('preset:')) {
    appearance.setPreset(value.slice('preset:'.length))
    return
  }
  if (value.startsWith('custom:')) {
    appearance.selectCustomTheme(value.slice('custom:'.length))
  }
}

function openSettings() {
  open.value = false
  router.push('/settings')
}
</script>

<template>
  <button
    v-if="visible"
    class="theme-quick-button"
    type="button"
    aria-label="快速切换主题"
    @click="open = true"
  >
    <Palette :size="18" aria-hidden="true" />
  </button>

  <AppDialog :open="open" title="外观" @close="open = false">
    <div class="quick-theme">
      <div class="appearance-mode">
        <span class="appearance-mode-label">默认主题</span>
        <div class="appearance-segmented" role="group" aria-label="默认主题">
          <button
            v-for="item in modes"
            :key="item.id"
            type="button"
            :class="{ 'is-active': appearance.mode === item.id }"
            :aria-pressed="appearance.mode === item.id"
            @click="appearance.setMode(item.id)"
          >
            <Monitor v-if="item.id === 'system'" :size="14" aria-hidden="true" />
            <Sun v-else-if="item.id === 'light'" :size="14" aria-hidden="true" />
            <Moon v-else :size="14" aria-hidden="true" />
            {{ item.label }}
          </button>
        </div>
      </div>

      <div class="quick-theme-custom">
        <span class="appearance-mode-label">自定义主题</span>
        <div class="appearance-select-wrap">
          <select :value="selectValue" aria-label="快速选择自定义主题" @change="onSelect">
            <option value="" disabled>未启用</option>
            <optgroup label="内置主题">
              <option
                v-for="preset in appearance.presets"
                :key="preset.id"
                :value="`preset:${preset.id}`"
              >
                {{ preset.name }}
              </option>
            </optgroup>
            <optgroup v-if="appearance.customThemes.length" label="我的主题">
              <option
                v-for="theme in appearance.customThemes"
                :key="theme.id"
                :value="`custom:${theme.id}`"
              >
                {{ theme.name }}
              </option>
            </optgroup>
          </select>
          <ChevronDown :size="14" aria-hidden="true" />
        </div>
      </div>
    </div>

    <template #footer>
      <button class="btn btn-sm" type="button" @click="openSettings">
        <Settings2 :size="14" aria-hidden="true" />
        管理主题
      </button>
      <button class="btn btn-primary btn-sm" type="button" @click="open = false">完成</button>
    </template>
  </AppDialog>
</template>

<style scoped>
.theme-quick-button {
  position: fixed;
  right: calc(12px * var(--density));
  bottom: calc(80px * var(--density) + env(safe-area-inset-bottom));
  z-index: 35;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: var(--border-width) solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--primary);
  box-shadow: var(--shadow);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.theme-quick-button:active {
  transform: translateY(1px);
}

.quick-theme {
  display: grid;
  gap: calc(14px * var(--density));
}

.quick-theme-custom {
  display: grid;
  gap: calc(8px * var(--density));
}

.quick-theme-custom .appearance-select-wrap {
  max-width: none;
}
</style>
