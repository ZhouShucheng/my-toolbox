<script setup lang="ts">
const version = '0.1.0'
</script>

<template>
  <main class="shell">
    <header class="header">
      <h1>工具箱 App</h1>
      <span class="version">v{{ version }}</span>
    </header>

    <section class="card">
      <h2>入口骨架</h2>
      <p>
        Android 与 iOS 共用的完整功能前端入口。当前只有最小 Vite + Vue 骨架，等待
        <code>packages/media-core</code> 与 <code>MediaPlan</code> 契约接入。
      </p>
    </section>

    <section class="card muted">
      <h2>下一步</h2>
      <ul>
        <li>共享核心：类型、错误映射、解析客户端</li>
        <li>完整功能界面：解析、下载、任务进度、历史</li>
        <li>Android WebView 改为加载本入口的构建产物</li>
      </ul>
    </section>
  </main>
</template>
