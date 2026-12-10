<script setup lang="ts">
import { computed, nextTick, ref, watch, type Component } from 'vue'
import {
  ChevronDown,
  Download,
  Monitor,
  Moon,
  Palette,
  Pencil,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  Upload
} from 'lucide-vue-next'
import AppDialog from './AppDialog.vue'
import { copyText } from '../utils/clipboard'
import {
  themeNameFromTokens,
  TOKEN_DOCS,
  useAppearanceStore,
  type ThemeMode,
  type TokenDoc
} from '../stores/appearance'

type BuiltinMode = Extract<ThemeMode, 'system' | 'light' | 'dark'>

const appearance = useAppearanceStore()
const open = ref(false)
const editingId = ref<string | null>(null)
const tokens = ref('')
const error = ref('')
const editorNotice = ref('')
const confirmDelete = ref(false)
const appearanceNotice = ref('')
const transferOpen = ref(false)
const transferMode = ref<'import' | 'export'>('import')
const transferText = ref('')
const transferError = ref('')
const tokenArea = ref<HTMLTextAreaElement | null>(null)

const modes: Array<{ id: BuiltinMode; label: string; icon: Component }> = [
  { id: 'system', label: '跟随系统', icon: Monitor },
  { id: 'light', label: '浅色', icon: Sun },
  { id: 'dark', label: '深色', icon: Moon }
]

const DEFAULT_CUSTOM_TOKENS = `/* 主题名称: AI 生成 */
--bg: #f5f7fa;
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
const transferTitle = computed(() => (transferMode.value === 'export' ? '导出主题' : '导入主题'))

const currentTheme = computed(() =>
  appearance.mode === 'custom' ? appearance.activeCustomTheme : null
)

const currentSelectValue = computed(() => {
  if (appearance.mode === 'preset') return `preset:${appearance.presetId}`
  if (appearance.mode === 'custom' && appearance.activeCustomId) {
    return `custom:${appearance.activeCustomId}`
  }
  return ''
})

watch(tokens, (value) => {
  if (open.value) appearance.setPreview(value)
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

function editCurrent() {
  if (currentTheme.value) openEdit(currentTheme.value.id)
}

function toggleQuickButton(event: Event) {
  appearance.setQuickButton((event.target as HTMLInputElement).checked)
}

function openCreate() {
  editingId.value = null
  tokens.value = DEFAULT_CUSTOM_TOKENS
  error.value = ''
  editorNotice.value = ''
  confirmDelete.value = false
  open.value = true
  appearance.setPreview(tokens.value)
}

function openEdit(id: string) {
  const theme = appearance.customThemes.find((item) => item.id === id)
  if (!theme) return
  editingId.value = theme.id
  tokens.value = themeNameFromTokens(theme.tokens)
    ? theme.tokens
    : `/* 主题名称: ${theme.name} */\n${theme.tokens}`
  error.value = ''
  editorNotice.value = ''
  confirmDelete.value = false
  open.value = true
  appearance.setPreview(tokens.value)
}

function save() {
  const message = editingId.value
    ? appearance.updateCustomTheme(editingId.value, tokens.value)
    : appearance.createCustomTheme(tokens.value)
  if (message) {
    error.value = message
    return
  }
  error.value = ''
  appearance.clearPreview()
  open.value = false
}

function closeEditor() {
  appearance.clearPreview()
  open.value = false
  error.value = ''
  editorNotice.value = ''
}

function openExport() {
  transferMode.value = 'export'
  transferText.value = appearance.exportThemes()
  transferError.value = ''
  appearanceNotice.value = ''
  transferOpen.value = true
}

function openImport() {
  transferMode.value = 'import'
  transferText.value = ''
  transferError.value = ''
  appearanceNotice.value = ''
  transferOpen.value = true
}

async function copyTransfer() {
  const ok = await copyText(transferText.value)
  appearanceNotice.value = ok ? '已复制主题 JSON。' : '复制失败，请手动选择文本。'
}

function importTransfer() {
  const result = appearance.importThemes(transferText.value)
  if (result.error) {
    transferError.value = result.error
    return
  }
  transferError.value = ''
  transferOpen.value = false
  appearanceNotice.value = `已导入 ${result.added} 套主题。`
}

function removeEditing() {
  if (!editingId.value) return
  if (!confirmDelete.value) {
    confirmDelete.value = true
    return
  }
  appearance.clearPreview()
  appearance.deleteCustomTheme(editingId.value)
  open.value = false
}

function appTypeLabel(): string {
  if (typeof window !== 'undefined' && window.ToolboxNative) {
    return 'Android App（WebView 内的移动端界面）'
  }
  const agent = navigator.userAgent
  if (/Electron/i.test(agent)) return '桌面端'
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(agent)) return '手机网页'
  return '电脑网页'
}

function buildAiPrompt(currentTokens: string): string {
  return `你是一个设计主题的 AI。当前应用类型：${appTypeLabel()}。

