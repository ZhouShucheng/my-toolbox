import type { ThemePack } from '../types'

/** 青柠夜：深绿底 + 荧光绿主色。 */
export const limePack: ThemePack = {
  schema: 1,
  id: 'lime',
  name: '青柠夜',
  version: '1.0.0',
  author: '内置',
  description: '深绿底配荧光绿，夜里看也不刺眼',
  base: 'dark',
  tokens: {
    '--bg': '#07120f',
    '--surface': '#0d1a16',
    '--surface-2': '#12231d',
    '--border': '#1f3a30',
    '--text': '#e7f5ee',
    '--muted': '#93b3a5',
    '--primary': '#4ade80',
    '--primary-soft': 'rgba(74, 222, 128, 0.14)',
    '--on-primary': '#052e16',
    '--success': '#34d399',
    '--danger': '#fb7185',
    '--radius-sm': '12px',
    '--radius': '14px',
    '--radius-lg': '18px',
    '--shadow': '0 1px 2px rgba(0, 0, 0, 0.45)',
    '--shadow-lg': '0 24px 60px rgba(0, 0, 0, 0.6)',
    '--overlay': 'rgba(2, 6, 23, 0.6)',
    '--font-size': '16px'
  }
}
