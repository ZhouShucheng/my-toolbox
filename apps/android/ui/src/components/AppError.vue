<script setup lang="ts">
import { AlertCircle } from 'lucide-vue-next'

withDefaults(
  defineProps<{
    message: string
    hint?: string
    actionLabel?: string
    disabled?: boolean
  }>(),
  {
    hint: '',
    actionLabel: '',
    disabled: false
  }
)

const emit = defineEmits<{
  action: []
}>()
</script>

<template>
  <div class="app-error" role="alert">
    <AlertCircle :size="17" aria-hidden="true" />
    <div class="app-error-body">
      <p class="app-error-message">{{ message }}</p>
      <p v-if="hint" class="app-error-hint">{{ hint }}</p>
      <button
        v-if="actionLabel"
        class="btn btn-sm"
        type="button"
        :disabled="disabled"
        @click="emit('action')"
      >
        {{ actionLabel }}
      </button>
    </div>
  </div>
</template>
