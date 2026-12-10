import type { ThemePack } from '../types'

/** 暖砂纸：低饱和米色，适合长时间阅读。 */
export const warmPack: ThemePack = {
  schema: 1,
  id: 'warm',
  name: '暖砂纸',
  version: '1.0.0',
  author: '内置',
  description: '米色纸感，圆角偏大，适合长时间阅读',
  base: 'light',
  tokens: {
    '--bg': '#f7f3ea',
    '--surface': '#fffdf8',
    '--surface-2': '#f1eadf',
    '--border': '#e3d8c8',
    '--text': '#241f19',
    '--muted': '#7d6e5d',
    '--primary': '#b45309',
    '--primary-soft': 'rgba(180, 83, 9, 0.12)',
    '--on-primary': '#ffffff',
    '--success': '#2f7d5c',
    '--danger': '#b91c1c',
    '--radius-sm': '12px',
    '--radius': '16px',
    '--radius-lg': '20px',
    '--shadow': '0 1px 2px rgba(120, 90, 40, 0.07)',
    '--shadow-lg': '0 24px 60px rgba(80, 60, 30, 0.24)',
    '--overlay': 'rgba(60, 45, 25, 0.45)',
    '--font-size': '16px'
  }
}
