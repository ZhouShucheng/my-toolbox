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
import { copyText } from '../utils/clipboard'
import { saveBlob } from '../utils/download'
import { useAppearanceStore, type InstallConflict, type ThemeMode } from '../stores/appearance'
import { cssGuideText } from '../themes/css'
import { currentThemeTokens, themeTemplateText, tokensToCss } from '../themes/tokens'
import type { ThemePackEntry } from '../themes/types'

type BuiltinMode = Extract<ThemeMode, 'system' | 'light' | 'dark'>

const appearance = useAppearanceStore()
const open = ref(false)
const editingId = ref<string | null>(null)
const tokens = ref('')
const extraCss = ref('')
const cssOpen = ref(false)
const error = ref('')
const editorNotice = ref('')
const confirmDelete = ref(false)
const appearanceNotice = ref('')
const appearanceNoticeKind = ref<'ok' | 'error'>('ok')
const transferOpen = ref(false)
const transferMode = ref<'import' | 'export'>('import')
const transferText = ref('')
const transferError = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const confirmRemoveId = ref('')
const busy = ref(false)
const pendingFile = ref<File | null>(null)
const conflict = ref<InstallConflict | null>(null)
const conflictOpen = ref(false)

const modes: Array<{ id: BuiltinMode; label: string; icon: Component }> = [
  { id: 'system', label: '跟随系统', icon: Monitor },
  { id: 'light', label: '浅色', icon: Sun },
  { id: 'dark', label: '深色', icon: Moon }
]

const dialogTitle = computed(() => (editingId.value ? '编辑自定义主题' : '新建自定义主题'))
const transferTitle = computed(() => (transferMode.value === 'export' ? '导出主题' : '导入主题'))

const builtinPacks = computed(() =>
  appearance.allEntries.filter((item) => item.source === 'builtin')
)
const userPacks = computed(() =>
  appearance.installedPacks.filter((item) => item.source === 'editor')
)
const installedPacks = computed(() =>
  appearance.installedPacks.filter((item) => item.source === 'zip')
)

const canEdit = computed(
  () => Boolean(appearance.activeEntry) && appearance.activeEntry?.source !== 'builtin'
)
const canDuplicate = computed(
  () => Boolean(appearance.activeEntry) && appearance.activeEntry?.source !== 'editor'
)

const currentSelectValue = computed(() =>
  appearance.mode === 'pack' && appearance.activePackId ? `pack:${appearance.activePackId}` : ''
)

function pushPreview() {
  appearance.setPreview(tokens.value, extraCss.value)
}

watch([tokens, extraCss], () => {
  if (open.value) pushPreview()
})

function notify(message: string, kind: 'ok' | 'error' = 'ok') {
  appearanceNotice.value = message
  appearanceNoticeKind.value = kind
}

function onSelect(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value.startsWith('pack:')) appearance.selectPack(value.slice('pack:'.length))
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

function toggleQuickButton(event: Event) {
  appearance.setQuickButton((event.target as HTMLInputElement).checked)
}

function openCreate() {
  editingId.value = null
  // 字体是全局资源，新建主题可以继续引用当前字体
  tokens.value = `/* 主题名称: AI 生成 */\n${currentThemeTokens()}`
  extraCss.value = ''
  cssOpen.value = false
  error.value = ''
  editorNotice.value = ''
  confirmDelete.value = false
  open.value = true
  pushPreview()
}

function openEdit(id: string) {
  const entry = appearance.allEntries.find((item) => item.pack.id === id)
  if (!entry) return
  editingId.value = id
  tokens.value = `/* 主题名称: ${entry.pack.name} */\n${tokensToCss(entry.pack.tokens)}`
  extraCss.value = entry.pack.css ?? ''
  cssOpen.value = Boolean(entry.pack.css)
  error.value = ''
  editorNotice.value = ''
  confirmDelete.value = false
  open.value = true
  pushPreview()
}

