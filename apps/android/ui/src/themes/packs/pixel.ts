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

const INK = '#000000'
const FRAME = '#7a7ab0'

/** 像素质感：双层描边 + 内高光 + 外硬投影，按钮按下时凹进去。 */
const pixelCss = `
.panel, .settings-card, .tool-card, .dialog-card {
  border-color: ${FRAME};
  box-shadow: 4px 4px 0 ${INK}, inset 2px 2px 0 rgba(255, 255, 255, 0.1), inset -2px -2px 0 rgba(0, 0, 0, 0.45);
}

.dialog-card {
  box-shadow: 8px 8px 0 ${INK}, inset 2px 2px 0 rgba(255, 255, 255, 0.1), inset -2px -2px 0 rgba(0, 0, 0, 0.45);
}

.settings-card-title, .panel-title, .tool-title {
  text-shadow: 2px 2px 0 ${INK};
}

.btn {
  border-color: ${FRAME};
  box-shadow: 3px 3px 0 ${INK}, inset 2px 2px 0 rgba(255, 255, 255, 0.3), inset -2px -2px 0 rgba(0, 0, 0, 0.4);
}

.btn:active {
  box-shadow: inset 2px 2px 0 rgba(0, 0, 0, 0.55), inset -2px -2px 0 rgba(255, 255, 255, 0.14);
}

.btn-primary {
  border-color: ${INK};
  box-shadow: 3px 3px 0 ${INK}, inset 2px 2px 0 rgba(255, 255, 255, 0.45), inset -2px -2px 0 rgba(0, 0, 0, 0.3);
}

.media-row, .bookmark-row, .media-service {
  border-color: ${FRAME};
  box-shadow: 2px 2px 0 ${INK};
}

.media-thumb, .media-cover {
  border: 2px solid ${INK};
  box-shadow: 2px 2px 0 ${FRAME};
}

.segmented, .appearance-segmented, .options-bar {
  border-color: ${FRAME};
  box-shadow: inset 2px 2px 0 rgba(0, 0, 0, 0.4);
}

.input, .code-area {
  border-color: ${FRAME};
  box-shadow: inset 2px 2px 0 rgba(0, 0, 0, 0.4), inset -2px -2px 0 rgba(255, 255, 255, 0.06);
}

.app-tabbar {
  border-top: 2px solid ${INK};
  box-shadow: none;
}

.app-toast {
  border: 2px solid ${INK};
  border-radius: 0;
  box-shadow: 3px 3px 0 ${INK};
}

.tool-card-icon, .tool-card-body {
  border-radius: 0;
}
`

/** 像素（深）：方角、粗描边、硬边投影、像素网格底纹加像素字体。 */
export const pixelPack: ThemePack = {
  schema: 1,
  id: 'pixel',
  name: '像素（深）',
  version: '1.2.0',
  author: '内置',
  description: '深色像素底纹、方角粗描边、硬边投影和像素字体，复古掌机风',
  license: PIXEL_LICENSE,
  base: 'dark',
  tokens: {
    '--bg': '#1b1b2f',
    '--surface': '#232338',
    '--surface-2': '#2d2d47',
    '--border': FRAME,
    '--text': '#f4f4ff',
    '--muted': '#a8a8c8',
    '--label': '#cdcde6',
    '--primary': '#ffcc00',
    '--primary-soft': 'rgba(255, 204, 0, 0.18)',
    '--on-primary': '#1b1b2f',
    '--success': '#4ade80',
    '--danger': '#ff6b6b',
    '--radius-sm': '0',
    '--radius': '0',
    '--radius-lg': '0',
    '--radius-pill': '0',
    '--border-width': '2px',
    '--weight-base': '700',
    '--weight-strong': '700',
    '--line-height-scale': '0.95',
    '--letter-spacing': '0.03em',
    '--icon-stroke': '3',
    '--shadow': `4px 4px 0 ${INK}`,
    '--shadow-lg': `8px 8px 0 ${INK}`,
    '--overlay': 'rgba(8, 8, 16, 0.82)',
    '--bar-bg': '#232338',
    '--backdrop-blur': '0px',
    '--motion-scale': '0.4',
    '--focus-ring': '#ffcc00',
    '--bg-image':
      'repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.04) 0 1px, transparent 1px 12px), repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.04) 0 1px, transparent 1px 12px)',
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
