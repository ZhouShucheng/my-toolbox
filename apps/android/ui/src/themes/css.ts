/**
 * 主题自带高级样式的小型 CSS 沙箱。
 *
 * 只放行「外观类」属性 + 白名单里的组件类名，不允许布局、定位、显隐和任何
 * 外部请求，所以主题包再怎么写也动不了元素位置、层级和是否可见。
 */

export interface CssRule {
  selectors: string[]
  declarations: Array<{ property: string; value: string }>
}

/** 允许改的组件类名。改这里要同步检查样式文件里是否真有这个类。 */
export const CSS_SELECTOR_CLASSES = [
  'app-empty',
  'app-main',
  'app-tab',
  'app-tabbar',
  'app-toast',
  'appearance-action',
  'appearance-segmented',
  'bookmark-name',
  'bookmark-panel',
  'bookmark-row',
  'bookmark-sticky',
  'breadcrumb',
  'btn',
  'btn-danger',
  'btn-ghost',
  'btn-primary',
  'btn-sm',
  'code-area',
  'history-row',
  'dialog-body',
  'dialog-card',
  'dialog-foot',
  'dialog-head',
  'form-field',
  'input',
  'media-cover',
  'media-dialog',
  'media-row',
  'media-service',
  'media-thumb',
  'media-title',
  'options-bar',
  'panel',
  'panel-foot',
  'panel-head',
  'panel-title',
  'segmented',
  'settings-card',
  'settings-card-title',
  'settings-page',
  'settings-row',
  'tool-card',
  'tool-card-body',
  'theme-quick-button',
  'tool-card-coming',
  'tool-card-head',
  'tool-card-icon',
  'trash-row',
  'tool-title'
] as const

/** 表单控件没有类名，单独按元素名放行；只影响外观，不改布局。 */
export const CSS_ELEMENTS = ['input', 'textarea', 'select'] as const

export const CSS_PSEUDOS = [
  ':active',
  ':checked',
  ':disabled',
  ':first-child',
  ':focus-visible',
  ':hover',
  ':last-child',
  '::placeholder',
  '::selection'
] as const

/** 只放外观属性；position / display / z-index / width / margin 等一律不在名单里。 */
export const CSS_PROPERTIES = [
  'background',
  'background-color',
  'background-image',
  'border',
  'border-bottom',
  'border-bottom-color',
  'border-bottom-width',
  'border-color',
  'border-left',
  'border-radius',
  'border-right',
  'border-style',
  'border-top',
  'border-top-color',
  'border-top-width',
  'border-width',
  'box-shadow',
  'color',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'letter-spacing',
  'line-height',
  'outline',
  'outline-color',
  'outline-offset',
  'outline-width',
  'text-decoration',
  'text-decoration-color',
  'text-shadow',
  'text-transform',
  'text-underline-offset',
  'opacity',
  'stroke',
  'stroke-width',
  'fill'
] as const

const propertySet = new Set<string>(CSS_PROPERTIES)
const classSet = new Set<string>(CSS_SELECTOR_CLASSES)
const elementSet = new Set<string>(CSS_ELEMENTS)
const pseudoSet = new Set<string>(CSS_PSEUDOS)

