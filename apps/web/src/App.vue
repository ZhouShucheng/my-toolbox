<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import {
  Braces,
  Cloud,
  LogOut,
  Monitor,
  Moon,
  Settings2,
  ShieldCheck,
  Sun,
  UserRound
} from 'lucide-vue-next'
import { APP_NAME, APP_TAGLINE } from './site'
import { useAuthStore } from './stores/auth'
import { useBookmarkSyncStore } from './stores/bookmark-sync'
import { useSettingsStore } from './stores/settings'

const settings = useSettingsStore()
const auth = useAuthStore()
const sync = useBookmarkSyncStore()

const themeIcon = computed(() => {
  if (settings.theme === 'system') return Monitor
  return settings.theme === 'dark' ? Moon : Sun
})

const themeLabel = computed(() => {
  if (settings.theme === 'system') return '跟随系统'
  return settings.theme === 'dark' ? '深色模式' : '浅色模式'
})

const settingsDialog = ref<HTMLDialogElement | null>(null)
const accountSection = ref<HTMLElement | null>(null)
const syncSection = ref<HTMLElement | null>(null)
const mode = ref<'login' | 'register'>('login')
const email = ref('')
const password = ref('')
const inviteCode = ref('')

const accountLabel = computed(() => {
  if (!auth.user) return '登录'
  const name = auth.user.email.split('@')[0] ?? auth.user.email
  return name.length > 10 ? `${name.slice(0, 10)}…` : name
})

