<script setup lang="ts">
import { computed, type Component } from 'vue'
import { Inbox } from 'lucide-vue-next'

const props = withDefaults(
  defineProps<{
    title?: string
    description?: string
    icon?: Component
  }>(),
  {
    title: '暂无内容',
    description: ''
  }
)

const iconComponent = computed(() => props.icon ?? Inbox)
</script>

<template>
  <div class="app-empty">
    <component :is="iconComponent" :size="28" :stroke-width="1.6" aria-hidden="true" />
    <p class="app-empty-title">{{ title }}</p>
    <p v-if="description" class="app-empty-desc">{{ description }}</p>
    <slot />
  </div>
</template>