请先不要直接给最终主题代码。先根据我的需求生成 4 个主题方向选项，或者先复述并确认我的想法，等我选定后再创作。

要求：
1. 主题名称写在代码第一行注释里，格式为 /* 主题名称: AI 生成 */，请把“AI 生成”替换成贴合主题的中文名。
2. 只输出 CSS 变量声明，不要写选择器、@import、url() 或任何 JavaScript。
3. 基础变量必须全部给出：--bg、--surface、--surface-2、--border、--text、--muted、--primary、--primary-soft、--on-primary、--success、--danger、--radius、--font-size。
4. 可选变量按需补充，不写就用默认值：
   - 圆角：--radius-sm（按钮、输入框，默认 10px）、--radius-lg（弹窗，默认 16px）、--radius-pill（胶囊，默认 999px）
   - 立体感：--shadow（卡片阴影）、--shadow-lg（弹窗阴影）
   - 文字层级：--label（第三级文字色）
   - 状态提示：--success-soft / --success-border（成功提示底色与描边）、--danger-soft / --danger-border（错误提示底色与描边）
   - 交互：--focus-ring（键盘焦点圈）、--overlay（弹层遮罩，rgba 值）
   - 排版：--font-family 只能是 sans、serif、mono 之一；--letter-spacing 只能写 -0.05em 到 0.1em；--density 只能写 0.95 到 1.05
5. 颜色要考虑文字对比度、移动端可读性和深色/浅色场景。
6. 先生成 4 个方向，每个方向写：主题名称、背景色、主色、文字色、整体气质。
7. 我选定一个方向后，你再输出完整主题代码，格式如下：

/* 主题名称: 夜间橙 */
--bg: #0f1115;
--surface: #171a21;
--text: #f2f5f9;
--primary: #ff8a3d;
--radius: 16px;
--radius-sm: 10px;
--shadow: 0 1px 2px rgba(0, 0, 0, 0.4);

当前主题代码（可在此基础上改）：
\`\`\`css
${currentTokens}
\`\`\`

我的想法：请先问我想要什么风格、明暗倾向。`
}

async function copyAiPrompt() {
  const ok = await copyText(buildAiPrompt(tokens.value))
  editorNotice.value = ok
    ? '已复制提示词，去问 AI 生成主题吧。生成后把整段代码粘贴回来。'
    : '复制失败，请手动选择文本复制。'
}

async function copyCode() {
  const ok = await copyText(tokens.value)
  editorNotice.value = ok ? '已复制当前主题代码。' : '复制失败，请手动选择文本复制。'
}

async function pasteCode() {
  try {
    const text = await navigator.clipboard.readText()
    if (!text.trim()) {
      editorNotice.value = '剪贴板是空的。'
      return
    }
    tokens.value = text
    editorNotice.value = '已从剪贴板粘贴主题代码。'
  } catch {
    editorNotice.value = '无法读取剪贴板，请手动长按输入框粘贴。'
  }
}

const requiredDocs = computed(() => TOKEN_DOCS.filter((doc) => !doc.optional))
const optionalDocs = computed(() => TOKEN_DOCS.filter((doc) => doc.optional))

