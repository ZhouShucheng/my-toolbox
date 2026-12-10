import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

export type ThemeMode = 'system' | 'light' | 'dark' | 'custom' | 'preset'

export interface CustomTheme {
  id: string
  name: string
  tokens: string
  updatedAt: number
}

export interface BuiltinPreset {
  id: string
  name: string
  tokens: string
}

export const BUILTIN_PRESETS: BuiltinPreset[] = [
  {
    id: 'warm',
    name: '暖砂纸',
    tokens: [
      '--bg: #f7f3ea;',
      '--surface: #fffdf8;',
      '--surface-2: #f1eadf;',
      '--border: #e3d8c8;',
      '--text: #241f19;',
      '--muted: #7d6e5d;',
      '--primary: #b45309;',
      '--primary-soft: rgba(180, 83, 9, 0.12);',
      '--on-primary: #ffffff;',
      '--success: #2f7d5c;',
      '--danger: #b91c1c;',
      '--radius-sm: 12px;',
      '--radius: 16px;',
      '--radius-lg: 20px;',
      '--shadow: 0 1px 2px rgba(120, 90, 40, 0.07);',
      '--shadow-lg: 0 24px 60px rgba(80, 60, 30, 0.24);',
      '--overlay: rgba(60, 45, 25, 0.45);',
      '--font-size: 16px;'
    ].join('\n')
  },
  {
    id: 'lime',
    name: '青柠夜',
    tokens: [
      '--bg: #07120f;',
      '--surface: #0d1a16;',
      '--surface-2: #12231d;',
      '--border: #1f3a30;',
      '--text: #e7f5ee;',
      '--muted: #93b3a5;',
      '--primary: #4ade80;',
      '--primary-soft: rgba(74, 222, 128, 0.14);',
      '--on-primary: #052e16;',
      '--success: #34d399;',
      '--danger: #fb7185;',
      '--radius-sm: 12px;',
      '--radius: 14px;',
      '--radius-lg: 18px;',
      '--shadow: 0 1px 2px rgba(0, 0, 0, 0.45);',
      '--shadow-lg: 0 24px 60px rgba(0, 0, 0, 0.6);',
      '--overlay: rgba(2, 6, 23, 0.6);',
      '--font-size: 16px;'
    ].join('\n')
  },
  {
    id: 'pixel',
    name: '像素',
    tokens: [
      '--bg: #1b1b2f;',
      '--surface: #232338;',
      '--surface-2: #2d2d47;',
      '--border: #6a6a99;',
      '--text: #f4f4ff;',
      '--muted: #a8a8c8;',
      '--label: #cdcde6;',
      '--primary: #ffcc00;',
      '--primary-soft: rgba(255, 204, 0, 0.18);',
      '--on-primary: #1b1b2f;',
      '--success: #4ade80;',
      '--danger: #ff6b6b;',
      '--radius-sm: 0;',
      '--radius: 0;',
      '--radius-lg: 0;',
      '--radius-pill: 0;',
      '--border-width: 2px;',
      '--weight-base: 700;',
      '--weight-strong: 700;',
      '--line-height-scale: 0.95;',
      '--icon-stroke: 3;',
      '--shadow: 4px 4px 0 #000000;',
      '--shadow-lg: 8px 8px 0 #000000;',
      '--overlay: rgba(8, 8, 16, 0.82);',
      '--bar-bg: #232338;',
      '--backdrop-blur: 0px;',
      '--motion-scale: 0.4;',
      '--focus-ring: #ffcc00;',
      '--font-family: mono;',
      '--font-size: 16px;'
    ].join('\n')
  }
]

const STORAGE_KEY = 'toolbox:appearance'
const STYLE_ID = 'toolbox-custom-theme'

type TokenSpec =
  | { type: 'color' }
  | { type: 'radius' }
  | { type: 'font-size' }
  | { type: 'shadow' }
  | { type: 'gradient' }
  | { type: 'number'; min: number; max: number }
  | { type: 'enum'; values: readonly string[] }
  | { type: 'length'; unit: 'em' | 'px'; min: number; max: number }

