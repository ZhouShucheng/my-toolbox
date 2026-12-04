export interface FileNameTemplates {
  video: string
  images: string
  live: string
}

export const DEFAULT_FILE_NAME_TEMPLATES: FileNameTemplates = {
  video: '{platform}_{author}_{title}_{pubdate}_{resolution}',
  images: '{platform}_{author}_{title}_{pubdate}_{resolution}_{index}',
  live: '{platform}_{author}_{title}_{pubdate}_{resolution}_live{index}'
}

export const FILE_NAME_FIELD_OPTIONS = [
  { token: '{title}', label: '标题' },
  { token: '{author}', label: '作者' },
  { token: '{platform}', label: '平台' },
  { token: '{kind}', label: '类型' },
  { token: '{index}', label: '序号' },
  { token: '{label}', label: '清晰度标签' },
  { token: '{resolution}', label: '分辨率' },
  { token: '{date}', label: '下载日期' },
  { token: '{time}', label: '下载时间' },
  { token: '{pubdate}', label: '发布日期' },
  { token: '{pubtime}', label: '发布时间' }
] as const

const TOKENS = FILE_NAME_FIELD_OPTIONS.map((item) => item.token) as string[]
const TOKEN_RE = /\{([^{}]*)\}/g

export function templateError(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return '模板不能为空'
  if (trimmed.length > 200) return '模板不能超过 200 个字符'

  let unknown = ''
  trimmed.replace(TOKEN_RE, (_match, name: string) => {
    if (!TOKENS.includes(`{${name}}`)) unknown = name
    return ''
  })
  if (unknown || /[{}]/.test(trimmed.replace(TOKEN_RE, ''))) {
    return unknown ? `不支持的字段 {${unknown}}` : '字段括号没有闭合'
  }
  return null
}

const SAMPLE_FIELDS: Record<string, string> = {
  title: '示例作品',
  author: '示例作者',
  platform: '抖音',
  kind: '视频',
  index: '1',
  label: '1080p',
  resolution: '1080×1920',
  date: '20261204',
  time: '153000',
  pubdate: '20261120',
  pubtime: '090000'
}

export function previewTemplate(value: string, extension = '.mp4'): string {
  const rendered = value
    .replace(TOKEN_RE, (_match, name: string) => SAMPLE_FIELDS[name] ?? '')
    .replace(/_+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[\s._-]+|[\s._-]+$/g, '')
  return `${rendered || '未命名'}${extension}`
}
