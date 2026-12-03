<script setup lang="ts">
import { ArrowRight, Plus } from 'lucide-vue-next'
import { tools } from '../tools'
</script>

<template>
  <section class="home">
    <header class="home-hero">
      <p class="home-eyebrow">本地运行 · 书签 / JSON 不上传</p>
      <h1>常用小工具，打开即用</h1>
      <p class="home-lead">把日常要用的小工具放在一起，格式化、压缩、校验都不用再临时找网站。</p>
    </header>

    <div class="tool-grid">
      <RouterLink v-for="tool in tools" :key="tool.id" class="tool-card" :to="tool.to">
        <span class="tool-card-icon" aria-hidden="true">
          <component :is="tool.icon" :size="22" :stroke-width="2" />
        </span>
        <div class="tool-card-body">
          <div class="tool-card-head">
            <h2>{{ tool.name }}</h2>
            <ArrowRight :size="17" class="tool-card-arrow" aria-hidden="true" />
          </div>
          <span class="tool-card-desc">{{ tool.summary }}</span>
          <span class="tool-card-tags">
            <span v-for="tag in tool.tags" :key="tag">{{ tag }}</span>
          </span>
        </div>
      </RouterLink>

      <div class="tool-card tool-card-coming">
        <span class="tool-card-icon" aria-hidden="true">
          <Plus :size="22" />
        </span>
        <div class="tool-card-body">
          <div class="tool-card-head">
            <h2>更多工具</h2>
          </div>
          <span class="tool-card-desc">正在陆续加入，欢迎常来看看。</span>
        </div>
      </div>
    </div>
  </section>
</template>
