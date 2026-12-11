import fontUrl from './pixel-font.woff2?url'
import licenseText from './pixel-font.LICENSE.txt?raw'
import { registerBuiltinAsset, registerBuiltinText } from '../assets'
import { registerBuiltinFont } from '../fonts'
import type { ThemePack } from '../types'

/**
 * 像素风用的字体：Fusion Pixel 12px Proportional SC。
 *
 * 来源 https://github.com/TakWolf/fusion-pixel-font，OFL-1.1，作者 TakWolf。
 * 字体和授权文本跟包放在一起，导出主题包时会一起打回 zip。
 */
export const PIXEL_FONT_PATH = 'fonts/fusion-pixel-12px-proportional-sc.woff2'
export const PIXEL_FONT_FAMILY = 'Fusion Pixel 12px Proportional SC'
export const PIXEL_LICENSE = 'OFL-1.1 · TakWolf · Fusion Pixel 12px Proportional SC'

/** 浅色像素主题共用同一份字体和授权，导出时也要带上授权文件。 */
export function registerPixelFont(packId: string): void {
  registerBuiltinAsset(packId, PIXEL_FONT_PATH, fontUrl)
  registerBuiltinText(packId, 'LICENSE-fusion-pixel.txt', licenseText)
}

registerPixelFont('pixel')

/**
 * 固定色板：纯黑底 + 1 档暗紫面板 + 1 档描边，强调色只用黄 / 绿 / 红 / 青四种。
 * 不用渐变，明暗靠「纯色块 + 硬投影」表现，模拟调色板受限的老游戏机。
 */
const BLACK = '#000000'
const PANEL = '#14141d'
const SUNK = '#0b0b12'
const FRAME = '#6a6a99'
const SHADE = '#26263c'
const YELLOW = '#ffd23f'
const GREEN = '#5cff8f'

/**
 * 面板角落的像素括角：四段 2px 直角，用 background 的定位层画出来。
 * 比 border-radius 更像素，也不用 clip-path。
 */
function cornerBrackets(color: string): string {
  const line = `linear-gradient(${color}, ${color})`
  return [
    `${line} left top / 10px 2px no-repeat`,
    `${line} left top / 2px 10px no-repeat`,
    `${line} right top / 10px 2px no-repeat`,
    `${line} right top / 2px 10px no-repeat`
  ].join(', ')
}

const pixelCss = `
.panel, .settings-card, .tool-card {
  border-color: ${FRAME};
  background: ${cornerBrackets(FRAME)}, ${PANEL};
  box-shadow: inset 2px 2px 0 rgba(255, 255, 255, 0.08), inset -2px -2px 0 rgba(0, 0, 0, 0.6), 4px 4px 0 ${SHADE};
}

.dialog-card {
  border-color: ${FRAME};
  background: ${cornerBrackets(YELLOW)}, ${PANEL};
  box-shadow: inset 2px 2px 0 rgba(255, 255, 255, 0.08), inset -2px -2px 0 rgba(0, 0, 0, 0.6), 8px 8px 0 ${SHADE};
}

.media-dialog {
  border-color: ${FRAME};
  background: ${cornerBrackets(YELLOW)}, ${PANEL};
  box-shadow: inset 2px 2px 0 rgba(255, 255, 255, 0.08), inset -2px -2px 0 rgba(0, 0, 0, 0.6), 8px 8px 0 ${SHADE};
}

.dialog-head {
  border-bottom: 2px solid ${FRAME};
  letter-spacing: 0.08em;
}

.settings-card-title, .panel-title, .tool-title {
  letter-spacing: 0.06em;
}

.settings-card-title, .tool-title {
  color: #ffffff;
}

.btn {
  border-color: ${FRAME};
  letter-spacing: 0.04em;
  box-shadow: inset 2px 2px 0 rgba(255, 255, 255, 0.22), inset -2px -2px 0 rgba(0, 0, 0, 0.55), 3px 3px 0 ${SHADE};
}

.btn:active {
  background: ${SUNK};
  box-shadow: inset 2px 2px 0 rgba(0, 0, 0, 0.65), inset -2px -2px 0 rgba(255, 255, 255, 0.12);
}

.btn-primary {
  border-color: ${BLACK};
  color: ${BLACK};
  box-shadow: inset 2px 2px 0 rgba(255, 255, 255, 0.55), inset -2px -2px 0 rgba(122, 84, 0, 0.55), 3px 3px 0 ${SHADE};
}

.btn-primary:active {
  background: #e0b625;
  box-shadow: inset 2px 2px 0 rgba(122, 84, 0, 0.55), inset -2px -2px 0 rgba(255, 255, 255, 0.4);
}

.media-row, .bookmark-row, .media-service {
  border-color: ${FRAME};
  background: ${PANEL};
  box-shadow: 2px 2px 0 ${SHADE};
}

.media-thumb, .media-cover {
  border: 2px solid ${FRAME};
  box-shadow: 2px 2px 0 ${SHADE};
}

.segmented, .appearance-segmented, .options-bar {
  border-color: ${FRAME};
  background: ${SUNK};
  box-shadow: inset 2px 2px 0 rgba(0, 0, 0, 0.65);
}

.code-area {
  background: #05060a;
  border-color: #2f4a3a;
  color: ${GREEN};
  box-shadow: inset 2px 2px 0 rgba(0, 0, 0, 0.7);
}

.app-tabbar {
  border-top: 2px solid ${FRAME};
  box-shadow: none;
}

.app-tab {
  letter-spacing: 0.1em;
}

.app-toast {
  border: 2px solid ${YELLOW};
  border-radius: 0;
  box-shadow: 3px 3px 0 ${SHADE};
}

.tool-card-icon {
  border: 2px solid ${FRAME};
  box-shadow: 2px 2px 0 ${SHADE};
}

.tool-card-coming {
  border-style: dashed;
  background: transparent;
  box-shadow: none;
}
`

