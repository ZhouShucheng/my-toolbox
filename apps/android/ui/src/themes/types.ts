/**
 * 主题包契约。
 *
 * 内置主题、已安装主题包、用户自建主题都是同一种东西：ThemePack。
 * 三者只在「来源」上不同，渲染和编辑路径完全一致。
 */

export const PACK_SCHEMA = 1

/** 主题包自带的字体，`path` 是包内路径，引擎负责换成可访问地址。 */
export interface ThemePackFont {
  path: string
  family: string
  weight?: number
  style?: 'normal' | 'italic'
}

export interface ThemePack {
  schema: number
  id: string
  name: string
  version: string
  author?: string
  description?: string
  /** 授权说明，带字体的包建议写，例如 «OFL-1.1 · TakWolf» */
  license?: string
  /** 没有可用背景亮度时用哪个明暗兜底 */
  base: 'light' | 'dark'
  /** 变量名带 `--` 前缀，值不带尾部分号 */
  tokens: Record<string, string>
  /** 高级 CSS，第 3 期接入；现在只透传，沙箱校验在 css.ts */
  css?: string
  fonts?: ThemePackFont[]
  /** 预览图在包内的路径 */
  preview?: string
}

export type PackSource = 'builtin' | 'installed' | 'user'

export interface ThemePackEntry {
  pack: ThemePack
  source: PackSource
  /** 资源文件（woff2 / preview / LICENSE），内置包为空 */
  files: Record<string, Blob>
  /** 简单体积统计，用于列表展示 */
  bytes: number
  updatedAt: number
}
