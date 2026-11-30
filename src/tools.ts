import type { Component } from 'vue'
import { Bookmark, Braces } from 'lucide-vue-next'

export interface ToolDefinition {
  id: string
  name: string
  summary: string
  /** hash 路由路径 */
  to: string
  icon: Component
  tags: string[]
}

export const tools: ToolDefinition[] = [
  {
    id: 'json',
    name: 'JSON 格式化',
    summary: '格式化、压缩、校验 JSON，支持键名排序、文件导入与错误行列定位。',
    to: '/json',
    icon: Braces,
    tags: ['格式化', '压缩', '校验']
  },
  {
    id: 'bookmarks',
    name: '书签管理',
    summary: '导入浏览器书签，按文件夹整理，再导出为任何浏览器都能识别的 HTML。',
    to: '/bookmarks',
    icon: Bookmark,
    tags: ['导入', '文件夹', '导出']
  }
]
