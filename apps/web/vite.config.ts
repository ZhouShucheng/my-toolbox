import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // 开发时同源代理到本机解析服务，和生产环境的 Cloudflare Worker 行为一致
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8787',
      '/health': 'http://127.0.0.1:8787'
    }
  },
  // 生成构建清单，Service Worker 用它预缓存所有懒加载分块，保证离线可用
  build: { manifest: 'manifest.json' }
})