function syncTimeLabel(timestamp: number): string {
  const date = new Date(timestamp)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const syncStatusText = computed(() => {
  switch (sync.status) {
    case 'syncing':
      return '正在同步…'
    case 'synced':
      return sync.lastSyncAt ? `已同步 · ${syncTimeLabel(sync.lastSyncAt)}` : '已同步'
    case 'error':
      return '同步失败'
    case 'conflict':
      return '云端有更新，请选择保留哪一份'
    case 'idle':
      return sync.enabled ? '登录后自动同步' : '同步已关闭'
    default:
      return '同步已关闭'
  }
})

function openSettings(focusSync = false) {
  auth.clearError()
  mode.value = 'login'
  password.value = ''
  inviteCode.value = ''
  settingsDialog.value?.showModal()
  sync.init()
  if (auth.authEnabled !== false) void auth.refresh()
  if (focusSync) {
    void nextTick(() => syncSection.value?.focus())
  }
}

function closeSettings() {
  settingsDialog.value?.close()
}

function switchMode(next: 'login' | 'register') {
  mode.value = next
  auth.clearError()
}

async function submit() {
  const ok =
    mode.value === 'login'
      ? await auth.login(email.value, password.value)
      : await auth.register(email.value, password.value, inviteCode.value)
  if (ok) {
    password.value = ''
    inviteCode.value = ''
    auth.clearError()
  }
}

async function signOut() {
  await auth.logout()
  sync.disable()
}

async function toggleSync(event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  if (!checked) {
    sync.disable()
    return
  }
  await sync.enable()
}

async function resolveSyncConflict(choice: 'remote' | 'local') {
  await sync.resolveConflict(choice)
}

function discardSyncConflict() {
  sync.discardConflict()
}

onMounted(() => {
  void auth.init()
  void sync.init()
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

        <div class="app-actions">
          <button
            v-if="auth.ready && auth.authEnabled"
            class="icon-btn account-btn"
            type="button"
            :aria-label="auth.user ? `账号 ${auth.user.email}` : '登录或注册'"
            :title="auth.user ? `账号：${auth.user.email}` : '登录或注册'"
            @click="openSettings()"
          >
            <UserRound :size="18" />
            <span class="account-name">{{ accountLabel }}</span>
          </button>

          <button
            class="icon-btn"
            type="button"
            aria-label="设置"
            title="设置与数据同步"
            @click="openSettings(true)"
          >
            <Settings2 :size="18" />
          </button>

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
      </div>
    </header>

    <main class="app-main">
      <RouterView />
    </main>

    <footer class="app-footer">
      <ShieldCheck :size="14" aria-hidden="true" />
      <span>书签与 JSON 数据默认只在本机处理</span>
    </footer>

    <dialog ref="settingsDialog" class="settings-dialog" aria-labelledby="settings-title">
      <header class="settings-head">
        <h2 id="settings-title">设置</h2>
        <button class="icon-btn" type="button" aria-label="关闭设置" @click="closeSettings">
          ×
        </button>
      </header>

      <div class="settings-body">
        <section ref="accountSection" class="settings-section" tabindex="-1" aria-label="账号">
          <h3 class="settings-section-title">账号</h3>

          <template v-if="auth.authEnabled === false">
            <p class="settings-desc">当前服务未开启账号功能，数据只保存在本机。</p>
          </template>

          <template v-else-if="auth.user">
            <p class="settings-email">{{ auth.user.email }}</p>
            <p class="settings-desc">账号用于把书签同步到云端；本机模式不需要登录。</p>
            <button class="btn btn-ghost" type="button" :disabled="auth.busy" @click="signOut">
              <LogOut :size="16" aria-hidden="true" />
              退出登录
            </button>
          </template>

          <form v-else class="account-form" @submit.prevent="submit">
            <div class="account-tabs" role="tablist" aria-label="登录或注册">
              <button
                type="button"
                role="tab"
                :aria-selected="mode === 'login'"
                :class="{ 'is-active': mode === 'login' }"
                @click="switchMode('login')"
              >
                登录
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="mode === 'register'"
                :class="{ 'is-active': mode === 'register' }"
                @click="switchMode('register')"
              >
                注册
              </button>
            </div>

            <label class="account-field">
              <span>邮箱</span>
              <input
                v-model.trim="email"
                type="email"
                autocomplete="email"
                required
                maxlength="254"
              />
            </label>
            <label class="account-field">
              <span>密码</span>
              <input
                v-model="password"
                type="password"
                :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
                required
                minlength="8"
                maxlength="200"
              />
            </label>
            <label v-if="mode === 'register'" class="account-field">
              <span>邀请码</span>
              <input v-model.trim="inviteCode" type="text" required maxlength="200" />
            </label>

            <p v-if="auth.error" class="account-error" role="alert">{{ auth.error }}</p>
            <button class="btn btn-primary account-submit" type="submit" :disabled="auth.busy">
              {{ auth.busy ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录' }}
            </button>
          </form>
        </section>

        <section ref="syncSection" class="settings-section" tabindex="-1" aria-label="数据同步">
          <h3 class="settings-section-title">
            <Cloud :size="16" aria-hidden="true" />
            数据同步
          </h3>

          <template v-if="!auth.signedIn">
            <p class="settings-desc">
              登录账号后可以开启书签同步，未来还可以在这里管理其他同步数据。
            </p>
            <button class="btn btn-sm" type="button" @click="accountSection?.focus()">
              前往登录
            </button>
          </template>

          <template v-else>
            <p class="settings-email">{{ auth.user?.email }}</p>

            <div v-if="sync.conflict" class="sync-conflict">
              <p class="settings-desc is-error">
                云端已有一份书签（版本
                {{ sync.conflict.remote.rev }}），和本机内容不同。请选择保留哪一份，另一份会被覆盖。
              </p>
              <div class="sync-actions">
                <button
                  class="btn btn-primary btn-sm"
                  type="button"
                  @click="resolveSyncConflict('remote')"
                >
                  用云端覆盖本机
                </button>
                <button class="btn btn-sm" type="button" @click="resolveSyncConflict('local')">
                  用本机覆盖云端
                </button>
                <button class="btn btn-ghost btn-sm" type="button" @click="discardSyncConflict">
                  暂不同步
                </button>
              </div>
            </div>

            <template v-else>
              <p class="sync-state" :class="`is-${sync.status}`" role="status">
                {{ syncStatusText }}
              </p>
              <label class="sync-switch">
                <input
                  type="checkbox"
                  :checked="sync.enabled"
                  :disabled="sync.syncing"
                  @change="toggleSync"
                />
                <span>同步书签</span>
              </label>
              <p class="settings-desc">
                开启后本机书签改动会自动上传；另一台设备修改时会先让你选择。平台 Cookie 只在 App
                里同步。
              </p>
              <p v-if="sync.error" class="account-error" role="alert">{{ sync.error }}</p>
              <div class="sync-actions">
                <button
                  v-if="sync.enabled"
                  class="btn btn-sm"
                  type="button"
                  :disabled="sync.syncing"
                  @click="sync.syncNow()"
                >
                  {{ sync.syncing ? '同步中…' : '立即同步' }}
                </button>
                <button
                  v-if="sync.enabled"
                  class="btn btn-danger btn-sm"
                  type="button"
                  @click="sync.disable()"
                >
                  关闭同步
                </button>
              </div>
            </template>
          </template>
        </section>
      </div>

      <div class="settings-foot">
        <button class="btn btn-ghost" type="button" @click="closeSettings">关闭</button>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.app-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.account-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: auto;
  min-width: 40px;
  padding: 0 10px;
  height: 40px;
  border-radius: 999px;
}

.account-name {
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}

.settings-dialog {
  width: min(92vw, 430px);
  max-height: min(88vh, 720px);
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 24px 60px rgb(0 0 0 / 35%);
  overflow: hidden;
}

.settings-dialog::backdrop {
  background: rgb(10 12 18 / 45%);
  backdrop-filter: blur(2px);
}

.settings-head,
.settings-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
}

.settings-head {
  border-bottom: 1px solid var(--border);
}

.settings-head h2 {
  margin: 0;
  font-size: 18px;
}

.settings-head .icon-btn {
  font-size: 22px;
  line-height: 1;
}

.settings-foot {
  justify-content: flex-end;
  border-top: 1px solid var(--border);
}

.settings-body {
  max-height: calc(88vh - 116px);
  overflow-y: auto;
  padding: 4px 18px 8px;
}

.settings-section {
  display: grid;
  gap: 10px;
  padding: 14px 0;
}

.settings-section + .settings-section {
  border-top: 1px solid var(--border);
}

.settings-section:focus {
  outline: none;
}

.settings-section-title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 14px;
}

.settings-email {
  margin: 0;
  font-weight: 600;
  word-break: break-all;
}

.settings-desc {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.6;
}

.settings-desc.is-error {
  color: var(--danger);
}

.account-form {
  display: grid;
  gap: 12px;
}

.account-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border-radius: 12px;
  background: var(--surface-2);
}

.account-tabs button {
  border: 0;
  padding: 8px 0;
  border-radius: 9px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  cursor: pointer;
}

.account-tabs button.is-active {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 4px rgb(0 0 0 / 12%);
}

.account-field {
  display: grid;
  gap: 6px;
  font-size: 13px;
  color: var(--muted);
}

.account-field input {
  height: 42px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
}

.account-field input:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}

.account-error {
  margin: 0;
  color: var(--danger);
  font-size: 13px;
}

.account-submit {
  width: 100%;
  justify-content: center;
}

.sync-switch {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 14px;
  cursor: pointer;
}

.sync-switch input {
  width: 18px;
  height: 18px;
  accent-color: var(--primary);
}

.sync-state {
  margin: 0;
  font-size: 13px;
  color: var(--muted);
}

.sync-state.is-synced {
  color: var(--success);
}

.sync-state.is-error,
.sync-state.is-conflict {
  color: var(--danger);
}

.sync-conflict,
.sync-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.sync-conflict {
  display: grid;
}
</style>