/**
 * 自定义主题允许改写的全部变量。只认白名单里的名字，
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
  '--font-family': { type: 'enum', values: ['sans', 'serif', 'mono'] }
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
    desc: '铺在页面底色之上的渐变，只接受 linear-gradient / radial-gradient，最多 4 个色标；不需要就删掉这一行',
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
    desc: '正文字体，只能写 sans、serif、mono 三者之一',
    optional: true
  }
]

/** 生成带行尾注释的完整模板，供 AI 提示词使用。 */
export function themeTemplateText(): string {
  return TOKEN_DOCS.map(
    (doc) => `${doc.name}: ${doc.hint}; /* ${doc.optional ? '可选' : '必填'}：${doc.desc} */`
  ).join('\n')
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

interface StoredAppearance {
  mode?: ThemeMode
  activeCustomId?: string
  customThemes?: CustomTheme[]
  presetId?: string
  quickButton?: boolean
  /** 旧版兼容字段 */
  useCustom?: boolean
  customLight?: string
  customDark?: string
}

function normalizeMode(value: unknown): ThemeMode {
  return value === 'light' || value === 'dark' || value === 'custom' || value === 'preset'
    ? value
    : 'system'
}

function normalizePresetId(value: unknown): string {
  if (value === 'midnight') return 'lime'
  return typeof value === 'string' && BUILTIN_PRESETS.some((preset) => preset.id === value)
    ? value
    : BUILTIN_PRESETS[0].id
}

function normalizeThemes(value: unknown): CustomTheme[] {
  if (!Array.isArray(value)) return []
  const themes: CustomTheme[] = []
  const names = new Set<string>()
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const raw = item as Partial<CustomTheme>
    if (typeof raw.id !== 'string' || typeof raw.tokens !== 'string') continue

    const base = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '未命名主题'
    let name = base
    let index = 2
    while (names.has(name.toLowerCase())) {
      name = `${base} ${index}`
      index += 1
    }
    names.add(name.toLowerCase())

    themes.push({
      id: raw.id,
      name,
      tokens: raw.tokens,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now()
    })
  }
  return themes
}

export function themeNameFromTokens(text: string): string {
  const match = text.match(/\/\*\s*(?:主题名称|主题名|theme\s*name)\s*[:：]\s*([^*\n]+?)\s*\*\//i)
  return match ? match[1].trim().slice(0, 40) : ''
}

function readStored(): StoredAppearance {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as StoredAppearance
    const customThemes = normalizeThemes(parsed.customThemes)

    // 旧版是“覆盖层”结构，迁移成一套独立自定义主题。
    if (customThemes.length === 0) {
      const legacyLight = typeof parsed.customLight === 'string' ? parsed.customLight : ''
      const legacyDark = typeof parsed.customDark === 'string' ? parsed.customDark : ''
      const legacyTokens =
        parsed.mode === 'dark' ? legacyDark || legacyLight : legacyLight || legacyDark
      if (legacyTokens.trim()) {
        customThemes.push({
          id: 'custom-legacy',
          name: '我的主题',
          tokens: legacyTokens,
          updatedAt: Date.now()
        })
      }
    }

    let activeCustomId =
      typeof parsed.activeCustomId === 'string'
        ? parsed.activeCustomId
        : (customThemes[0]?.id ?? '')
    if (!customThemes.some((theme) => theme.id === activeCustomId)) {
      activeCustomId = customThemes[0]?.id ?? ''
    }

    let mode = normalizeMode(parsed.mode)
    if (parsed.useCustom === true && customThemes.length > 0) mode = 'custom'
    if (mode === 'custom' && !activeCustomId && customThemes.length > 0) {
      activeCustomId = customThemes[0].id
    }
    if (mode === 'custom' && !activeCustomId) mode = 'system'

    return {
      mode,
      activeCustomId,
      customThemes,
      presetId: normalizePresetId(parsed.presetId),
      quickButton: parsed.quickButton !== false
    }
  } catch {
    return {}
  }
}

function supports(property: string, value: string): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    ? CSS.supports(property, value)
    : true
}