/** 值里出现这些就拒绝：外部请求、CSS 变量、表达式 */
const BLOCKED_VALUE =
  /url\s*\(|@import|expression|javascript:|\bbehavior\s*:|-moz-binding|image-set|element\s*\(|var\s*\(|env\s*\(|attr\s*\(|!important/i

const MAX_RULES = 60
const MAX_DECLARATIONS = 12
const MAX_VALUE_LENGTH = 480

export interface CssResult {
  rules: CssRule[]
  error: string
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, ' ')
}

function parseSelector(list: string): { selectors: string[]; error: string } {
  const parts = list
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  if (parts.length === 0) return { selectors: [], error: '选择器是空的' }
  if (parts.length > 4) return { selectors: [], error: '一个规则最多写 4 个选择器' }

  for (const selector of parts) {
    const tokens = selector.split(/\s+/)
    if (tokens.length > 3) {
      return { selectors: [], error: `选择器层级太深：${selector}` }
    }
    for (const token of tokens) {
      const classMatch = token.match(/^\.([a-z][a-z0-9-]*)(::?[a-z-]+)?$/)
      const elementMatch = classMatch ? null : token.match(/^([a-z]+)(::?[a-z-]+)?$/)

      if (!classMatch && !elementMatch) {
        return { selectors: [], error: `只允许 .类名 或表单元素名：${selector}` }
      }

      if (classMatch && !classSet.has(classMatch[1])) {
        return { selectors: [], error: `不支持的选择器 .${classMatch[1]}` }
      }
      if (elementMatch && !elementSet.has(elementMatch[1])) {
        return { selectors: [], error: `不支持的元素选择器 ${elementMatch[1]}` }
      }

      const pseudo = classMatch ? classMatch[2] : elementMatch?.[2]
      if (pseudo && !pseudoSet.has(pseudo)) {
        return { selectors: [], error: `不支持的伪类 ${pseudo}` }
      }
    }
  }
  return { selectors: parts, error: '' }
}

function supports(property: string, value: string): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    ? CSS.supports(property, value)
    : true
}

function checkValue(property: string, raw: string): string {
  const value = raw.trim()
  if (!value) return '值是空的'
  if (value.length > MAX_VALUE_LENGTH) return '值太长了'
  if (BLOCKED_VALUE.test(value)) return '包含不允许的内容'

  if (property === 'background-image') {
    if (!/^(none|(linear|radial)-gradient\()/i.test(value)) return '背景图只允许渐变'
  }
  if (property === 'opacity') {
    const numeric = Number(value)
    if (!Number.isFinite(numeric) || numeric < 0.3 || numeric > 1) return '透明度只能写 0.3 到 1'
    return ''
  }
  if (!supports(property, value)) return `值不合法：${value}`
  return ''
}

/**
 * 解析并校验一段主题样式，成功时返回规范化后的规则。
 *
 * 不支持嵌套、@ 规则、`>` / `+` / `~` 组合器，也不允许 `!important`。
 */
export function parseThemeCss(text: string): CssResult {
  const source = stripComments(text).trim()
  if (!source) return { rules: [], error: '' }

  const rules: CssRule[] = []
  let index = 0

  while (index < source.length) {
    const open = source.indexOf('{', index)
    if (open < 0) {
      if (source.slice(index).trim()) return { rules: [], error: '样式格式不对，缺少 { }' }
      break
    }
    const selectorText = source.slice(index, open).trim()
    if (!selectorText) return { rules: [], error: '规则缺少选择器' }
    if (selectorText.startsWith('@')) return { rules: [], error: '不支持 @ 规则' }

    const close = source.indexOf('}', open + 1)
    if (close < 0) return { rules: [], error: '样式格式不对，缺少 }' }
    const body = source.slice(open + 1, close)

    const parsedSelectors = parseSelector(selectorText)
    if (parsedSelectors.error) return { rules: [], error: parsedSelectors.error }

    const declarations: Array<{ property: string; value: string }> = []
    for (const chunk of body.split(';')) {
      const line = chunk.trim()
      if (!line) continue
      const colon = line.indexOf(':')
      if (colon <= 0) return { rules: [], error: `声明格式不对：${line}` }
      const property = line.slice(0, colon).trim().toLowerCase()
      const value = line.slice(colon + 1).trim()
      if (!propertySet.has(property)) {
        return { rules: [], error: `不支持的属性 ${property}` }
      }
      const problem = checkValue(property, value)
      if (problem) return { rules: [], error: `${property} ${problem}` }
      declarations.push({ property, value })
      if (declarations.length > MAX_DECLARATIONS) {
        return { rules: [], error: '一条规则里的声明太多了' }
      }
    }
    if (declarations.length === 0) continue

    rules.push({ selectors: parsedSelectors.selectors, declarations })
    if (rules.length > MAX_RULES) return { rules: [], error: '高级样式规则太多了' }
    index = close + 1
  }

  return { rules, error: '' }
}

/** 序列化成 CSS；`scope` 会加到每个选择器前面，用来压过组件自己的样式。 */
export function serializeThemeCss(rules: CssRule[], scope = ''): string {
  return rules
    .map((rule) => {
      const selector = rule.selectors.map((item) => (scope ? `${scope} ${item}` : item)).join(', ')
      const body = rule.declarations.map((item) => `  ${item.property}: ${item.value};`).join('\n')
      return `${selector} {\n${body}\n}`
    })
    .join('\n\n')
}

/** 校验并规范化：存进主题包的是不带 scope 的规范文本。 */
export function normalizeThemeCss(text: string): { css: string; error: string } {
  const parsed = parseThemeCss(text)
  if (parsed.error) return { css: '', error: parsed.error }
  return { css: serializeThemeCss(parsed.rules), error: '' }
}

/** 给 AI 提示词用的白名单清单。 */
export function cssGuideText(): string {
  return `可用选择器（只能写 .类名，可用空格表示层级，可加 ${CSS_PSEUDOS.join(' / ')}）：
${CSS_SELECTOR_CLASSES.map((name) => `.${name}`).join(' ')}

表单控件可以直接写元素名：${CSS_ELEMENTS.join(' / ')}（例如 input, textarea::placeholder）

可用属性：
${CSS_PROPERTIES.join(' ')}`
}
