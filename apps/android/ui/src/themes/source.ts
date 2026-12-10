/**
 * 主题源文本：变量和一个可选的高级样式段放在同一个输入框里。
 *
 * 约定「变量在前，样式在后」：第一行既不是变量声明也不是注释的内容，
 * 就是样式段的开始。两个沙箱各管各的，错误信息里的行号仍然对应全文。
 */

import { parseThemeCss, serializeThemeCss } from './css'
import { parseThemeText, themeNameFromTokens, tokensToCss, type ParseOptions } from './tokens'

export interface ParsedThemeSource {
  name: string
  tokens: Record<string, string>
  /** 规范化后的高级样式；没有就是空字符串 */
  css: string
  error: string
}

interface Sections {
  varsText: string
  cssText: string
}

/** 按「第一行非变量、非注释」切开两段。 */
function splitSections(text: string): Sections {
  const lines = text.split('\n')
  let cssStart = lines.length
  let inComment = false

  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index]

    if (inComment) {
      const end = line.indexOf('*/')
      if (end < 0) continue
      line = line.slice(end + 2)
      inComment = false
    }

    const open = line.indexOf('/*')
    if (open >= 0) {
      if (line.indexOf('*/', open + 2) < 0) inComment = true
      line = line.slice(0, open)
    }

    const trimmed = line.trim()
    if (!trimmed) continue
    if (trimmed.startsWith('--')) continue

    cssStart = index
    break
  }

  return {
    varsText: lines.slice(0, cssStart).join('\n'),
    cssText: lines.slice(cssStart).join('\n')
  }
}

/**
 * AI 回复里常常带说明文字，主题通常放在一个代码块里。
 * 取「含变量声明且最长」的那个块；没有代码块就原样返回。
 */
export function extractThemeCode(text: string): string {
  const blocks = [...text.matchAll(/```[^\n]*\n([\s\S]*?)```/g)]
    .map((match) => match[1].trim())
    .filter(Boolean)
  if (blocks.length === 0) return text.trim()

  const themed = blocks.filter((block) => /(^|\n)\s*--[a-z]/i.test(block))
  const pool = themed.length ? themed : blocks
  return pool.reduce((longest, block) => (block.length > longest.length ? block : longest), '')
}

export function parseThemeSource(text: string, options: ParseOptions = {}): ParsedThemeSource {
  const source = extractThemeCode(text)
  const { varsText, cssText } = splitSections(source)
  const vars = parseThemeText(varsText, options)
  if (vars.error) return { name: '', tokens: {}, css: '', error: vars.error }

  const styles = parseThemeCss(cssText)
  if (styles.error) {
    return { name: '', tokens: {}, css: '', error: `高级样式：${styles.error}` }
  }

  return {
    name: themeNameFromTokens(source) || vars.name,
    tokens: vars.tokens,
    css: serializeThemeCss(styles.rules),
    error: ''
  }
}

/** 反向拼回可编辑的源文本。 */
export function serializeThemeSource(
  name: string,
  tokens: Record<string, string>,
  css = ''
): string {
  const head = `/* 主题名称: ${name || 'AI 生成'} */`
  const parts = [head, tokensToCss(tokens)]
  const extra = css.trim()
  if (extra) parts.push(extra)
  return parts.join('\n')
}
