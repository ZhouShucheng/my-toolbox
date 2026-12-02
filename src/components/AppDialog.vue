<script lang="ts">
import { reactive } from 'vue'

/** 所有打开的弹窗，后打开的叠在上面；只有最上层弹窗响应 Esc 和 Tab。 */
const dialogStack = reactive<symbol[]>([])
let bodyLockCount = 0
let initialBodyOverflow = ''
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { X } from 'lucide-vue-next'

const props = defineProps<{
  open: boolean
  title: string
  tall?: boolean
  /** 打开时是否聚焦第一个输入框；关闭时改为聚焦弹窗本身 */
  autofocusInput?: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const card = ref<HTMLElement | null>(null)
const titleId = useId()
const dialogId = Symbol('app-dialog')
const isTopmost = computed(() => dialogStack[dialogStack.length - 1] === dialogId)
let previousFocus: HTMLElement | null = null

function close() {
  emit('close')
}

function lockBody() {
  if (bodyLockCount === 0) {
    initialBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  bodyLockCount += 1
}

function unlockBody() {
  bodyLockCount = Math.max(0, bodyLockCount - 1)
  if (bodyLockCount === 0) document.body.style.overflow = initialBodyOverflow
}

function pushDialog() {
  if (!dialogStack.includes(dialogId)) dialogStack.push(dialogId)
  lockBody()
}

function removeDialog() {
  const index = dialogStack.indexOf(dialogId)
  if (index === -1) return
  dialogStack.splice(index, 1)
  unlockBody()
}

function onKeydown(event: KeyboardEvent) {
  if (!props.open || !isTopmost.value) return

  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }

  if (event.key !== 'Tab' || !card.value) return

  const focusable = Array.from(
    card.value.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((element) => element.offsetParent !== null)

  if (focusable.length === 0) return

  const first = focusable[0]
  const last = focusable[focusable.length - 1]

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      pushDialog()
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      await nextTick()

      if (props.autofocusInput === false) {
        card.value?.focus()
        return
      }

      const target =
        card.value?.querySelector<HTMLElement>(
          '.dialog-body input, .dialog-body select, .dialog-body textarea, .dialog-body button'
        ) ?? card.value?.querySelector<HTMLElement>('.dialog-close')
      target?.focus()
    } else {
      removeDialog()
      previousFocus?.focus()
      previousFocus = null
    }
  }
)

onMounted(() => document.addEventListener('keydown', onKeydown))

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  if (props.open) removeDialog()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="dialog">
      <div
        v-if="open"
        class="dialog-layer"
        :inert="isTopmost ? undefined : true"
        :aria-hidden="isTopmost ? undefined : 'true'"
        @click.self="close"
      >
        <div
          ref="card"
          class="dialog-card"
          :class="{ 'is-tall': tall }"
          tabindex="-1"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
        >
          <header class="dialog-head">
            <h2 :id="titleId">{{ title }}</h2>
            <button class="dialog-close" type="button" aria-label="关闭弹窗" @click="close">
              <X :size="18" />
            </button>
          </header>

          <div class="dialog-body">
            <slot />
          </div>

          <footer v-if="$slots.footer" class="dialog-foot">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
