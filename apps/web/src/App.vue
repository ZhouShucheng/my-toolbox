<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import { Braces, LogOut, Monitor, Moon, ShieldCheck, Sun, UserRound } from 'lucide-vue-next'
import { APP_NAME, APP_TAGLINE } from './site'
import { useAuthStore } from './stores/auth'
import { useSettingsStore } from './stores/settings'

const settings = useSettingsStore()
const auth = useAuthStore()

const themeIcon = computed(() => {
  if (settings.theme === 'system') return Monitor
  return settings.theme === 'dark' ? Moon : Sun
})

const themeLabel = computed(() => {
  if (settings.theme === 'system') return '跟随系统'
  return settings.theme === 'dark' ? '深色模式' : '浅色模式'
})

const accountDialog = ref<HTMLDialogElement | null>(null)
const mode = ref<'login' | 'register'>('login')
const email = ref('')
const password = ref('')
const inviteCode = ref('')

const accountLabel = computed(() => {
  if (!auth.user) return '登录'
  const name = auth.user.email.split('@')[0] ?? auth.user.email
  return name.length > 10 ? `${name.slice(0, 10)}…` : name
})

function openAccount() {
  auth.clearError()
  mode.value = 'login'
  password.value = ''
  inviteCode.value = ''
  accountDialog.value?.showModal()
}

function closeAccount() {
  accountDialog.value?.close()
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
    closeAccount()
  }
}

async function signOut() {
  await auth.logout()
  closeAccount()
}

onMounted(() => {
  void auth.init()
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
            @click="openAccount"
          >
            <UserRound :size="18" />
            <span class="account-name">{{ accountLabel }}</span>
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
      <span>书签与 JSON 数据仅在本机处理</span>
    </footer>

    <dialog ref="accountDialog" class="account-dialog" aria-labelledby="account-title">
      <form class="account-form" @submit.prevent="submit">
        <header class="account-head">
          <h2 id="account-title">{{ auth.user ? '账号' : '登录 / 注册' }}</h2>
          <button class="icon-btn" type="button" aria-label="关闭" @click="closeAccount">×</button>
        </header>

        <template v-if="auth.user">
          <p class="account-email">{{ auth.user.email }}</p>
          <p class="account-desc">书签和平台 Cookie 会同步到这个账号。</p>
          <button
            class="btn btn-ghost account-submit"
            type="button"
            :disabled="auth.busy"
            @click="signOut"
          >
            <LogOut :size="16" aria-hidden="true" />
            退出登录
          </button>
        </template>

        <template v-else>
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
          <p v-if="auth.authEnabled === false" class="account-desc">当前服务未开启账号功能。</p>

          <button class="btn btn-primary account-submit" type="submit" :disabled="auth.busy">
            {{ auth.busy ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录' }}
          </button>
        </template>
      </form>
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

.account-dialog {
  width: min(92vw, 380px);
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 24px 60px rgb(0 0 0 / 35%);
}

.account-dialog::backdrop {
  background: rgb(10 12 18 / 45%);
  backdrop-filter: blur(2px);
}

.account-form {
  display: grid;
  gap: 14px;
  padding: 18px 18px 20px;
}

.account-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.account-head h2 {
  margin: 0;
  font-size: 18px;
}

.account-head .icon-btn {
  font-size: 22px;
  line-height: 1;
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

.account-email {
  margin: 0;
  font-weight: 600;
}

.account-desc {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.6;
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
</style>
