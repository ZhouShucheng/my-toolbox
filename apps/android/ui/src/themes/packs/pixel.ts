import type { ThemePack } from '../types'

/** 像素：方角、粗描边、硬边投影、等宽字体。 */
export const pixelPack: ThemePack = {
  schema: 1,
  id: 'pixel',
  name: '像素',
  version: '1.0.0',
  author: '内置',
  description: '方角、粗描边、硬边投影，复古掌机风',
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
    '--font-family': 'mono',
    '--font-size': '16px'
  }
}
