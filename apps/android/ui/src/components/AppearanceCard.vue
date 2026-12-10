<script setup lang="ts">
import { computed, ref, watch, type Component } from 'vue'
import {
  ChevronDown,
  Copy,
  Download,
  Layers,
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
import AppToast from './AppToast.vue'
import { copyText } from '../utils/clipboard'
import { saveBlob } from '../utils/download'
import { useAppearanceStore, type InstallConflict, type ThemeMode } from '../stores/appearance'
import { cssGuideText } from '../themes/css'
import { extractThemeCode, serializeThemeSource } from '../themes/source'
import { currentThemeTokens, themeTemplateText } from '../themes/tokens'
import type { ThemePackEntry } from '../themes/types'

type BuiltinMode = Extract<ThemeMode, 'system' | 'light' | 'dark'>

const appearance = useAppearanceStore()
const open = ref(false)
const editingId = ref<string | null>(null)
const source = ref('')
const error = ref('')
const editorNotice = ref('')
const confirmDelete = ref(false)
const notice = ref('')
const noticeKind = ref<'ok' | 'error'>('ok')
const fileInput = ref<HTMLInputElement | null>(null)
const confirmRemoveId = ref('')
const busy = ref(false)
const pendingFile = ref<File | null>(null)
const conflict = ref<InstallConflict | null>(null)
const conflictOpen = ref(false)

let noticeTimer = 0

const modes: Array<{ id: BuiltinMode; label: string; icon: Component }> = [
  { id: 'system', label: '跟随系统', icon: Monitor },
  { id: 'light', label: '浅色', icon: Sun },
  { id: 'dark', label: '深色', icon: Moon }
]

const dialogTitle = computed(() => (editingId.value ? '编辑自定义主题' : '新建自定义主题'))

const builtinPacks = computed(() =>
  appearance.allEntries.filter((item) => item.source === 'builtin')
)
const editorPacks = computed(() =>
  appearance.installedPacks.filter((item) => item.source === 'editor')
)
const zipPacks = computed(() => appearance.installedPacks.filter((item) => item.source === 'zip'))

const canEdit = computed(
  () => Boolean(appearance.activeEntry) && appearance.activeEntry?.source !== 'builtin'
)
const canDuplicate = computed(() => Boolean(appearance.activeEntry))

const currentSelectValue = computed(() =>
  appearance.mode === 'pack' && appearance.activePackId ? `pack:${appearance.activePackId}` : ''
)

watch(source, (value) => {
  if (open.value) appearance.setPreview(value)
})

function notify(message: string, kind: 'ok' | 'error' = 'ok') {
  notice.value = message
  noticeKind.value = kind
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => {
    notice.value = ''
  }, 2600)
}

function onSelect(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value.startsWith('pack:')) appearance.selectPack(value.slice('pack:'.length))
}

function toggleQuickButton(event: Event) {
  appearance.setQuickButton((event.target as HTMLInputElement).checked)
}

function openCreate() {
  editingId.value = null
  source.value = `/* 主题名称: AI 生成 */\n${currentThemeTokens()}`
  error.value = ''
  editorNotice.value = ''
  confirmDelete.value = false
  open.value = true
  appearance.setPreview(source.value)
}

function openEdit(id: string) {
  const entry = appearance.allEntries.find((item) => item.pack.id === id)
  if (!entry) return
  editingId.value = id
  source.value = serializeThemeSource(entry.pack.name, entry.pack.tokens, entry.pack.css ?? '')
  error.value = ''
  editorNotice.value = ''
  confirmDelete.value = false
  open.value = true
  appearance.setPreview(source.value)
}

async function save() {
  busy.value = true
  try {
    const message = editingId.value
      ? await appearance.updateCustomTheme(editingId.value, source.value)
      : await appearance.createCustomTheme(source.value)
    if (message) {
      error.value = message
      return
    }
    error.value = ''
    appearance.clearPreview()
    open.value = false
    notify(editingId.value ? '主题已更新。' : '主题已保存，可以直接用。')
  } finally {
    busy.value = false
  }
}

