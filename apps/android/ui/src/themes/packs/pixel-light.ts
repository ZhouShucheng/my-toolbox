import { registerBuiltinFont } from '../fonts'
import type { ThemePack } from '../types'
import { PIXEL_FONT_FAMILY, PIXEL_FONT_PATH, PIXEL_LICENSE, registerPixelFont } from './pixel'

registerPixelFont('pixel-light')

const INK = '#2b2b3d'
const PAPER = '#eae4cc'

/** 浅色像素质感：深色描边压住米色纸面，投影和内阴影同深色主题一套逻辑。 */
const pixelCss = `
.panel, .settings-card, .tool-card, .dialog-card {
  border-color: ${INK};
  box-shadow: 4px 4px 0 ${INK}, inset 2px 2px 0 rgba(255, 255, 255, 0.85), inset -2px -2px 0 rgba(43, 43, 61, 0.18);
}

.dialog-card {
  box-shadow: 8px 8px 0 ${INK}, inset 2px 2px 0 rgba(255, 255, 255, 0.85), inset -2px -2px 0 rgba(43, 43, 61, 0.18);
}

.settings-card-title, .panel-title, .tool-title {
  text-shadow: 2px 2px 0 rgba(43, 43, 61, 0.18);
}

.btn {
  border-color: ${INK};
  box-shadow: 3px 3px 0 ${INK}, inset 2px 2px 0 rgba(255, 255, 255, 0.9), inset -2px -2px 0 rgba(43, 43, 61, 0.2);
}

.btn:active {
  box-shadow: inset 2px 2px 0 rgba(43, 43, 61, 0.3), inset -2px -2px 0 rgba(255, 255, 255, 0.8);
}

.btn-primary {
  border-color: ${INK};
  box-shadow: 3px 3px 0 ${INK}, inset 2px 2px 0 rgba(255, 255, 255, 0.35), inset -2px -2px 0 rgba(0, 0, 0, 0.25);
}

.media-row, .bookmark-row, .media-service {
  border-color: ${INK};
  box-shadow: 2px 2px 0 rgba(43, 43, 61, 0.75);
}

.media-thumb, .media-cover {
  border: 2px solid ${INK};
  box-shadow: 2px 2px 0 ${INK};
}

.segmented, .appearance-segmented, .options-bar {
  border-color: ${INK};
  box-shadow: inset 2px 2px 0 rgba(43, 43, 61, 0.12);
}

.input, .code-area {
  border-color: ${INK};
  box-shadow: inset 2px 2px 0 rgba(43, 43, 61, 0.16), inset -2px -2px 0 rgba(255, 255, 255, 0.8);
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

/** 像素（浅）：米色纸面上的深描边像素块，和深色版共用像素字体。 */
export const pixelLightPack: ThemePack = {
  schema: 1,
  id: 'pixel-light',
  name: '像素（浅）',
  version: '1.0.0',
  author: '内置',
  description: '米色纸面、深色粗描边、硬边投影和像素字体，复古掌机风的浅色版',
  license: PIXEL_LICENSE,
  base: 'light',
  tokens: {
    '--bg': PAPER,
    '--surface': '#fbfaf0',
    '--surface-2': '#ded7bc',
    '--border': INK,
    '--text': '#1c1c2b',
    '--muted': '#5c5c74',
    '--label': '#3a3a52',
    '--primary': '#2e7d4f',
    '--primary-soft': 'rgba(46, 125, 79, 0.14)',
    '--on-primary': '#f7ffe8',
    '--success': '#2e7d4f',
    '--danger': '#c0392b',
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
    '--shadow': `3px 3px 0 ${INK}`,
    '--shadow-lg': `6px 6px 0 ${INK}`,
    '--overlay': 'rgba(27, 27, 47, 0.45)',
    '--bar-bg': '#fbfaf0',
    '--backdrop-blur': '0px',
    '--motion-scale': '0.4',
    '--focus-ring': '#2e7d4f',
    '--bg-image':
      'repeating-linear-gradient(0deg, rgba(43, 43, 61, 0.05) 0 1px, transparent 1px 12px), repeating-linear-gradient(90deg, rgba(43, 43, 61, 0.05) 0 1px, transparent 1px 12px)',
    '--font-family': PIXEL_FONT_FAMILY,
    '--font-size': '16px'
  },
  css: pixelCss.trim(),
  fonts: [{ path: PIXEL_FONT_PATH, family: PIXEL_FONT_FAMILY, weight: 400, style: 'normal' }]
}

for (const font of pixelLightPack.fonts ?? []) {
  if (font.path) registerBuiltinFont('pixel-light', font, font.path)
}
