import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // 生成构建清单，Service Worker 用它预缓存所有懒加载分块，保证离线可用
  build: { manifest: 'manifest.json' }
})