function closeEditor() {
  appearance.clearPreview()
  open.value = false
  error.value = ''
  editorNotice.value = ''
}

async function removeEditing() {
  if (!editingId.value) return
  if (!confirmDelete.value) {
    confirmDelete.value = true
    return
  }
  appearance.clearPreview()
  await appearance.deletePack(editingId.value)
  open.value = false
  notify('主题已删除。')
}

function editCurrent() {
  const entry = appearance.activeEntry
  if (entry && entry.source !== 'builtin') openEdit(entry.pack.id)
}

async function duplicateCurrent() {
  if (!appearance.activePackId) return
  busy.value = true
  try {
    const message = await appearance.duplicatePack(appearance.activePackId)
    if (message) {
      notify(message, 'error')
      return
    }
    notify(`已另存为「${appearance.activePack?.name ?? '副本'}」，可以直接编辑。`)
  } finally {
    busy.value = false
  }
}

function pickFile() {
  fileInput.value?.click()
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  busy.value = true
  try {
    const result = await appearance.installFile(file)
    if (result.conflict) {
      pendingFile.value = file
      conflict.value = result.conflict
      conflictOpen.value = true
      return
    }
    if (result.error) {
      notify(result.error, 'error')
      return
    }
    notify(`已安装「${appearance.activePack?.name ?? '主题包'}」。`)
  } finally {
    busy.value = false
  }
}

function cancelReplace() {
  conflictOpen.value = false
  pendingFile.value = null
  conflict.value = null
}

async function confirmReplace() {
  const file = pendingFile.value
  if (!file) return
  busy.value = true
  try {
    const result = await appearance.installFile(file, { replace: true })
    conflictOpen.value = false
    if (result.error) {
      notify(result.error, 'error')
      return
    }
    notify(`已更新「${appearance.activePack?.name ?? '主题包'}」。`)
  } finally {
    busy.value = false
    pendingFile.value = null
    conflict.value = null
  }
}

async function exportActive() {
  if (!appearance.activePackId) return
  busy.value = true
  try {
    const result = await appearance.exportPack(appearance.activePackId)
    if (result.error || !result.blob) {
      notify(result.error || '导出失败', 'error')
      return
    }
    const saved = await saveBlob(result.blob, result.name)
    notify(
      saved
        ? `已导出 ${result.name}（${formatBytes(result.blob.size)}）`
        : '导出失败，请检查本机存储权限',
      saved ? 'ok' : 'error'
    )
  } finally {
    busy.value = false
  }
}

