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
const FONT_PATH = 'fonts/fusion-pixel-12px-proportional-sc.woff2'
const FONT_FAMILY = 'Fusion Pixel 12px Proportional SC'

registerBuiltinAsset('pixel', FONT_PATH, fontUrl)
registerBuiltinText('pixel', 'LICENSE-fusion-pixel.txt', licenseText)

/** 像素：方角、粗描边、硬边投影、像素字体。 */
export const pixelPack: ThemePack = {
  schema: 1,
  id: 'pixel',
  name: '像素',
  version: '1.1.0',
  author: '内置',
  description: '方角、粗描边、硬边投影加像素字体，复古掌机风',
  license: 'OFL-1.1 · TakWolf · Fusion Pixel 12px Proportional SC',
  base: 'dark',
  tokens: {
    '--bg': '#1b1b2f',
    '--surface': '#232338',
    '--surface-2': '#2d2d47',
    '--border': '#6a6a99',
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
    '--icon-stroke': '3',
    '--shadow': '4px 4px 0 #000000',
    '--shadow-lg': '8px 8px 0 #000000',
    '--overlay': 'rgba(8, 8, 16, 0.82)',
    '--bar-bg': '#232338',
    '--backdrop-blur': '0px',
    '--motion-scale': '0.4',
    '--focus-ring': '#ffcc00',
    '--font-family': FONT_FAMILY,
    '--font-size': '16px'
  },
  fonts: [{ path: FONT_PATH, family: FONT_FAMILY, weight: 400, style: 'normal' }]
}

// 字体进全局字体表：不占 IndexedDB，别的主题也能直接引用这个名字
for (const font of pixelPack.fonts ?? []) {
  if (font.path) registerBuiltinFont('pixel', font, font.path)
}