function insertToken(doc: TokenDoc) {
  const declaration = `${doc.name}: ${doc.hint};`
  const area = tokenArea.value
  if (!area) {
    tokens.value = `${tokens.value.trimEnd()}\n${declaration}`
    return
  }
  const start = area.selectionStart ?? tokens.value.length
  const end = area.selectionEnd ?? start
  const before = tokens.value.slice(0, start)
  const snippet = `${before && !before.endsWith('\n') ? '\n' : ''}${declaration}\n`
  tokens.value = `${before}${snippet}${tokens.value.slice(end)}`
  editorNotice.value = `已插入 ${doc.name}，把值改成你要的即可。`
  void nextTick(() => {
    area.focus()
    const caret = start + snippet.length
    area.setSelectionRange(caret, caret)
  })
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
            <component :is="item.icon" :size="14" :stroke-width="2" aria-hidden="true" />
            {{ item.label }}
          </button>
        </div>
      </div>

      <div class="appearance-theme-list" aria-label="自定义主题">
        <div class="appearance-current-row">
          <div class="appearance-current-info">
            <span class="appearance-mode-label">自定义主题</span>
            <div class="appearance-select-wrap">
              <select :value="currentSelectValue" aria-label="选择自定义主题" @change="onSelect">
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

          <div class="appearance-current-actions">
            <button
              v-if="currentTheme"
              class="appearance-icon-btn"
              type="button"
              aria-label="编辑当前主题"
              @click="editCurrent"
            >
              <Pencil :size="14" aria-hidden="true" />
            </button>
            <button class="appearance-add" type="button" @click="openCreate">
              <Plus :size="14" aria-hidden="true" />
              新建
            </button>
          </div>
        </div>

        <p v-if="appearance.customThemes.length === 0" class="appearance-empty">
          内置主题可直接选择；新建后会出现在「我的主题」里。
        </p>

        <div class="appearance-transfer-row">
          <button class="appearance-link" type="button" @click="openImport">
            <Upload :size="13" aria-hidden="true" />
            导入
          </button>
          <button
            class="appearance-link"
            type="button"
            :disabled="appearance.customThemes.length === 0"
            @click="openExport"
          >
            <Download :size="13" aria-hidden="true" />
            导出
          </button>
          <span v-if="appearanceNotice" class="appearance-transfer-notice" role="status">
            {{ appearanceNotice }}
          </span>
        </div>
      </div>

      <label class="appearance-quick-toggle">
        <input type="checkbox" :checked="appearance.quickButton" @change="toggleQuickButton" />
        <span>显示全局快捷主题按钮</span>
      </label>
    </div>
  </section>

  <AppDialog :open="open" :title="dialogTitle" tall @close="closeEditor">
    <div class="theme-editor">
      <p class="theme-editor-hint">
        只支持 CSS 变量，每行一个。第一行用 <code>/* 主题名称: ... */</code> 写名字； 基础 13
        个变量必填，其余可选，没写的用默认值。
      </p>

      <textarea
        ref="tokenArea"
        v-model="tokens"
        class="theme-textarea"
        spellcheck="false"
        aria-label="主题 CSS 变量"
        placeholder="/* 主题名称: AI 生成 */&#10;--bg: #f5f7fa;"
      ></textarea>

      <div class="theme-ai-row">
        <button class="theme-ai-btn" type="button" @click="copyAiPrompt">
          <Sparkles :size="15" aria-hidden="true" />
          问 AI
        </button>
        <button class="btn btn-sm" type="button" @click="copyCode">复制代码</button>
        <button class="btn btn-sm" type="button" @click="pasteCode">粘贴代码</button>
      </div>
      <p class="theme-editor-hint">点“问 AI”会复制提示词，去问任意 AI 生成主题代码。</p>

      <details class="theme-token-docs">
        <summary>全部变量说明（{{ TOKEN_DOCS.length }} 个，点一项插入）</summary>
        <div class="theme-token-group">
          <p class="theme-token-group-title">基础</p>
          <button
            v-for="doc in requiredDocs"
            :key="doc.name"
            class="theme-token-row"
            type="button"
            @click="insertToken(doc)"
          >
            <code>{{ doc.name }}</code>
            <span>{{ doc.label }}</span>
            <em>{{ doc.hint }}</em>
          </button>
        </div>
        <div class="theme-token-group">
          <p class="theme-token-group-title">可选</p>
          <button
            v-for="doc in optionalDocs"
            :key="doc.name"
            class="theme-token-row"
            type="button"
            @click="insertToken(doc)"
          >
            <code>{{ doc.name }}</code>
            <span>{{ doc.label }}</span>
            <em>{{ doc.hint }}</em>
          </button>
        </div>
      </details>

      <p v-if="editorNotice" class="theme-ai-notice" role="status">{{ editorNotice }}</p>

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
      <button class="btn btn-sm" type="button" @click="closeEditor">取消</button>
      <button class="btn btn-primary btn-sm" type="button" @click="save">保存主题</button>
    </template>
  </AppDialog>

  <AppDialog :open="transferOpen" :title="transferTitle" tall @close="transferOpen = false">
    <div class="theme-editor">
      <p class="theme-editor-hint">
        {{
          transferMode === 'export'
            ? '复制下面的 JSON，保存为 .json 文件即可备份。'
            : '粘贴之前导出的主题 JSON，导入后会加入「我的主题」。'
        }}
      </p>
      <textarea
        v-model="transferText"
        class="theme-textarea"
        :readonly="transferMode === 'export'"
        spellcheck="false"
        aria-label="主题 JSON"
        placeholder='{"version":1,"type":"toolbox-theme","themes":[]}'
      ></textarea>
      <p v-if="transferError" class="theme-error" role="alert">{{ transferError }}</p>
      <p v-if="appearanceNotice" class="theme-ai-notice" role="status">{{ appearanceNotice }}</p>
    </div>

    <template #footer>
      <button class="btn btn-sm" type="button" @click="transferOpen = false">取消</button>
      <button
        v-if="transferMode === 'export'"
        class="btn btn-primary btn-sm"
        type="button"
        @click="copyTransfer"
      >
        复制 JSON
      </button>
      <button v-else class="btn btn-primary btn-sm" type="button" @click="importTransfer">
        导入主题
      </button>
    </template>
  </AppDialog>
</template>
