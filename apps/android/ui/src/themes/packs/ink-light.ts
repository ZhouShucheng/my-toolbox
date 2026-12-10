import type { ThemePack } from '../types'

const CINNABAR = '#b33a28'
const FRAME = '#d9c9ab'

/** 中国风（浅）：宣纸底、淡墨线、宋体宽字距，主色仍是印章红。 */
const inkCss = `
.settings-card-title, .panel-title, .tool-title {
  letter-spacing: 0.18em;
  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.7);
}

.panel, .settings-card, .tool-card {
  border-color: ${FRAME};
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.75), 0 1px 0 rgba(90, 70, 40, 0.12);
}

.dialog-card {
  border-color: ${FRAME};
  box-shadow: inset 0 0 0 4px #fffdf6, inset 0 0 0 5px rgba(90, 70, 40, 0.16), 0 24px 60px rgba(90, 70, 40, 0.22);
}

.dialog-head {
  border-bottom: 1px solid ${FRAME};
}

.btn {
  border-radius: 2px;
  letter-spacing: 0.14em;
}

.btn-primary {
  border-color: rgba(90, 70, 40, 0.35);
  box-shadow: inset 0 0 0 1px rgba(255, 248, 236, 0.4);
}

.media-row, .bookmark-row, .media-service {
  border-color: ${FRAME};
}

.media-thumb, .media-cover {
  border: 1px solid ${FRAME};
  box-shadow: 0 2px 0 rgba(90, 70, 40, 0.18);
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
  border: 1px solid ${FRAME};
  border-radius: 2px;
  letter-spacing: 0.1em;
}
`

/** 中国风（浅）：宣纸底配印章红，宋体加宽字距，留白更多。 */
export const inkLightPack: ThemePack = {
  schema: 1,
  id: 'ink-light',
  name: '中国风（浅）',
  version: '1.0.0',
  author: '内置',
  description: '宣纸底、淡墨线、宋体宽字距与印章红，像一页信笺',
  base: 'light',
  tokens: {
    '--bg': '#f6f0e0',
    '--surface': '#fffdf6',
    '--surface-2': '#efe7d5',
    '--border': FRAME,
    '--text': '#241d15',
    '--muted': '#6d5f4b',
    '--label': '#493d2d',
    '--primary': CINNABAR,
    '--primary-soft': 'rgba(179, 58, 40, 0.1)',
    '--on-primary': '#fff8ec',
    '--success': '#4a7c59',
    '--danger': '#b3261e',
    '--success-soft': 'rgba(74, 124, 89, 0.1)',
    '--success-border': 'rgba(74, 124, 89, 0.32)',
    '--danger-soft': 'rgba(179, 38, 30, 0.1)',
    '--danger-border': 'rgba(179, 38, 30, 0.32)',
    '--focus-ring': 'rgba(179, 58, 40, 0.7)',
    '--overlay': 'rgba(36, 29, 21, 0.4)',
    '--bar-bg': 'rgba(255, 253, 246, 0.9)',
    '--backdrop-blur': '10px',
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
    '--shadow': '0 1px 2px rgba(90, 70, 40, 0.1), 0 10px 26px rgba(90, 70, 40, 0.08)',
    '--shadow-lg': '0 24px 60px rgba(90, 70, 40, 0.22)',
    '--bg-image':
      'repeating-linear-gradient(0deg, rgba(120, 90, 50, 0.035) 0 1px, transparent 1px 5px), repeating-linear-gradient(90deg, rgba(120, 90, 50, 0.02) 0 1px, transparent 1px 7px)',
    '--font-family': 'serif',
    '--font-size': '16px'
  },
  css: inkCss.trim()
}