async function save() {
  busy.value = true
  try {
    const message = editingId.value
      ? await appearance.updateCustomTheme(editingId.value, tokens.value, extraCss.value)
      : await appearance.createCustomTheme(tokens.value, extraCss.value)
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

function openExport() {
  transferMode.value = 'export'
  transferText.value = appearance.exportThemes()
  transferError.value = ''
  notify('')
  transferOpen.value = true
}

function openImport() {
  transferMode.value = 'import'
  transferText.value = ''
  transferError.value = ''
  notify('')
  transferOpen.value = true
}

async function copyTransfer() {
  const ok = await copyText(transferText.value)
  notify(ok ? '已复制主题 JSON。' : '复制失败，请手动选择文本。', ok ? 'ok' : 'error')
}

async function importTransfer() {
  const result = await appearance.importThemes(transferText.value)
  if (result.error) {
    transferError.value = result.error
    return
  }
  transferError.value = ''
  transferOpen.value = false
  notify(`已导入 ${result.added} 套主题。`)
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

function pickFile() {
  notify('')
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
    notify(saved ? `已导出 ${result.name}` : '导出失败，请检查本机存储权限', saved ? 'ok' : 'error')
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

function buildAiPrompt(currentTokens: string): string {
  const families = appearance.availableFamilies
  return `你是一个设计移动端 App 主题的 AI。当前应用类型：${appTypeLabel()}。

这个 App 的主题不是 CSS 文件，而是一段「只包含 CSS 变量声明」的文本：一行一个 --变量: 值;，应用会把它挂到页面根节点上，全站的颜色、圆角、字号、间距都从这里取。所以你不能写选择器、@media、@import、url()、var() 或任何 JavaScript，写了整段会被拒绝。注释只能写在这一行的分号后面。

一、主题模板
下面是完整的可自定义字段，每个变量后面的注释是它的用途，以「必填」开头的必须给出，以「可选」开头的按需保留或删除：

/* 主题名称: 夜间橙 */
${themeTemplateText(families)}

二、硬性要求
1. 只能使用上面列出的变量名，不要自造变量，也不要输出选择器、@import、url()、var() 或 JavaScript。
2. --primary-soft 用 rgba(主色, 0.12~0.18) 写，不要写成不透明色。
3. 深色主题要保证 --text 与 --bg、--on-primary 与 --primary 都有足够对比度。
4. --font-size 只能是固定 px（14~18px）；--density 只能在 0.95~1.05；--letter-spacing 只能是 -0.05em 到 0.1em；--font-family 只能是 ${['sans', 'serif', 'mono', ...families].join(' / ')}。
5. 输出时不要带注释，只保留 --变量: 值; 这样的行和第一行的主题名称注释。

三、工作方式
1. 先根据我的需求给 4 个方向，每个方向写：主题名称、背景色、主色、文字色、整体气质。
2. 等我选定一个方向后，再输出完整主题代码。

当前主题代码（当前正在使用的主题，可在此基础上改）：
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

async function copyCssAiPrompt() {
  const ok = await copyText(buildCssAiPrompt(tokens.value))
  editorNotice.value = ok
    ? '已复制高级样式提示词，生成后粘贴到下面的样式框。'
    : '复制失败，请手动选择文本复制。'
}

/** 高级样式是单独一段，避免和变量混在同一个输入框里。 */
function buildCssAiPrompt(currentTokens: string): string {
  return `你是一个给移动端 App 写主题样式的 AI。当前应用类型：${appTypeLabel()}。

这个 App 允许主题自带一小段 CSS，但有严格沙箱：只能写下面列出的类名和属性，写了别的一律会被拒绝。不能改位置、显隐、层级、尺寸，也不能引用图片或外部资源。

${cssGuideText()}

写法要求：
1. 只能写普通规则：选择器 { 属性: 值; }，不支持嵌套、@规则、> + ~ 组合器，也不要用 !important。
2. 只能用上面列出的类名和属性；背景图只允许 linear-gradient / radial-gradient。
3. opacity 只能写 0.3 到 1。
4. 只输出 CSS，不要解释文字，不要写注释。

当前主题变量（配色参考）：
\`\`\`css
${currentTokens}
\`\`\`

我的想法：请先问我想要什么观感，再输出样式。`
}

async function copyCss() {
  const ok = await copyText(extraCss.value)
  editorNotice.value = ok ? '已复制高级样式。' : '复制失败，请手动选择文本复制。'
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
        <div class="appearance-current-row">
          <div class="appearance-current-info">
            <span class="appearance-mode-label">自定义主题</span>
            <div class="appearance-select-wrap">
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
                <optgroup v-if="userPacks.length" label="我的主题">
                  <option
                    v-for="entry in userPacks"
                    :key="entry.pack.id"
                    :value="`pack:${entry.pack.id}`"
                  >
                    {{ entry.pack.name }}
                  </option>
                </optgroup>
                <optgroup v-if="installedPacks.length" label="已安装">
                  <option
                    v-for="entry in installedPacks"
                    :key="entry.pack.id"
                    :value="`pack:${entry.pack.id}`"
                  >
                    {{ entry.pack.name }}
                  </option>
                </optgroup>
              </select>
              <ChevronDown :size="14" aria-hidden="true" />
            </div>
          </div>

          <div class="appearance-current-actions">
            <button
              v-if="canEdit"
              class="appearance-icon-btn"
              type="button"
              aria-label="编辑当前主题"
              @click="editCurrent"
            >
              <Pencil :size="14" aria-hidden="true" />
            </button>
            <button
              v-if="canDuplicate"
              class="appearance-icon-btn"
              type="button"
              aria-label="另存为我的主题"
              @click="duplicateCurrent"
            >
              <Copy :size="14" aria-hidden="true" />
            </button>
            <button class="appearance-add" type="button" @click="openCreate">
              <Plus :size="14" aria-hidden="true" />
              新建
            </button>
          </div>
        </div>

        <p v-if="!userPacks.length && !installedPacks.length" class="appearance-empty">
          内置主题可直接选择；新建或安装后会出现在这里。
        </p>

        <p v-if="appearance.activePackMissing" class="appearance-empty">
          当前主题包的文件已不在本机，只能按缓存显示外观；重新安装可以恢复编辑和字体。
        </p>

        <div class="appearance-transfer-row">
          <button class="appearance-link" type="button" :disabled="busy" @click="pickFile">
            <Upload :size="13" aria-hidden="true" />
            安装主题包
          </button>
          <button
            class="appearance-link"
            type="button"
            :disabled="busy || !appearance.activePack"
            @click="exportActive"
          >
            <Download :size="13" aria-hidden="true" />
            导出主题包
          </button>
        </div>

        <div class="appearance-transfer-row">
          <button class="appearance-link" type="button" @click="openImport">
            <Upload :size="13" aria-hidden="true" />
            导入 JSON
          </button>
          <button
            class="appearance-link"
            type="button"
            :disabled="!userPacks.length"
            @click="openExport"
          >
            <Download :size="13" aria-hidden="true" />
            导出 JSON
          </button>
        </div>

        <p
          v-if="appearanceNotice"
          class="appearance-transfer-notice"
          :class="{ 'is-error': appearanceNoticeKind === 'error' }"
          role="status"
        >
          {{ appearanceNotice }}
        </p>

        <p v-if="appearance.storageKind === 'local'" class="appearance-empty">
          当前环境不能存本地数据库，只能安装纯颜色主题包，字体需要数据库支持。
        </p>

        <ul v-if="installedPacks.length" class="appearance-pack-list" aria-label="已安装主题包">
          <li v-for="entry in installedPacks" :key="entry.pack.id" class="appearance-pack-item">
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

        <p v-if="installedPacks.length || appearance.fontRecords.length" class="appearance-empty">
          已安装 {{ installedPacks.length }} 个主题包<template v-if="appearance.fontRecords.length">
            、{{ appearance.fontRecords.length }} 个字体</template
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

  <AppDialog :open="open" :title="dialogTitle" tall @close="closeEditor">
    <div class="theme-editor">
      <p class="theme-editor-hint">
        只支持 CSS 变量，每行一个；第一行用注释写主题名称，基础 13 个变量必填，其余可选。
      </p>

      <textarea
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

      <p v-if="editorNotice" class="theme-ai-notice" role="status">{{ editorNotice }}</p>

      <div class="theme-css-head">
        <span class="appearance-mode-label">高级样式（可选）</span>
        <button class="appearance-link" type="button" @click="cssOpen = !cssOpen">
          {{ cssOpen ? '收起' : '展开' }}
        </button>
      </div>

      <template v-if="cssOpen">
        <textarea
          v-model="extraCss"
          class="theme-textarea theme-css-textarea"
          spellcheck="false"
          aria-label="主题高级样式"
          placeholder=".btn { border-radius: 0; box-shadow: 3px 3px 0 #000; }"
        ></textarea>
        <div class="theme-ai-row">
          <button class="theme-ai-btn" type="button" @click="copyCssAiPrompt">
            <Sparkles :size="15" aria-hidden="true" />
            问 AI 要样式
          </button>
          <button class="btn btn-sm" type="button" @click="copyCss">复制样式</button>
        </div>
        <p class="theme-editor-hint">
          只允许白名单里的类名和外观属性：改得到描边、阴影、字体、渐变，改不了位置、显隐和层级。
        </p>
      </template>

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