/** 像素（深）：纯黑底 + 固定色板 + 扫描线 + 硬投影 + 像素字体。 */
export const pixelPack: ThemePack = {
  schema: 1,
  id: 'pixel',
  name: '像素（深）',
  version: '1.3.0',
  author: '内置',
  description: '纯黑底、固定 8 色板、扫描线、方角像素描边与硬投影，复古街机风',
  license: PIXEL_LICENSE,
  base: 'dark',
  tokens: {
    '--bg': BLACK,
    '--surface': PANEL,
    '--surface-2': '#20202e',
    '--border': FRAME,
    '--text': '#dcdcf0',
    '--muted': '#8e8ea8',
    '--label': '#b4b4cc',
    '--primary': YELLOW,
    '--primary-soft': 'rgba(255, 210, 63, 0.16)',
    '--on-primary': BLACK,
    '--success': GREEN,
    '--danger': '#ff5a5f',
    '--success-soft': 'rgba(92, 255, 143, 0.12)',
    '--success-border': 'rgba(92, 255, 143, 0.42)',
    '--danger-soft': 'rgba(255, 90, 95, 0.14)',
    '--danger-border': 'rgba(255, 90, 95, 0.46)',
    '--focus-ring': '#38e8ff',
    '--radius-sm': '0',
    '--radius': '0',
    '--radius-lg': '0',
    '--radius-pill': '0',
    '--border-width': '2px',
    '--weight-base': '700',
    '--weight-strong': '700',
    '--line-height-scale': '1',
    '--letter-spacing': '0em',
    '--icon-stroke': '3',
    '--shadow': `4px 4px 0 ${SHADE}`,
    '--shadow-lg': `8px 8px 0 ${SHADE}`,
    '--overlay': 'rgba(0, 0, 0, 0.86)',
    '--bar-bg': PANEL,
    '--backdrop-blur': '0px',
    '--motion-scale': '0',
    '--bg-image':
      'repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.02) 0 1px, transparent 1px 4px), repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.01) 0 1px, transparent 1px 8px)',
    '--font-family': PIXEL_FONT_FAMILY,
    '--font-size': '16px'
  },
  css: pixelCss.trim(),
  fonts: [{ path: PIXEL_FONT_PATH, family: PIXEL_FONT_FAMILY, weight: 400, style: 'normal' }]
}

// 字体进全局字体表：不占 IndexedDB，别的主题也能直接引用这个名字
for (const font of pixelPack.fonts ?? []) {
  if (font.path) registerBuiltinFont('pixel', font, font.path)
}