async function removeInstalled(id: string) {
  if (confirmRemoveId.value !== id) {
    confirmRemoveId.value = id
    return
  }
  confirmRemoveId.value = ''
  await appearance.deletePack(id)
  notify('主题包已卸载。')
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function packMeta(entry: ThemePackEntry): string {
  const parts = [`v${entry.pack.version}`, entry.bytes ? formatBytes(entry.bytes) : '纯样式']
  if (entry.pack.author) parts.push(entry.pack.author)
  const fonts = entry.pack.fonts ?? []
  if (fonts.length === 1) parts.push(`字体 ${fonts[0].family}`)
  else if (fonts.length > 1) parts.push(`${fonts.length} 个字体`)
  else if (entry.pack.tokens['--font-family'] && entry.pack.tokens['--font-family'] !== 'sans') {
    parts.push(`字体 ${entry.pack.tokens['--font-family']}`)
  }
  if (entry.pack.css?.trim()) parts.push('含高级样式')
  return parts.join(' · ')
}

function packLicense(entry: ThemePackEntry): string {
  return entry.pack.license ?? ''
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

const AI_EXAMPLE = `/* 主题名称: 夜间橙 */
--bg: #0f1220;
--surface: #161b2c;
--surface-2: #1b2436;
--border: #2a3550;
--text: #eef2ff;
--muted: #93a3c4;
--primary: #f0883e;
--primary-soft: rgba(240, 136, 62, 0.16);
--on-primary: #1a1207;
--success: #3fb950;
--danger: #f85149;
--radius: 8px;
--font-size: 16px;

.btn { border-radius: 0; box-shadow: 3px 3px 0 #000000; }`

/** 先问后答 + 代码块输出，用户整段粘贴回来就能用。 */
function buildAiPrompt(currentSource: string): string {
  const families = appearance.availableFamilies

  return `你是一个给移动端应用设计主题的 AI。当前应用类型：${appTypeLabel()}。
用户会把你说的话整段粘贴回 App，App 会自动取其中的代码块，所以请按下面的流程来。

一、工作方式（先问后答，必须遵守）
1. 先一次性列出下面 6 个问题，每题给 2~4 个建议选项，并标出你推荐的那个（用「推荐」标注）。
2. 必须等我回答完（或者我明确说「你决定」）之后，才输出主题。回答之前不要给任何主题代码。
3. 我没回答的问题，用你推荐的默认值，并在输出后一行说明你替我选了哪些。
4. 收到回答后，只输出一个 \`\`\`css 代码块，里面是完整主题；代码块外最多一行说明。

二、先问这 6 个问题
1. 明暗方向：深色 / 浅色。（决定 --bg、--surface、--text、--on-primary 的极性）
2. 整体气质：极简冷静 / 赛博霓虹 / 复古像素 / 纸质暖调 / 玻璃拟态 / 高对比街头。
3. 主色：按气质给 3 个具体色值让我选，也可以让我自己给。（决定 --primary、--primary-soft、--focus-ring）
4. 形状：圆润（14px）/ 中性（10px）/ 方角（0），以及要不要 2px 粗描边 + 硬边阴影。（决定 --radius-*、--border-width、--shadow）
5. 字体：系统无衬线 / 等宽 / 像素（Fusion Pixel 12px）。（决定 --font-family、--weight-*、--letter-spacing）
6. 精细度：只改配色 / 连按钮和卡片细节一起改（后者会用到高级样式）。

三、输出格式
代码块里第一行是主题名称注释，接着是变量（一行一个，变量在前），最后可以跟可选的高级样式（样式在后，用类名选择器）。完整示例：

\`\`\`css
${AI_EXAMPLE}
\`\`\`

四、全部可自定义变量
以「必填」开头的一个都不能少，以「可选」开头的按需给或删掉：
${themeTemplateText(families)}

五、可选的高级样式（写在变量后面，和变量在同一个代码块里）
${cssGuideText()}

六、可用字体
--font-family 只能写 sans、serif、mono${families.length ? `，或者已安装的字体族名：${families.join(' / ')}` : ''}。

七、硬性规则
1. 只能出现变量行、注释和上面白名单里的 CSS 规则；不要写 @import、url()、var()、!important、position、display、z-index、宽高、内外边距、transform。
2. --primary-soft 用 rgba(主色, 0.12~0.18)。
3. 深色主题要保证 --text 与 --bg、--on-primary 与 --primary 对比足够。
4. --font-size 只能是 14~18px 的固定值；--density 0.95~1.05；--letter-spacing -0.05em~0.1em；opacity 只允许 0.3~1。
5. 代码块里不要写解释文字。

八、当前主题（可在此基础上改）
\`\`\`css
${currentSource}
\`\`\`

现在先问我那 6 个问题。`
}

async function copyAiPrompt() {
  const ok = await copyText(buildAiPrompt(source.value))
  editorNotice.value = ok
    ? '已复制提示词。AI 会先问你 6 个问题，答完它给的整段回复直接粘贴回来即可。'
    : '复制失败，请手动选择文本复制。'
}

async function copyCode() {
  const ok = await copyText(source.value)
  editorNotice.value = ok ? '已复制当前主题文本。' : '复制失败，请手动选择文本复制。'
}

async function pasteCode() {
  try {
    const text = await navigator.clipboard.readText()
    if (!text.trim()) {
      editorNotice.value = '剪贴板是空的。'
      return
    }
    const extracted = extractThemeCode(text)
    source.value = extracted
    editorNotice.value = extracted === text.trim() ? '已从剪贴板粘贴。' : '已从代码块提取主题。'
  } catch {
    editorNotice.value = '无法读取剪贴板，请手动长按输入框粘贴。'
  }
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
            <component :is="item.icon" :size="14" aria-hidden="true" />
            {{ item.label }}
          </button>
        </div>
      </div>

      <div class="appearance-theme-list" aria-label="自定义主题">
        <span class="appearance-mode-label">自定义主题</span>

        <div class="appearance-select-wrap appearance-select-full">
          <select :value="currentSelectValue" aria-label="选择自定义主题" @change="onSelect">
            <option value="" disabled>未启用</option>
            <optgroup label="内置主题">
              <option
                v-for="entry in builtinPacks"
                :key="entry.pack.id"
                :value="`pack:${entry.pack.id}`"
              >
                {{ entry.pack.name }}
              </option>
            </optgroup>
            <optgroup v-if="editorPacks.length" label="我的主题">
              <option
                v-for="entry in editorPacks"
                :key="entry.pack.id"
                :value="`pack:${entry.pack.id}`"
              >
                {{ entry.pack.name }}
              </option>
            </optgroup>
            <optgroup v-if="zipPacks.length" label="已安装">
              <option
                v-for="entry in zipPacks"
                :key="entry.pack.id"
                :value="`pack:${entry.pack.id}`"
              >
                {{ entry.pack.name }}
              </option>
            </optgroup>
          </select>
          <ChevronDown :size="14" aria-hidden="true" />
        </div>

        <div class="appearance-actions">
          <button
            class="appearance-action"
            type="button"
            title="编辑当前主题"
            :disabled="!canEdit"
            @click="editCurrent"
          >
            <Pencil :size="16" aria-hidden="true" />
            <span>编辑</span>
          </button>
          <button
            class="appearance-action"
            type="button"
            title="把当前主题另存为可编辑副本"
            :disabled="!canDuplicate"
            @click="duplicateCurrent"
          >
            <Copy :size="16" aria-hidden="true" />
            <span>另存</span>
          </button>
          <button
            class="appearance-action is-primary"
            type="button"
            title="新建自定义主题"
            @click="openCreate"
          >
            <Plus :size="16" aria-hidden="true" />
            <span>新建</span>
          </button>
          <button
            class="appearance-action"
            type="button"
            title="安装主题包（.tooltheme）"
            :disabled="busy"
            @click="pickFile"
          >
            <Upload :size="16" aria-hidden="true" />
            <span>安装</span>
          </button>
          <button
            class="appearance-action"
            type="button"
            title="把当前主题导出成 .tooltheme"
            :disabled="busy || !appearance.activePack"
            @click="exportActive"
          >
            <Download :size="16" aria-hidden="true" />
            <span>导出</span>
          </button>
        </div>

        <p v-if="!editorPacks.length && !zipPacks.length" class="appearance-empty">
          内置主题可直接选择；新建或安装后会出现在这里。
        </p>

        <p v-if="appearance.activePackMissing" class="appearance-empty">
          当前主题包的文件已不在本机，只能按缓存显示外观；重新安装可以恢复编辑和字体。
        </p>

        <p v-if="appearance.storageKind === 'local'" class="appearance-empty">
          当前环境不能存本地数据库，只能安装纯颜色主题包，字体需要数据库支持。
        </p>

        <ul v-if="zipPacks.length" class="appearance-pack-list" aria-label="已安装主题包">
          <li v-for="entry in zipPacks" :key="entry.pack.id" class="appearance-pack-item">
            <Layers :size="15" aria-hidden="true" class="appearance-pack-icon" />
            <div class="appearance-pack-info">
              <span class="appearance-pack-name">{{ entry.pack.name }}</span>
              <span class="appearance-pack-meta">{{ packMeta(entry) }}</span>
              <span v-if="packLicense(entry)" class="appearance-pack-meta">
                {{ packLicense(entry) }}
              </span>
            </div>
            <button
              class="appearance-link"
              :class="{ 'is-danger': confirmRemoveId === entry.pack.id }"
              type="button"
              @click="removeInstalled(entry.pack.id)"
            >
              {{ confirmRemoveId === entry.pack.id ? '确认卸载' : '卸载' }}
            </button>
          </li>
        </ul>

        <p v-if="zipPacks.length || appearance.fontRecords.length" class="appearance-empty">
          已安装 {{ zipPacks.length }} 个主题包<template v-if="appearance.fontRecords.length"
            >、{{ appearance.fontRecords.length }} 个字体</template
          >，共占 {{ formatBytes(appearance.installedBytes) }}
        </p>
      </div>

      <label class="appearance-quick-toggle">
        <input type="checkbox" :checked="appearance.quickButton" @change="toggleQuickButton" />
        <span>显示全局快捷主题按钮</span>
      </label>

      <input
        ref="fileInput"
        class="appearance-file-input"
        type="file"
        accept=".tooltheme,application/zip,application/x-zip-compressed"
        aria-label="选择主题包文件"
        @change="onFileChange"
      />
    </div>
  </section>

  <AppToast :text="notice" :kind="noticeKind" />

  <AppDialog :open="open" :title="dialogTitle" tall @close="closeEditor">
    <div class="theme-editor">
      <p class="theme-editor-hint">
        一段文本搞定：第一行注释写主题名称，接着是变量（一行一个），最后可以跟高级样式。
      </p>

      <textarea
        v-model="source"
        class="theme-textarea"
        spellcheck="false"
        aria-label="主题文本"
        placeholder="/* 主题名称: 我的主题 */&#10;--bg: #0f1220;&#10;--text: #eef2ff;&#10;&#10;.btn { border-radius: 0; }"
      ></textarea>

      <div class="theme-ai-row">
        <button class="theme-ai-btn" type="button" @click="copyAiPrompt">
          <Sparkles :size="15" aria-hidden="true" />
          问 AI
        </button>
        <button class="btn btn-sm" type="button" @click="copyCode">复制代码</button>
        <button class="btn btn-sm" type="button" @click="pasteCode">粘贴代码</button>
      </div>
      <p class="theme-editor-hint">
        点「问 AI」会复制一段完整提示词（含全部变量、可选样式和限制），把 AI
        的整段输出粘贴回来即可。
      </p>

      <p v-if="editorNotice" class="theme-ai-notice" role="status">{{ editorNotice }}</p>
      <p v-if="error" class="theme-error" role="alert">{{ error }}</p>
    </div>

    <template #footer>
      <button v-if="editingId" class="btn btn-danger btn-sm" type="button" @click="removeEditing">
        <Trash2 :size="14" aria-hidden="true" />
        {{ confirmDelete ? '确认删除' : '删除主题' }}
      </button>
      <button class="btn btn-sm" type="button" @click="closeEditor">取消</button>
      <button class="btn btn-primary btn-sm" type="button" :disabled="busy" @click="save">
        保存主题
      </button>
    </template>
  </AppDialog>

  <AppDialog :open="conflictOpen" title="更新主题包" @close="cancelReplace">
    <p class="theme-editor-hint">
      已经装过同 ID 的主题包「{{ conflict?.name }}」v{{ conflict?.version }}， 要用新文件里的 v{{
        conflict?.incoming
      }}
      覆盖吗？
    </p>
    <template #footer>
      <button class="btn btn-sm" type="button" @click="cancelReplace">取消</button>
      <button class="btn btn-primary btn-sm" type="button" :disabled="busy" @click="confirmReplace">
        覆盖更新
      </button>
    </template>
  </AppDialog>
</template>
