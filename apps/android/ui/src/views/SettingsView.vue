<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  Bookmark,
  Cloud,
  KeyRound,
  LogOut,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Trash2,
  UserRound
} from 'lucide-vue-next'
import { useRouter } from 'vue-router'
import AppearanceCard from '../components/AppearanceCard.vue'
import { useAuthStore } from '../stores/auth'
import { useBookmarkSyncStore } from '../stores/bookmark-sync'
import { useCredentialSyncStore } from '../stores/credential-sync'
import { useResolverStore } from '../stores/resolver'

const auth = useAuthStore()
const bookmarkSync = useBookmarkSyncStore()
const credentialSync = useCredentialSyncStore()
const resolver = useResolverStore()
const router = useRouter()

const mode = ref<'login' | 'register'>('login')
const email = ref('')
const password = ref('')
const inviteCode = ref('')
const notice = ref('')
const confirmDeleteCloud = ref(false)

function syncTimeLabel(timestamp: number): string {
  const date = new Date(timestamp)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const bookmarkSyncStatus = computed(() => {
  switch (bookmarkSync.status) {
    case 'syncing':
      return '正在同步书签…'
    case 'synced':
      return bookmarkSync.lastSyncAt
        ? `已同步 · ${syncTimeLabel(bookmarkSync.lastSyncAt)}`
        : '已同步'
    case 'error':
      return '书签同步失败'
    case 'conflict':
      return '云端有更新，请选择保留哪一份'
    case 'idle':
      return bookmarkSync.enabled ? '登录后自动同步' : '书签同步已关闭'
    default:
      return '书签同步已关闭'
  }
})

const cookieSyncStatus = computed(() => credentialSync.statusText)
const qualityLabel = computed(() => {
  if (resolver.maxHeight === 2160) return '4K 上限'
  if (resolver.maxHeight === 1080) return '1080p 上限'
  if (resolver.maxHeight === 720) return '720p 上限'
  return '平台最高档'
})

async function switchMode(next: 'login' | 'register') {
  mode.value = next
  auth.clearError()
}

async function submitAccount() {
  notice.value = ''
  const ok =
    mode.value === 'login'
      ? await auth.login({ email: email.value.trim(), password: password.value })
      : await auth.register({
          email: email.value.trim(),
          password: password.value,
          inviteCode: inviteCode.value.trim()
        })
  if (!ok) return
  password.value = ''
  inviteCode.value = ''
  notice.value = '已登录，可以开启书签与 Cookie 同步'
  if (bookmarkSync.enabled) void bookmarkSync.syncNow()
  if (credentialSync.enabled) void credentialSync.syncNow()
}

async function signOut() {
  await auth.logout()
  bookmarkSync.disable()
  credentialSync.disable()
  notice.value = '已退出登录，同步开关已关闭'
}

async function toggleBookmarkSync(event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  notice.value = ''
  if (!checked) {
    bookmarkSync.disable()
    notice.value = '已关闭书签同步，云端副本仍保留'
    return
  }
  const ok = await bookmarkSync.enable()
  notice.value = ok ? '书签同步已开启' : bookmarkSync.error || '开启书签同步失败'
}

async function toggleCookieSync(event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  notice.value = ''
  confirmDeleteCloud.value = false
  if (!checked) {
    credentialSync.disable()
    notice.value = '已关闭 Cookie 同步，云端副本仍保留'
    return
  }
  const ok = await credentialSync.enable()
  notice.value = ok
    ? 'Cookie 同步已开启，已从云端取回平台凭据'
    : credentialSync.error || '开启 Cookie 同步失败'
}

async function resolveBookmarkConflict(choice: 'remote' | 'local') {
  notice.value = ''
  await bookmarkSync.resolveConflict(choice)
  notice.value = bookmarkSync.error || '书签已按你的选择对齐'
}

function discardBookmarkConflict() {
  bookmarkSync.discardConflict()
  notice.value = '已关闭书签同步，本机书签保持不变'
}

async function pullCloudCookies() {
  notice.value = ''
  await credentialSync.pull()
  notice.value =
    credentialSync.error ||
    (credentialSync.vaultCount > 0 ? '已从云端取回平台 Cookie' : '云端还没有平台 Cookie')
}

async function uploadCloudCookies() {
  notice.value = ''
  await credentialSync.pushVault()
  notice.value =
    credentialSync.error ||
    (credentialSync.vaultCount > 0 ? '已上传本机 Cookie' : '本机还没有保存过 Cookie')
}

async function removeCloudCookies() {
  const ok = await credentialSync.deleteCloudCopy()
  confirmDeleteCloud.value = false
  notice.value = ok ? '云端 Cookie 副本已删除，同步已关闭' : credentialSync.error
}

function openMediaSettings() {
  router.push('/media?settings=1')
}

onMounted(() => {
  void auth.init()
  void bookmarkSync.init()
  void credentialSync.init()
})
</script>

<template>
  <section class="tool settings-page">
    <div class="tool-head">
      <div class="tool-title">
        <h1>设置</h1>
        <p>外观、账号与数据同步；解析画质、Cookie 和文件名模板在解析页的解析设置里。</p>
      </div>
    </div>

    <AppearanceCard />

    <section class="settings-card" aria-label="账号">
      <h2 class="settings-card-title">
        <UserRound :size="17" aria-hidden="true" />
        账号
      </h2>

      <div class="settings-card-body">
        <template v-if="auth.signedIn">
          <div class="settings-row">
            <div class="settings-row-main">
              <span class="settings-row-title">{{ auth.email }}</span>
              <span class="settings-row-desc">已登录</span>
            </div>
            <button class="btn btn-sm" type="button" :disabled="auth.busy" @click="signOut">
              <LogOut :size="15" aria-hidden="true" />
              退出登录
            </button>
          </div>
          <p class="media-hint">书签和平台 Cookie 会同步到这个账号；不登录也能正常解析和下载。</p>
        </template>

        <template v-else>
          <p class="media-hint">
            注册需要邀请码。登录后可在多台设备同步书签；平台 Cookie 同步只在本 App 里提供。
          </p>

          <div class="media-account-tabs" role="tablist" aria-label="登录或注册">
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

          <label class="media-field" for="settings-email">
            <span>邮箱</span>
            <input
              id="settings-email"
              v-model.trim="email"
              type="email"
              autocomplete="email"
              maxlength="254"
              required
            />
          </label>
          <label class="media-field" for="settings-password">
            <span>密码</span>
            <input
              id="settings-password"
              v-model="password"
              type="password"
              :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
              minlength="8"
              maxlength="200"
              required
              @keydown.enter.prevent="submitAccount"
            />
          </label>
          <label v-if="mode === 'register'" class="media-field" for="settings-invite">
            <span>邀请码</span>
            <input
              id="settings-invite"
              v-model.trim="inviteCode"
              type="text"
              maxlength="200"
              required
              @keydown.enter.prevent="submitAccount"
            />
          </label>

          <p v-if="auth.error" class="media-form-error" role="alert">{{ auth.error }}</p>

          <div class="media-form-actions">
            <button
              class="btn btn-primary"
              type="button"
              :disabled="auth.busy"
              @click="submitAccount"
            >
              {{ auth.busy ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录' }}
            </button>
          </div>
        </template>
      </div>
    </section>

    <section class="settings-card" aria-label="书签同步">
      <h2 class="settings-card-title">
        <Bookmark :size="17" aria-hidden="true" />
        书签同步
      </h2>

      <div class="settings-card-body">
        <template v-if="!auth.signedIn">
          <p class="media-hint">登录账号后可开启；和 Web 网站共用同一份书签。</p>
        </template>

        <template v-else>
          <div v-if="bookmarkSync.conflict" class="settings-conflict">
            <p class="media-form-error" role="alert">
              云端已有一份书签（版本
              {{
                bookmarkSync.conflict.remote.rev
              }}），和本机内容不同。请选择保留哪一份，另一份会被覆盖。
            </p>
            <div class="settings-actions">
              <button
                class="btn btn-primary btn-sm"
                type="button"
                @click="resolveBookmarkConflict('remote')"
              >
                用云端覆盖本机
              </button>
              <button class="btn btn-sm" type="button" @click="resolveBookmarkConflict('local')">
                用本机覆盖云端
              </button>
              <button class="btn btn-ghost btn-sm" type="button" @click="discardBookmarkConflict">
                暂不同步
              </button>
            </div>
          </div>

          <template v-else>
            <div class="settings-row">
              <div class="settings-row-main">
                <span class="settings-row-title">同步书签</span>
                <span
                  class="media-account-state"
                  :class="`is-${bookmarkSync.status}`"
                  role="status"
                >
                  {{ bookmarkSyncStatus }}
                </span>
              </div>
              <label class="settings-switch" aria-label="同步书签">
                <input
                  type="checkbox"
                  :checked="bookmarkSync.enabled"
                  :disabled="bookmarkSync.syncing"
                  @change="toggleBookmarkSync"
                />
              </label>
            </div>
            <p class="media-hint">
              开启后本机书签改动会自动上传；另一台设备修改过时会先让你选择。Web 和 App
              的文件夹结构完全一致。
            </p>
            <p v-if="bookmarkSync.error" class="media-form-error" role="alert">
              {{ bookmarkSync.error }}
            </p>
            <div v-if="bookmarkSync.enabled" class="settings-actions">
              <button
                class="btn btn-sm"
                type="button"
                :disabled="bookmarkSync.syncing"
                @click="bookmarkSync.syncNow()"
              >
                <RefreshCw :size="15" aria-hidden="true" />
                {{ bookmarkSync.syncing ? '同步中…' : '立即同步' }}
              </button>
              <button class="btn btn-danger btn-sm" type="button" @click="bookmarkSync.disable()">
                关闭同步
              </button>
            </div>
          </template>
        </template>
      </div>
    </section>

    <section class="settings-card" aria-label="平台 Cookie 同步">
      <h2 class="settings-card-title">
        <KeyRound :size="17" aria-hidden="true" />
        平台 Cookie 同步
      </h2>

      <div class="settings-card-body">
        <template v-if="!auth.signedIn">
          <p class="media-hint">
            登录账号后可把抖音 / 快手 / B 站 Cookie 加密同步到云端，换设备后一键取回。
          </p>
        </template>

        <template v-else>
          <div class="settings-row">
            <div class="settings-row-main">
              <span class="settings-row-title">同步平台 Cookie</span>
              <span
                class="media-account-state"
                :class="`is-${credentialSync.status}`"
                role="status"
              >
                {{ cookieSyncStatus }}
              </span>
            </div>
            <label class="settings-switch" aria-label="同步平台 Cookie">
              <input
                type="checkbox"
                :checked="credentialSync.enabled"
                :disabled="credentialSync.syncing"
                @change="toggleCookieSync"
              />
            </label>
          </div>
          <p class="media-hint">
            服务端用 AES-256-GCM
            加密保存；拉取后会直接写入本机解析服务。删除云端副本会同时关闭同步，本机 Cookie 保留。
          </p>
          <p v-if="credentialSync.error" class="media-form-error" role="alert">
            {{ credentialSync.error }}
          </p>
          <div class="settings-actions">
            <button
              class="btn btn-sm"
              type="button"
              :disabled="credentialSync.syncing"
              @click="pullCloudCookies"
            >
              <Cloud :size="15" aria-hidden="true" />
              从云端获取
            </button>
            <button
              class="btn btn-sm"
              type="button"
              :disabled="credentialSync.syncing"
              @click="uploadCloudCookies"
            >
              上传本机 Cookie
            </button>
            <template v-if="!confirmDeleteCloud">
              <button
                class="btn btn-danger btn-sm"
                type="button"
                @click="confirmDeleteCloud = true"
              >
                <Trash2 :size="15" aria-hidden="true" />
                删除云端副本
              </button>
            </template>
            <template v-else>
              <button class="btn btn-danger btn-sm" type="button" @click="removeCloudCookies">
                确认删除
              </button>
              <button class="btn btn-sm" type="button" @click="confirmDeleteCloud = false">
                取消
              </button>
            </template>
          </div>
        </template>
      </div>
    </section>

    <section class="settings-card" aria-label="解析设置">
      <h2 class="settings-card-title">
        <Settings2 :size="17" aria-hidden="true" />
        解析与下载
      </h2>

      <div class="settings-card-body">
        <div class="settings-row">
          <div class="settings-row-main">
            <span class="settings-row-title">画质上限</span>
            <span class="settings-row-desc">{{ qualityLabel }}</span>
          </div>
          <button class="btn btn-sm" type="button" @click="openMediaSettings">
            <Settings2 :size="15" aria-hidden="true" />
            打开解析设置
          </button>
        </div>
        <p class="media-hint">
          平台 Cookie、第三方兜底、文件名模板和下载历史保留时间在解析设置里。
        </p>
      </div>
    </section>

    <p v-if="notice" class="media-account-notice" role="status">{{ notice }}</p>

    <p class="settings-privacy">
      <ShieldCheck :size="14" aria-hidden="true" />
      书签、JSON 和下载历史默认只在本机；只有你主动开启同步时才会加密上传对应数据。
    </p>
  </section>
</template>
