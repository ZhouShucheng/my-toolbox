/**
 * 主题变量的取值沙箱。
 *
 * 主题永远只是「一批 CSS 变量声明」，这里负责白名单、类型校验和注释剥离。
 * 高级 CSS（选择器）走 `css.ts` 的另一套沙箱，两者互不复用规则。
 */

export type TokenSpec =
  | { type: 'color' }
  | { type: 'radius' }
  | { type: 'font-size' }
  | { type: 'shadow' }
  | { type: 'gradient' }
  | { type: 'number'; min: number; max: number }
  | { type: 'enum'; values: readonly string[] }
  | { type: 'font-family' }
  | { type: 'length'; unit: 'em' | 'px'; min: number; max: number }
  | { type: 'size' }

/** `--font-family` 的内置关键字；主题包可以用自带字体名追加。 */
export const FONT_KEYWORDS = ['sans', 'serif', 'mono'] as const

/**
 * 主题允许改写的全部变量。只认白名单里的名字，
 * 值必须能通过对应的 CSS 校验或落在限定区间内。
 */
export const THEME_TOKENS: Record<string, TokenSpec> = {
  '--bg': { type: 'color' },
  '--surface': { type: 'color' },
  '--surface-2': { type: 'color' },
  '--border': { type: 'color' },
  '--text': { type: 'color' },
  '--muted': { type: 'color' },
  '--label': { type: 'color' },
  '--primary': { type: 'color' },
  '--primary-soft': { type: 'color' },
  '--on-primary': { type: 'color' },
  '--success': { type: 'color' },
  '--danger': { type: 'color' },
  '--success-soft': { type: 'color' },
  '--success-border': { type: 'color' },
  '--danger-soft': { type: 'color' },
  '--danger-border': { type: 'color' },
  '--focus-ring': { type: 'color' },
  '--overlay': { type: 'color' },
  '--bar-bg': { type: 'color' },
  '--bg-image': { type: 'gradient' },
  '--bg-size': { type: 'size' },
  '--backdrop-blur': { type: 'length', unit: 'px', min: 0, max: 24 },
  '--motion-scale': { type: 'number', min: 0, max: 1.5 },
  '--border-width': { type: 'length', unit: 'px', min: 0, max: 4 },
  '--weight-base': { type: 'number', min: 300, max: 800 },
  '--weight-strong': { type: 'number', min: 300, max: 800 },
  '--line-height-scale': { type: 'number', min: 0.85, max: 1.25 },
  '--icon-stroke': { type: 'number', min: 1, max: 3 },
  '--shadow': { type: 'shadow' },
  '--shadow-lg': { type: 'shadow' },
  '--radius-sm': { type: 'radius' },
  '--radius': { type: 'radius' },
  '--radius-lg': { type: 'radius' },
  '--radius-pill': { type: 'radius' },
  '--font-size': { type: 'font-size' },
  '--letter-spacing': { type: 'length', unit: 'em', min: -0.05, max: 0.1 },
  '--density': { type: 'number', min: 0.95, max: 1.05 },
  '--font-family': { type: 'font-family' }
}

export interface TokenDoc {
  name: string
  label: string
  hint: string
  /** 写进 AI 提示词的用途说明 */
  desc: string
  optional: boolean
}

