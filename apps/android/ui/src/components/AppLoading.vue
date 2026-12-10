<script setup lang="ts">
import { Loader2 } from 'lucide-vue-next'

withDefaults(
  defineProps<{
    text?: string
    inline?: boolean
  }>(),
  {
    text: '加载中…',
    inline: false
  }
)
</script>

<template>
  <div class="app-loading" :class="{ 'is-inline': inline }" role="status">
    <Loader2 class="spin" :size="16" aria-hidden="true" />
    <span>{{ text }}</span>
  </div>
</template>
