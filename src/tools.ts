import type { Component } from 'vue'
import { Braces } from 'lucide-vue-next'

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
  }
]
