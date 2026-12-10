<script setup lang="ts">
defineProps<{
  text: string
  kind?: 'ok' | 'error'
}>()
</script>

<template>
  <Transition name="app-toast">
    <p v-if="text" class="app-toast" :class="{ 'is-error': kind === 'error' }" role="status">
      {{ text }}
    </p>
  </Transition>
</template>