/** 主题变量的唯一事实来源：AI 提示词和校验白名单都从这里取。 */
export const TOKEN_DOCS: TokenDoc[] = [
  {
    name: '--bg',
    label: '页面底色',
    hint: '#f5f7fa',
    desc: '页面最底层背景色，整个界面的基调',
    optional: false
  },
  {
    name: '--surface',
    label: '卡片底色',
    hint: '#ffffff',
    desc: '卡片、面板、弹窗的底色，要和 --bg 有明暗差才能看出层次',
    optional: false
  },
  {
    name: '--surface-2',
    label: '次级填充',
    hint: '#eef2f7',
    desc: '输入框、标签页轨道、选中项的填充底色',
    optional: false
  },
  {
    name: '--border',
    label: '描边 / 分隔线',
    hint: '#dfe5ee',
    desc: '所有边框、分隔线、滚动条的颜色',
    optional: false
  },
  {
    name: '--text',
    label: '主文字',
    hint: '#0b1220',
    desc: '正文和标题的主色，和 --bg 的对比度要足够高',
    optional: false
  },
  {
    name: '--muted',
    label: '次要文字',
    hint: '#5f6f84',
    desc: '说明、提示、时间等次要信息，比 --text 弱一档但仍要看得清',
    optional: false
  },
  {
    name: '--primary',
    label: '主色',
    hint: '#2f6bff',
    desc: '主按钮、链接、激活态、进度条的品牌色',
    optional: false
  },
  {
    name: '--primary-soft',
    label: '主色浅底',
    hint: 'rgba(47, 107, 255, 0.12)',
    desc: '主色的半透明底色，用于选中块和徽标，写成 rgba(主色, 0.12~0.18)',
    optional: false
  },
  {
    name: '--on-primary',
    label: '主色上的文字',
    hint: '#ffffff',
    desc: '主色按钮上的文字色，必须和 --primary 有对比',
    optional: false
  },
  {
    name: '--success',
    label: '成功色',
    hint: '#0f9f6e',
    desc: '成功提示、已连接状态的颜色',
    optional: false
  },
  {
    name: '--danger',
    label: '危险色',
    hint: '#e5484d',
    desc: '错误提示和删除类危险操作的颜色',
    optional: false
  },
  {
    name: '--radius',
    label: '卡片圆角',
    hint: '12px',
    desc: '普通卡片和面板的圆角，常用 10~16px',
    optional: false
  },
  {
    name: '--font-size',
    label: '基准字号',
    hint: '16px',
    desc: '全站基准字号，其它字号都由它按比例派生；只能写固定 px（14~18px）',
    optional: false
  },
  {
    name: '--label',
    label: '第三级文字',
    hint: '#3b4757',
    desc: '比 --muted 再弱一档的标签文字，不写就由 --text 和 --muted 自动混出来',
    optional: true
  },
  {
    name: '--success-soft',
    label: '成功提示底色',
    hint: 'rgba(15, 159, 110, 0.12)',
    desc: '成功提示条的背景色，一般用 --success 的低透明度版本',
    optional: true
  },
  {
    name: '--success-border',
    label: '成功提示描边',
    hint: 'rgba(15, 159, 110, 0.35)',
    desc: '成功提示条的描边色',
    optional: true
  },
  {
    name: '--danger-soft',
    label: '错误提示底色',
    hint: 'rgba(229, 72, 77, 0.12)',
    desc: '错误提示条的背景色',
    optional: true
  },
  {
    name: '--danger-border',
    label: '错误提示描边',
    hint: 'rgba(229, 72, 77, 0.35)',
    desc: '错误提示条的描边色',
    optional: true
  },
  {
    name: '--focus-ring',
    label: '焦点圈',
    hint: '#2f6bff',
    desc: '键盘和触控聚焦时的外圈颜色，一般等于 --primary',
    optional: true
  },
  {
    name: '--overlay',
    label: '弹层遮罩',
    hint: 'rgba(2, 6, 23, 0.58)',
    desc: '弹窗背后压暗屏幕的遮罩，rgba 值；浅色主题 0.4~0.6，深色主题 0.6~0.8',
    optional: true
  },
  {
    name: '--bar-bg',
    label: '导航栏底色',
    hint: '#ffffff',
    desc: '底部导航栏的背景色，默认跟 --surface 一致；想做毛玻璃就写成半透明色',
    optional: true
  },
  {
    name: '--bg-image',
    label: '页面背景渐变',
    hint: 'linear-gradient(180deg, #eef2f7 0%, #f5f7fa 100%)',
    desc: '铺在页面底色之上的图案，只接受 linear / radial / conic 渐变（可加 repeating-），最多 4 层用逗号分隔；repeating-linear-gradient 铺网格线、扫描线，conic-gradient 配 --bg-size 铺像素棋盘格；不需要就删掉这一行',
    optional: true
  },
  {
    name: '--bg-size',
    label: '背景图案尺寸',
    hint: 'auto',
    desc: '背景图案的平铺尺寸，2 到 2048px，可写一个或两个值；配 conic-gradient 时写 16px 16px 就是 8px 方格，不写就是 auto',
    optional: true
  },
  {
    name: '--backdrop-blur',
    label: '毛玻璃',
    hint: '12px',
    desc: '弹层遮罩、吸顶条和底部导航的毛玻璃强度，默认 12px；写 0 关闭，常用 8~16px',
    optional: true
  },
  {
    name: '--shadow',
    label: '卡片阴影',
    hint: '0 1px 2px rgba(15, 23, 42, 0.04)',
    desc: '卡片和面板的投影，想要扁平风就写 none',
    optional: true
  },
  {
    name: '--shadow-lg',
    label: '弹窗阴影',
    hint: '0 20px 60px rgba(2, 6, 23, 0.24)',
    desc: '弹窗和底部弹层的投影，比 --shadow 更重',
    optional: true
  },
  {
    name: '--radius-sm',
    label: '按钮圆角',
    hint: '10px',
    desc: '按钮、输入框、小标签的圆角，常用 8~12px',
    optional: true
  },
  {
    name: '--radius-lg',
    label: '大卡片圆角',
    hint: '16px',
    desc: '大卡片、弹窗、底部弹层的圆角，一般比 --radius 大 2~6px',
    optional: true
  },
  {
    name: '--radius-pill',
    label: '胶囊圆角',
    hint: '999px',
    desc: '胶囊标签和分段控件的圆角；999px 是胶囊，写小值就变方',
    optional: true
  },
  {
    name: '--border-width',
    label: '描边粗细',
    hint: '1px',
    desc: '所有边框和分隔线的粗细，0~4px；像素风常用 2px',
    optional: true
  },
  {
    name: '--weight-base',
    label: '正文字重',
    hint: '500',
    desc: '正文、按钮、列表的字重，300~800',
    optional: true
  },
  {
    name: '--weight-strong',
    label: '强调字重',
    hint: '600',
    desc: '标题和强调文字的字重，300~800',
    optional: true
  },
  {
    name: '--line-height-scale',
    label: '行高倍数',
    hint: '1',
    desc: '所有行高的缩放倍数，0.85~1.25；小于 1 更紧凑',
    optional: true
  },
  {
    name: '--icon-stroke',
    label: '图标线宽',
    hint: '2',
    desc: '所有图标线条的粗细，1~3，越大越厚重',
    optional: true
  },
  {
    name: '--motion-scale',
    label: '动效倍数',
    hint: '1',
    desc: '过渡和入场动画的时长倍数，0~1.5；0 等于关掉动画，1 是默认',
    optional: true
  },
  {
    name: '--letter-spacing',
    label: '标题字距',
    hint: '-0.035em',
    desc: '页面大标题的字距，只能写 -0.05em 到 0.1em',
    optional: true
  },
  {
    name: '--density',
    label: '间距密度',
    hint: '1',
    desc: '所有内边距、外边距、间隙的缩放倍数，只能写 0.95 到 1.05，1 是默认',
    optional: true
  },
  {
    name: '--font-family',
    label: '字体',
    hint: 'sans',
    desc: '正文字体，写 sans、serif、mono，或当前主题包自带的字体名；不写就是系统默认',
    optional: true
  }
]

