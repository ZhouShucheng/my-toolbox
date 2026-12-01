<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'

const props = defineProps<{
  open: boolean
  title: string
  tall?: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const card = ref<HTMLElement | null>(null)
let previousFocus: HTMLElement | null = null
let previousOverflow = ''

function close() {
  emit('close')
}

function onKeydown(event: KeyboardEvent) {
  if (!props.open) return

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
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      previousOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      await nextTick()
      const target =
        card.value?.querySelector<HTMLElement>(
          '.dialog-body input, .dialog-body select, .dialog-body textarea, .dialog-body button'
        ) ?? card.value?.querySelector<HTMLElement>('.dialog-close')
      target?.focus()
    } else {
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
      previousFocus = null
    }
  }
)

onMounted(() => document.addEventListener('keydown', onKeydown))

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  if (props.open) document.body.style.overflow = previousOverflow
})
</script>

<template>
  <Teleport to="body">
    <Transition name="dialog">
      <div v-if="open" class="dialog-layer" @click.self="close">
        <div
          ref="card"
          class="dialog-card"
          :class="{ 'is-tall': tall }"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
        >
          <header class="dialog-head">
            <h2>{{ title }}</h2>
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
