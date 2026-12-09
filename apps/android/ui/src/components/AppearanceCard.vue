<script setup lang="ts">
import { computed, ref, type Component } from 'vue'
import { ChevronRight, Monitor, Moon, Palette, RotateCcw, Sun } from 'lucide-vue-next'
import AppDialog from './AppDialog.vue'
import { useAppearanceStore, type ThemeMode } from '../stores/appearance'

const appearance = useAppearanceStore()
const open = ref(false)
const tab = ref<'light' | 'dark'>('light')
const lightText = ref('')
const darkText = ref('')
const error = ref('')

const modes: Array<{ id: ThemeMode; label: string; icon: Component }> = [
  { id: 'system', label: '跟随系统', icon: Monitor },
  { id: 'light', label: '浅色', icon: Sun },
  { id: 'dark', label: '深色', icon: Moon }
]

const activeText = computed({
  get: () => (tab.value === 'light' ? lightText.value : darkText.value),
  set: (value: string) => {
    if (tab.value === 'light') lightText.value = value
    else darkText.value = value
  }
})

function openEditor() {
  lightText.value = appearance.customLight
  darkText.value = appearance.customDark
  error.value = ''
  open.value = true
}

function save() {
  const message = appearance.saveCustom(lightText.value, darkText.value)
  if (message) {
    error.value = message
    return
  }
  error.value = ''
  open.value = false
}

function reset() {
  appearance.resetCustom()
  lightText.value = ''
  darkText.value = ''
  error.value = ''
  open.value = false
}
</script>

<template>
  <section class="settings-card appearance-card" aria-label="外观">
    <h2 class="settings-card-title">
      <Palette :size="17" aria-hidden="true" />
      外观
    </h2>

    <div class="settings-card-body">
      <div class="appearance-mode">
        <span class="appearance-mode-label">明暗模式</span>
        <div class="appearance-segmented" role="group" aria-label="明暗模式">
          <button
            v-for="item in modes"
            :key="item.id"
            type="button"
            :class="{ 'is-active': appearance.mode === item.id }"
            :aria-pressed="appearance.mode === item.id"
            @click="appearance.setMode(item.id)"
          >
            <component :is="item.icon" :size="14" :stroke-width="2" aria-hidden="true" />
            {{ item.label }}
          </button>
        </div>
      </div>

      <button class="appearance-entry" type="button" @click="openEditor">
        <span class="appearance-entry-text">
          <span>自定义主题</span>
          <small>用 CSS 变量改颜色、圆角、字号</small>
          <small v-if="appearance.useCustom" class="appearance-entry-state">已启用</small>
        </span>
        <ChevronRight :size="18" aria-hidden="true" />
      </button>
    </div>
  </section>

  <AppDialog :open="open" title="自定义主题" tall @close="open = false">
    <div class="theme-editor">
      <p class="theme-editor-hint">
        只支持 CSS 变量，每行一个。可用变量：<code>--bg</code>、<code>--surface</code>、
        <code>--surface-2</code>、<code>--border</code>、<code>--text</code>、
        <code>--muted</code>、<code>--primary</code>、<code>--primary-soft</code>、
        <code>--on-primary</code>、<code>--success</code>、<code>--danger</code>、
        <code>--radius</code>、<code>--font-size</code>。
      </p>

      <p class="theme-editor-hint">保存后立即启用；恢复默认会清空代码并回到内置配色。</p>

      <div class="theme-tabs" role="tablist" aria-label="自定义主题模式">
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'light'"
          :class="{ 'is-active': tab === 'light' }"
          @click="tab = 'light'"
        >
          浅色
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'dark'"
          :class="{ 'is-active': tab === 'dark' }"
          @click="tab = 'dark'"
        >
          深色
        </button>
      </div>

      <textarea
        v-model="activeText"
        class="theme-textarea"
        spellcheck="false"
        :placeholder="'--bg: #f5f7fa;\n--surface: #ffffff;\n--primary: #2f6bff;\n--on-primary: #ffffff;\n--radius: 12px;'"
      ></textarea>

      <p v-if="error" class="theme-error" role="alert">{{ error }}</p>
    </div>

    <template #footer>
      <button class="btn btn-ghost btn-sm" type="button" @click="reset">
        <RotateCcw :size="14" aria-hidden="true" />
        恢复默认
      </button>
      <button class="btn btn-sm" type="button" @click="open = false">取消</button>
      <button class="btn btn-primary btn-sm" type="button" @click="save">保存主题</button>
    </template>
  </AppDialog>
</template>