/** 生成带行尾注释的完整模板，供 AI 提示词使用。 */
export function themeTemplateText(families: readonly string[] = []): string {
  return TOKEN_DOCS.map((doc) => {
    const extra =
      doc.name === '--font-family' && families.length
        ? `，也可以写主题包声明的 ${families.join(' / ')}`
        : ''
    return `${doc.name}: ${doc.hint}; /* ${doc.optional ? '可选' : '必填'}：${doc.desc}${extra} */`
  }).join('\n')
}

/** Chromium 会把计算后的颜色序列化成 color(srgb ...)，转回可读的 rgb()。 */
function readableColor(value: string): string {
  const match = value.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/)
  if (!match) return value
  const toByte = (part: string) => Math.round(Number(part) * 255)
  const rgb = `${toByte(match[1])}, ${toByte(match[2])}, ${toByte(match[3])}`
  const alpha = match[4] === undefined ? 1 : Number(match[4])
  return alpha >= 1 ? `rgb(${rgb})` : `rgba(${rgb}, ${alpha})`
}

/** `.12` / `-.035em` 补回前导零，读起来更像手写的主题。 */
function padNumbers(value: string): string {
  return value.replace(/(^|[\s,(])(-?)\.(?=\d)/g, '$1$20.')
}

/** 读取当前生效的主题，拼出一份包含全部变量的主题文本。 */
export function currentThemeTokens(): string {
  const fallback = TOKEN_DOCS.map((doc) => `${doc.name}: ${doc.hint};`).join('\n')
  if (typeof document === 'undefined' || !document.body) return fallback
  try {
    const styles = getComputedStyle(document.documentElement)
    const probe = document.createElement('div')
    probe.style.cssText = 'position:absolute;width:0;height:0;opacity:0;pointer-events:none'
    document.body.appendChild(probe)
    try {
      const lines = TOKEN_DOCS.map((doc) => {
        const raw = styles.getPropertyValue(doc.name).trim()
        let value = raw || doc.hint
        // 默认值是 var() / color-mix() 派生的，换成算好的具体颜色才符合主题语法。
        if (THEME_TOKENS[doc.name]?.type === 'color' && /var\(|color-mix\(/i.test(value)) {
          probe.style.color = `var(${doc.name})`
          const resolved = getComputedStyle(probe).color
          if (resolved) value = readableColor(resolved)
        }
        return `${doc.name}: ${padNumbers(value)};`
      })
      return lines.join('\n')
    } finally {
      probe.remove()
    }
  } catch {
    return fallback
  }
}

function supports(property: string, value: string): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    ? CSS.supports(property, value)
    : true
}

const BLOCKED_VALUE =
  /[{}<>]|@import|url\s*\(|var\s*\(|expression|javascript:|behavior:|-moz-binding/i

/** 一个背景最多叠几层渐变。 */
const MAX_GRADIENT_LAYERS = 4

/** 按顶层逗号切开多层渐变，rgba() 里的逗号不算分隔符。 */
function splitGradientLayers(value: string): string[] {
  const layers: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (char === '(') depth += 1
    else if (char === ')') depth -= 1
    else if (char === ',' && depth === 0) {
      layers.push(value.slice(start, index).trim())
      start = index + 1
    }
  }
  layers.push(value.slice(start).trim())
  return layers.filter(Boolean)
}

export function isValueAllowed(
  spec: TokenSpec,
  value: string,
  families: readonly string[] = []
): boolean {
  switch (spec.type) {
    case 'color':
      return supports('color', value)
    case 'radius':
      return supports('border-radius', value)
    case 'font-size':
      // 视口单位和百分比会把布局撑坏，只接受固定字号。
      return supports('font-size', value) && !/%|v(w|h|i|min|max)/i.test(value)
    case 'shadow':
      return supports('box-shadow', value)
    case 'gradient': {
      // none 表示「不铺渐变」，新建主题预填当前主题时就是它。
      if (value.toLowerCase() === 'none') return true
      // 只放行渐变，避免 url() / image-set() / element() 绕过取值沙箱。
      // repeating- 用来铺网格 / 扫描线，是最省事的像素质感来源。
      const layers = splitGradientLayers(value)
      if (layers.length === 0 || layers.length > MAX_GRADIENT_LAYERS) return false
      const safe = layers.every(
        (layer) =>
          /^(repeating-)?(linear|radial|conic)-gradient\(/i.test(layer) &&
          !/url\s*\(|image-set|element\s*\(/i.test(layer)
      )
      return safe && supports('background-image', value)
    }
    case 'number': {
      if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) return false
      const numeric = Number(value)
      return numeric >= spec.min && numeric <= spec.max
    }
    case 'enum':
      return spec.values.includes(value)
    case 'size': {
      if (value.toLowerCase() === 'auto') return true
      const parts = value.trim().split(/\s+/)
      if (parts.length < 1 || parts.length > 2) return false
      const ok = parts.every((part) => {
        const match = part.match(/^(\d+(?:\.\d+)?)px$/)
        if (!match) return false
        const numeric = Number(match[1])
        return numeric >= 2 && numeric <= 2048
      })
      return ok && supports('background-size', value)
    }
    case 'font-family':
      return (
        (FONT_KEYWORDS as readonly string[]).includes(value) ||
        families.some((family) => family.toLowerCase() === value.toLowerCase())
      )
    case 'length': {
      const match = value.match(/^(-?(?:\d+(?:\.\d+)?|\.\d+))(em|px)$/)
      if (!match || match[2] !== spec.unit) return false
      const numeric = Number(match[1])
      return numeric >= spec.min && numeric <= spec.max
    }
  }
}

export function describeSpec(spec: TokenSpec): string {
  switch (spec.type) {
    case 'color':
      return '颜色值'
    case 'radius':
      return '圆角值'
    case 'font-size':
      return '固定字号，如 16px'
    case 'shadow':
      return '阴影值，如 0 1px 2px rgba(0, 0, 0, 0.1)'
    case 'gradient':
      return `linear-gradient / radial-gradient / conic-gradient（可加 repeating-）开的渐变（最多 ${MAX_GRADIENT_LAYERS} 层，逗号分隔），或者 none`
    case 'number':
      return `${spec.min} 到 ${spec.max} 之间的数字`
    case 'enum':
      return `只能是 ${spec.values.join(' / ')}`
    case 'font-family':
      return `只能是 ${FONT_KEYWORDS.join(' / ')}`
    case 'length':
      return `${spec.min} 到 ${spec.max}${spec.unit}`
    case 'size':
      return '背景尺寸，如 16px 16px（2 到 2048px），或者 auto'
  }
}

export interface ParsedThemeText {
  /** 变量名带 `--` 前缀，值不含尾部分号 */
  tokens: Record<string, string>
  name: string
  error: string
}

export interface ParseOptions {
  /** 主题包自带字体名，`--font-family` 可以直接引用 */
  families?: readonly string[]
}

/** 只接受 `--变量: 值;`，避免用户把选择器或脚本注入页面。 */
export function parseThemeText(text: string, options: ParseOptions = {}): ParsedThemeText {
  const lines = text.split(/\r?\n/)
  const tokens: Record<string, string> = {}
  const families = options.families ?? []
  let inComment = false

  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index]

    // 注释可以写在行尾，也可以单独成行，校验前先剥掉。
    if (inComment) {
      const end = line.indexOf('*/')
      if (end < 0) continue
      line = line.slice(end + 2)
      inComment = false
    }
    line = line.replace(/\/\*[\s\S]*?\*\//g, '')
    const open = line.indexOf('/*')
    if (open >= 0) {
      line = line.slice(0, open)
      inComment = true
    }
    line = line.trim()
    if (!line) continue

    const match = line.match(/^(--[\w-]+)\s*:\s*(.+?)\s*;?$/)
    if (!match) {
      return { tokens: {}, name: '', error: `第 ${index + 1} 行格式不对，应为 --变量: 值;` }
    }

    const name = match[1]
    const value = match[2].trim()
    const spec = THEME_TOKENS[name]
    if (!spec) {
      return { tokens: {}, name: '', error: `第 ${index + 1} 行不支持变量 ${name}` }
    }
    if (BLOCKED_VALUE.test(value)) {
      return { tokens: {}, name: '', error: `第 ${index + 1} 行包含不允许的内容` }
    }
    if (!isValueAllowed(spec, value, families)) {
      return {
        tokens: {},
        name: '',
        error: `第 ${index + 1} 行的值不合法，应为${describeSpec(spec)}`
      }
    }

    tokens[name] = value
  }

  return { tokens, name: themeNameFromTokens(text), error: '' }
}

export function tokensToCss(tokens: Record<string, string>): string {
  return Object.entries(tokens)
    .map(([name, value]) => `${name}: ${value};`)
    .join('\n')
}

export function themeNameFromTokens(text: string): string {
  const match = text.match(/\/\*\s*(?:主题名称|主题名|theme\s*name)\s*[:：]\s*([^*\n]+?)\s*\*\//i)
  return match ? match[1].trim().slice(0, 40) : ''
}

/** 从变量里估一个明暗，供没有 DOM 的迁移路径使用。 */
export function schemeFromTokens(tokens: Record<string, string>): 'light' | 'dark' | null {
  const value = (tokens['--bg'] ?? '').trim().toLowerCase()
  let rgb: [number, number, number] | null = null
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)
  if (hex) {
    const raw = hex[1]
    rgb =
      raw.length === 3
        ? [
            Number.parseInt(raw[0] + raw[0], 16),
            Number.parseInt(raw[1] + raw[1], 16),
            Number.parseInt(raw[2] + raw[2], 16)
          ]
        : [
            Number.parseInt(raw.slice(0, 2), 16),
            Number.parseInt(raw.slice(2, 4), 16),
            Number.parseInt(raw.slice(4, 6), 16)
          ]
  }
  if (!rgb) {
    const fn = value.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/)
    if (fn) rgb = [Number(fn[1]), Number(fn[2]), Number(fn[3])]
  }
  if (!rgb) return null
  const luminance = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255
  return luminance < 0.45 ? 'dark' : 'light'
}
