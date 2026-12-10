import type { ThemePack } from '../types'

const CINNABAR = '#e0573a'
const FRAME = '#4a3f2c'

/** 中国风：宋体、宽字距、双线画框、印章红主色。 */
const inkCss = `
.settings-card-title, .panel-title, .tool-title {
  letter-spacing: 0.18em;
  text-shadow: 0 1px 0 rgba(0, 0, 0, 0.55);
}

.panel, .settings-card, .tool-card {
  border-color: ${FRAME};
  box-shadow: inset 0 0 0 1px rgba(243, 234, 214, 0.06), 0 2px 0 rgba(0, 0, 0, 0.35);
}

.dialog-card {
  border-color: #6a5738;
  box-shadow: inset 0 0 0 4px #1d1a13, inset 0 0 0 5px rgba(243, 234, 214, 0.16), 0 24px 70px rgba(0, 0, 0, 0.6);
}

.dialog-head {
  border-bottom: 1px solid ${FRAME};
}

.btn {
  border-radius: 2px;
  letter-spacing: 0.14em;
}

.btn-primary {
  border-color: rgba(243, 234, 214, 0.4);
  box-shadow: inset 0 0 0 1px rgba(26, 18, 8, 0.35);
}

.media-row, .bookmark-row, .media-service {
  border-color: ${FRAME};
}

.media-thumb, .media-cover {
  border: 1px solid ${FRAME};
  box-shadow: 0 2px 0 rgba(0, 0, 0, 0.5);
}

.segmented, .appearance-segmented, .options-bar {
  border-color: ${FRAME};
  border-radius: 2px;
}

.app-tabbar {
  border-top: 1px solid ${FRAME};
}

.app-tab {
  letter-spacing: 0.16em;
}

.app-toast {
  border: 1px solid #6a5738;
  border-radius: 2px;
  letter-spacing: 0.1em;
}
`

/** 中国风（深）：墨底、宋体、宽字距、双线画框与印章红。 */
export const inkPack: ThemePack = {
  schema: 1,
  id: 'ink',
  name: '中国风（深）',
  version: '1.0.0',
  author: '内置',
  description: '墨色底、宋体宽字距、双线画框与印章红，像一本线装书',
  base: 'dark',
  tokens: {
    '--bg': '#14120e',
    '--surface': '#1d1a13',
    '--surface-2': '#262117',
    '--border': FRAME,
    '--text': '#f3ead6',
    '--muted': '#a2947a',
    '--label': '#cbbd9f',
    '--primary': CINNABAR,
    '--primary-soft': 'rgba(224, 87, 58, 0.16)',
    '--on-primary': '#1a1208',
    '--success': '#6fae7d',
    '--danger': '#d4423a',
    '--success-soft': 'rgba(111, 174, 125, 0.12)',
    '--success-border': 'rgba(111, 174, 125, 0.38)',
    '--danger-soft': 'rgba(212, 66, 58, 0.14)',
    '--danger-border': 'rgba(212, 66, 58, 0.4)',
    '--focus-ring': 'rgba(224, 87, 58, 0.75)',
    '--overlay': 'rgba(10, 8, 5, 0.78)',
    '--bar-bg': 'rgba(29, 26, 19, 0.92)',
    '--backdrop-blur': '6px',
    '--radius-sm': '2px',
    '--radius': '4px',
    '--radius-lg': '6px',
    '--radius-pill': '2px',
    '--border-width': '1px',
    '--weight-base': '500',
    '--weight-strong': '600',
    '--line-height-scale': '1.05',
    '--letter-spacing': '0.08em',
    '--icon-stroke': '2',
    '--motion-scale': '0.85',
    '--shadow': '0 1px 0 rgba(243, 234, 214, 0.06), 0 10px 30px rgba(0, 0, 0, 0.45)',
    '--shadow-lg': '0 24px 70px rgba(0, 0, 0, 0.6)',
    '--bg-image':
      'repeating-linear-gradient(0deg, rgba(243, 234, 214, 0.025) 0 1px, transparent 1px 5px), repeating-linear-gradient(90deg, rgba(243, 234, 214, 0.015) 0 1px, transparent 1px 7px)',
    '--font-family': 'serif',
    '--font-size': '16px'
  },
  css: inkCss.trim()
}
