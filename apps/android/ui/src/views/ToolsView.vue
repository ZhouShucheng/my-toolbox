<script setup lang="ts">
import { ArrowRight, FileJson2, Plus } from 'lucide-vue-next'
</script>

<template>
  <section class="tool">
    <div class="tool-head">
      <div class="tool-title">
        <h1>工具</h1>
        <p>离线可用的小工具，数据只在设备上处理。</p>
      </div>
    </div>

    <div class="tool-grid">
      <RouterLink class="tool-card" to="/tools/json">
        <span class="tool-card-icon" aria-hidden="true">
          <FileJson2 :size="22" :stroke-width="2" />
        </span>
        <div class="tool-card-body">
          <div class="tool-card-head">
            <h2>JSON 格式化</h2>
            <ArrowRight :size="17" class="tool-card-arrow" aria-hidden="true" />
          </div>
          <span class="tool-card-desc"
            >格式化、压缩、校验 JSON，支持键名排序、草稿和错误行列定位。</span
          >
          <span class="tool-card-tags">
            <span>格式化</span>
            <span>压缩</span>
            <span>校验</span>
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
          <span class="tool-card-desc">后续还会把 Web 上的工具继续搬进来。</span>
        </div>
      </div>
    </div>
  </section>
</template>