const BLOCKED_VALUE =
  /[{}<>]|@import|url\s*\(|var\s*\(|expression|javascript:|behavior:|-moz-binding/i

const FONT_STACKS: Record<string, string> = {
  sans: "system-ui, -apple-system, 'Segoe UI', Roboto, 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Microsoft YaHei', sans-serif",
  serif: "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', STSong, 'SimSun', serif",
  mono: 'var(--mono)'
}

function isValueAllowed(spec: TokenSpec, value: string): boolean {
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
    case 'gradient':
      // 只放行渐变，避免 url() / image-set() / element() 绕过取值沙箱。
      return (
        /^(linear|radial)-gradient\(/i.test(value) &&
        !/url\s*\(|image-set|element\s*\(/i.test(value) &&
        supports('background-image', value)
      )
    case 'number': {
      if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) return false
      const numeric = Number(value)
      return numeric >= spec.min && numeric <= spec.max
    }
    case 'enum':
      return spec.values.includes(value)
    case 'length': {
      const match = value.match(/^(-?(?:\d+(?:\.\d+)?|\.\d+))(em|px)$/)
      if (!match || match[2] !== spec.unit) return false
      const numeric = Number(match[1])
      return numeric >= spec.min && numeric <= spec.max
    }
  }
}

function describeSpec(spec: TokenSpec): string {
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
      return 'linear-gradient 或 radial-gradient 开的渐变'
    case 'number':
      return `${spec.min} 到 ${spec.max} 之间的数字`
    case 'enum':
      return `只能是 ${spec.values.join(' / ')}`
    case 'length':
      return `${spec.min} 到 ${spec.max}${spec.unit}`
  }
}

/** 把 --font-family 的关键字展开成真实字体栈，关键字本身不直接进 CSS。 */
function expandTokens(css: string): string {
  const family = /--font-family:\s*([a-z-]+)\s*;/.exec(css)?.[1]
  const stack = family ? FONT_STACKS[family] : ''
  return stack ? `${css}\n--font-ui: ${stack};` : css
}

/** 只接受 `--变量: 值;`，避免用户把选择器或脚本注入页面。 */
export function sanitizeThemeTokens(text: string): { css: string; error: string } {
  const lines = text.split(/\r?\n/)
  const declarations: string[] = []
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
      return { css: '', error: `第 ${index + 1} 行格式不对，应为 --变量: 值;` }
    }

    const name = match[1]
    const value = match[2].trim()
    const spec = THEME_TOKENS[name]
    if (!spec) {
      return { css: '', error: `第 ${index + 1} 行不支持变量 ${name}` }
    }

    if (BLOCKED_VALUE.test(value)) {
      return { css: '', error: `第 ${index + 1} 行包含不允许的内容` }
    }

    if (!isValueAllowed(spec, value)) {
      return { css: '', error: `第 ${index + 1} 行的值不合法，应为${describeSpec(spec)}` }
    }

    declarations.push(`${name}: ${value};`)
  }

  return { css: declarations.join('\n'), error: '' }
}

let schemeProbe: HTMLDivElement | null = null

