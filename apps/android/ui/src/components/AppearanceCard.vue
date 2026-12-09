<script setup lang="ts">
import { computed, ref, type Component } from 'vue'
import { Check, Monitor, Moon, Palette, Pencil, Plus, Sun, Trash2 } from 'lucide-vue-next'
import AppDialog from './AppDialog.vue'
import { useAppearanceStore, type ThemeMode } from '../stores/appearance'

type BuiltinMode = Extract<ThemeMode, 'system' | 'light' | 'dark'>

const appearance = useAppearanceStore()
const open = ref(false)
const editingId = ref<string | null>(null)
const themeName = ref('')
const tokens = ref('')
const error = ref('')
const confirmDelete = ref(false)

const modes: Array<{ id: BuiltinMode; label: string; icon: Component }> = [
  { id: 'system', label: '跟随系统', icon: Monitor },
  { id: 'light', label: '浅色', icon: Sun },
  { id: 'dark', label: '深色', icon: Moon }
]

const DEFAULT_CUSTOM_TOKENS = `--bg: #f5f7fa;
--surface: #ffffff;
--surface-2: #eef2f7;
--border: #dfe5ee;
--text: #0e1726;
--muted: #64748b;
--primary: #2f6bff;
--primary-soft: rgba(47, 107, 255, 0.12);
--on-primary: #ffffff;
--success: #0f9f6e;
--danger: #e5484d;
--radius: 12px;
--font-size: 16px;`

const dialogTitle = computed(() => (editingId.value ? '编辑自定义主题' : '新建自定义主题'))

function isActive(id: string) {
  return appearance.mode === 'custom' && appearance.activeCustomId === id
}

function selectTheme(id: string) {
  appearance.selectCustomTheme(id)
}

function openCreate() {
  editingId.value = null
  themeName.value = '我的主题'
  tokens.value = DEFAULT_CUSTOM_TOKENS
  error.value = ''
  confirmDelete.value = false
  open.value = true
}

function openEdit(id: string) {
  const theme = appearance.customThemes.find((item) => item.id === id)
  if (!theme) return
  editingId.value = theme.id
  themeName.value = theme.name
  tokens.value = theme.tokens
  error.value = ''
  confirmDelete.value = false
  open.value = true
}

function save() {
  const message = editingId.value
    ? appearance.updateCustomTheme(editingId.value, themeName.value, tokens.value)
    : appearance.createCustomTheme(themeName.value, tokens.value)
  if (message) {
    error.value = message
    return
  }
  error.value = ''
  open.value = false
}

function removeEditing() {
  if (!editingId.value) return
  if (!confirmDelete.value) {
    confirmDelete.value = true
    return
  }
  appearance.deleteCustomTheme(editingId.value)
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
        <span class="appearance-mode-label">内置主题</span>
        <div class="appearance-segmented" role="group" aria-label="内置主题">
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

      <div class="appearance-theme-list" aria-label="自定义主题">
        <div class="appearance-theme-head">
          <span class="appearance-mode-label">自定义主题</span>
          <button class="appearance-add" type="button" @click="openCreate">
            <Plus :size="14" aria-hidden="true" />
            新建
          </button>
        </div>

        <p v-if="appearance.customThemes.length === 0" class="appearance-empty">
          还没有自定义主题。新建一套后，它会作为额外主题出现，不影响内置浅色和深色。
        </p>

        <div
          v-for="theme in appearance.customThemes"
          :key="theme.id"
          class="appearance-theme-row"
          :class="{ 'is-active': isActive(theme.id) }"
        >
          <button class="appearance-theme-select" type="button" @click="selectTheme(theme.id)">
            <Check v-if="isActive(theme.id)" :size="15" aria-hidden="true" />
            <span>{{ theme.name }}</span>
          </button>
          <button
            class="appearance-theme-edit"
            type="button"
            :aria-label="`编辑主题 ${theme.name}`"
            @click="openEdit(theme.id)"
          >
            <Pencil :size="14" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  </section>

  <AppDialog :open="open" :title="dialogTitle" tall @close="open = false">
    <div class="theme-editor">
      <label class="theme-name-field">
        <span>主题名称</span>
        <input v-model="themeName" type="text" maxlength="40" placeholder="例如：暖色夜间" />
      </label>

      <p class="theme-editor-hint">
        只支持 CSS 变量，每行一个。可用变量：<code>--bg</code>、<code>--surface</code>、
        <code>--surface-2</code>、<code>--border</code>、<code>--text</code>、
        <code>--muted</code>、<code>--primary</code>、<code>--primary-soft</code>、
        <code>--on-primary</code>、<code>--success</code>、<code>--danger</code>、
        <code>--radius</code>、<code>--font-size</code>。
      </p>

      <textarea
        v-model="tokens"
        class="theme-textarea"
        spellcheck="false"
        aria-label="主题 CSS 变量"
        placeholder="--bg: #f5f7fa;"
      ></textarea>

      <p class="theme-editor-hint">
        保存后作为一套独立主题加入列表；切换回内置浅色或深色不会保留这里的改动。
      </p>

      <p v-if="error" class="theme-error" role="alert">{{ error }}</p>
    </div>

    <template #footer>
      <button v-if="editingId" class="btn btn-danger btn-sm" type="button" @click="removeEditing">
        <Trash2 :size="14" aria-hidden="true" />
        {{ confirmDelete ? '确认删除' : '删除主题' }}
      </button>
      <button class="btn btn-sm" type="button" @click="open = false">取消</button>
      <button class="btn btn-primary btn-sm" type="button" @click="save">保存主题</button>
    </template>
  </AppDialog>
</template>