/** 自定义主题和预设没有 color-scheme，按背景亮度补一个，原生控件才不会串色。 */
function detectScheme(): 'light' | 'dark' {
  if (typeof document === 'undefined' || !document.body) return 'light'
  try {
    if (!schemeProbe) {
      schemeProbe = document.createElement('div')
      schemeProbe.setAttribute('aria-hidden', 'true')
      schemeProbe.style.cssText =
        'position:fixed;top:-1px;left:-1px;width:1px;height:1px;opacity:0;pointer-events:none'
      document.body.appendChild(schemeProbe)
    }
    schemeProbe.style.backgroundColor = 'var(--bg)'
    const resolved = getComputedStyle(schemeProbe).backgroundColor
    const match = resolved.match(
      /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?/
    )
    if (!match) return 'light'
    if (match[4] !== undefined && Number(match[4]) === 0) return 'light'
    const luminance =
      (0.2126 * Number(match[1]) + 0.7152 * Number(match[2]) + 0.0722 * Number(match[3])) / 255
    return luminance < 0.45 ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export const useAppearanceStore = defineStore('appearance', () => {
  const initial = readStored()
  const mode = ref<ThemeMode>(normalizeMode(initial.mode))
  const customThemes = ref<CustomTheme[]>(initial.customThemes ?? [])
  const activeCustomId = ref(initial.activeCustomId ?? '')
  const presetId = ref(normalizePresetId(initial.presetId))
  const quickButton = ref(initial.quickButton !== false)
  const systemDark = ref(false)
  const previewTokens = ref<string | null>(null)
  let initialized = false

  const activeCustomTheme = computed(
    () => customThemes.value.find((theme) => theme.id === activeCustomId.value) ?? null
  )

  const resolvedTheme = computed<'light' | 'dark' | 'custom' | 'preset'>(() => {
    if (mode.value === 'custom') return 'custom'
    if (mode.value === 'preset') return 'preset'
    return mode.value === 'system' ? (systemDark.value ? 'dark' : 'light') : mode.value
  })

  function persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          mode: mode.value,
          activeCustomId: activeCustomId.value,
          customThemes: customThemes.value,
          presetId: presetId.value,
          quickButton: quickButton.value
        })
      )
    } catch {
      /* 隐私模式 / 容量满时只保留本次会话 */
    }
  }

  function ensureStyle(): HTMLStyleElement | null {
    if (typeof document === 'undefined') return null
    let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null
    if (!style) {
      style = document.createElement('style')
      style.id = STYLE_ID
      document.head.appendChild(style)
    }
    return style
  }

  function apply() {
    if (typeof document === 'undefined') return
    const style = ensureStyle()
    if (!style) return
    const root = document.documentElement

    let theme: string = resolvedTheme.value
    let css = ''

    if (previewTokens.value !== null) {
      const preview = sanitizeThemeTokens(previewTokens.value)
      if (!preview.error) {
        theme = 'preview'
        css = expandTokens(preview.css)
      }
    }

    if (!css) {
      if (mode.value === 'preset') {
        const preset = BUILTIN_PRESETS.find((item) => item.id === presetId.value)
        theme = 'preset'
        css = preset ? expandTokens(preset.tokens) : ''
      } else if (mode.value === 'custom' && activeCustomTheme.value) {
        theme = 'custom'
        const result = sanitizeThemeTokens(activeCustomTheme.value.tokens)
        css = result.error ? '' : expandTokens(result.css)
      }
    }

    root.dataset.theme = theme
    style.textContent = css ? `:root[data-theme='${theme}'] {\n${css}\n}` : ''

    if (theme === 'custom' || theme === 'preset' || theme === 'preview') {
      root.style.colorScheme = detectScheme()
    } else {
      root.style.removeProperty('color-scheme')
    }
  }

  function init() {
    if (initialized) return
    initialized = true
    try {
      const query = window.matchMedia('(prefers-color-scheme: dark)')
      systemDark.value = query.matches
      query.addEventListener('change', (event) => {
        systemDark.value = event.matches
        apply()
      })
    } catch {
      systemDark.value = false
    }
    apply()
  }

  function setMode(next: ThemeMode) {
    if (next === 'custom' && !activeCustomTheme.value) return
    mode.value = normalizeMode(next)
    persist()
    apply()
  }

  function setPreset(id: string) {
    if (!BUILTIN_PRESETS.some((preset) => preset.id === id)) return
    presetId.value = id
    mode.value = 'preset'
    persist()
    apply()
  }

  function setQuickButton(next: boolean) {
    quickButton.value = next
    persist()
  }

  function setPreview(tokens: string) {
    previewTokens.value = tokens
    apply()
  }

  function clearPreview() {
    if (previewTokens.value === null) return
    previewTokens.value = null
    apply()
  }

  function selectCustomTheme(id: string) {
    const theme = customThemes.value.find((item) => item.id === id)
    if (!theme) return
    activeCustomId.value = theme.id
    mode.value = 'custom'
    persist()
    apply()
  }

  /** 名称不区分大小写去重；重名自动加序号，不再允许两个相同主题名。 */
  function uniqueThemeName(base: string, excludeId?: string): string {
    const clean = base.trim().slice(0, 40) || 'AI 生成'
    const used = new Set(
      customThemes.value
        .filter((theme) => theme.id !== excludeId)
        .map((theme) => theme.name.toLowerCase())
    )
    let name = clean
    let index = 2
    while (used.has(name.toLowerCase())) {
      name = `${clean} ${index}`
      index += 1
    }
    return name
  }

  function createCustomTheme(tokens: string): string {
    const result = sanitizeThemeTokens(tokens)
    if (result.error) return result.error

    const theme: CustomTheme = {
      id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: uniqueThemeName(themeNameFromTokens(tokens) || 'AI 生成'),
      tokens,
      updatedAt: Date.now()
    }
    customThemes.value = [...customThemes.value, theme]
    activeCustomId.value = theme.id
    mode.value = 'custom'
    persist()
    apply()
    return ''
  }

  function updateCustomTheme(id: string, tokens: string): string {
    const result = sanitizeThemeTokens(tokens)
    if (result.error) return result.error

    const index = customThemes.value.findIndex((theme) => theme.id === id)
    if (index < 0) return '主题不存在'

    const current = customThemes.value[index]
    const parsedName = themeNameFromTokens(tokens)
    const next = [...customThemes.value]
    next[index] = {
      ...current,
      name: uniqueThemeName(parsedName || current.name, id),
      tokens,
      updatedAt: Date.now()
    }
    customThemes.value = next
    persist()
    apply()
    return ''
  }

  function deleteCustomTheme(id: string) {
    customThemes.value = customThemes.value.filter((theme) => theme.id !== id)
    if (activeCustomId.value === id) {
      activeCustomId.value = customThemes.value[0]?.id ?? ''
    }
    if (mode.value === 'custom' && !activeCustomId.value) mode.value = 'system'
    persist()
    apply()
  }

  function exportThemes(): string {
    return JSON.stringify(
      {
        version: 1,
        type: 'toolbox-theme',
        themes: customThemes.value.map((theme) => ({
          name: theme.name,
          tokens: theme.tokens
        }))
      },
      null,
      2
    )
  }

  function importThemes(json: string): { added: number; error: string } {
    let parsed: unknown
    try {
      parsed = JSON.parse(json)
    } catch {
      return { added: 0, error: 'JSON 格式不正确' }
    }

    if (!parsed || typeof parsed !== 'object') {
      return { added: 0, error: 'JSON 内容不是主题文件' }
    }
    const data = parsed as { version?: unknown; type?: unknown; themes?: unknown }
    if (data.type !== 'toolbox-theme' || !Array.isArray(data.themes)) {
      return { added: 0, error: '不是有效的主题文件' }
    }

    const imported: CustomTheme[] = []
    const usedNames = new Set(customThemes.value.map((theme) => theme.name.toLowerCase()))

    function importedName(base: string): string {
      let name = base.trim().slice(0, 40) || 'AI 生成'
      let suffix = 2
      while (usedNames.has(name.toLowerCase())) {
        name = `${base.trim().slice(0, 40) || 'AI 生成'} ${suffix}`
        suffix += 1
      }
      usedNames.add(name.toLowerCase())
      return name
    }

    for (let index = 0; index < data.themes.length; index += 1) {
      const item = data.themes[index]
      if (!item || typeof item !== 'object') {
        return { added: 0, error: `第 ${index + 1} 套主题格式不正确` }
      }
      const raw = item as { name?: unknown; tokens?: unknown }
      if (typeof raw.tokens !== 'string') {
        return { added: 0, error: `第 ${index + 1} 套主题缺少 tokens` }
      }
      const result = sanitizeThemeTokens(raw.tokens)
      if (result.error) {
        return { added: 0, error: `第 ${index + 1} 套主题：${result.error}` }
      }

      const nameSource =
        (typeof raw.name === 'string' && raw.name.trim()) ||
        themeNameFromTokens(raw.tokens) ||
        'AI 生成'
      imported.push({
        id: `custom-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 7)}`,
        name: importedName(nameSource),
        tokens: raw.tokens,
        updatedAt: Date.now()
      })
    }

    if (imported.length === 0) {
      return { added: 0, error: '文件里没有主题' }
    }

    customThemes.value = [...customThemes.value, ...imported]
    persist()
    apply()
    return { added: imported.length, error: '' }
  }

  return {
    mode,
    customThemes,
    activeCustomId,
    activeCustomTheme,
    presets: BUILTIN_PRESETS,
    presetId,
    resolvedTheme,
    quickButton,
    init,
    setMode,
    setPreset,
    setQuickButton,
    setPreview,
    clearPreview,
    exportThemes,
    importThemes,
    selectCustomTheme,
    createCustomTheme,
    updateCustomTheme,
    deleteCustomTheme
  }
})
