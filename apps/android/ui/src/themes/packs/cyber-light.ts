import type { ThemePack } from '../types'

const VIOLET = '#6d28d9'
const MAGENTA = '#db2777'
const FRAME = '#b9b2e8'

/** 赛博朋克（浅）：白底 + 紫 / 品红霓虹边，靠发光描边和等宽字体保持终端感。 */
const cyberCss = `
.panel, .settings-card, .tool-card {
  border-color: ${FRAME};
  box-shadow: inset 0 3px 0 ${MAGENTA}, 0 0 0 1px rgba(109, 40, 217, 0.24), 0 8px 22px rgba(109, 40, 217, 0.12);
}

.dialog-card {
  border-color: ${MAGENTA};
  box-shadow: inset 0 3px 0 ${MAGENTA}, 0 0 0 1px rgba(219, 39, 119, 0.32), 0 24px 60px rgba(109, 40, 217, 0.18);
}

.settings-card-title, .panel-title, .tool-title {
  letter-spacing: 0.16em;
  text-shadow: 0 1px 0 rgba(219, 39, 119, 0.35);
}

.tool-card-head, .settings-card-title {
  text-transform: uppercase;
}

.dialog-head {
  border-bottom: 1px solid rgba(219, 39, 119, 0.28);
}

.btn {
  border-color: rgba(109, 40, 217, 0.35);
  border-radius: 0;
  letter-spacing: 0.08em;
  box-shadow: inset 0 0 0 1px rgba(109, 40, 217, 0.1);
}

.btn-primary {
  border-color: ${VIOLET};
  box-shadow: 0 0 0 1px rgba(109, 40, 217, 0.45), 0 6px 18px rgba(109, 40, 217, 0.28);
}

.btn-sm {
  letter-spacing: 0.06em;
}

.media-row, .bookmark-row, .media-service {
  border-color: rgba(219, 39, 119, 0.28);
}

.media-thumb, .media-cover {
  border: 1px solid ${VIOLET};
  box-shadow: 0 0 0 1px rgba(109, 40, 217, 0.2);
}

.code-area {
  border-color: rgba(109, 40, 217, 0.28);
  box-shadow: inset 0 0 12px rgba(109, 40, 217, 0.08);
}

.app-tabbar {
  border-top: 1px solid ${VIOLET};
  box-shadow: 0 -6px 20px rgba(109, 40, 217, 0.12);
}

.app-tab {
  letter-spacing: 0.12em;
}

.app-toast {
  border: 1px solid ${VIOLET};
  border-radius: 0;
  box-shadow: 0 6px 20px rgba(109, 40, 217, 0.28);
}

.appearance-segmented, .segmented, .options-bar {
  border-color: rgba(219, 39, 119, 0.3);
  border-radius: 0;
}
`

/** 赛博朋克（浅）：白底紫霓虹，和深色版共用同一套锐角 + 等宽字体语言。 */
export const cyberLightPack: ThemePack = {
  schema: 1,
  id: 'cyber-light',
  name: '赛博朋克（浅）',
  version: '1.0.0',
  author: '内置',
  description: '白底紫霓虹、锐角卡片、等宽字体，白天也能用的赛博朋克',
  base: 'light',
  tokens: {
    '--bg': '#f3f4ff',
    '--surface': '#ffffff',
    '--surface-2': '#e8e6ff',
    '--border': FRAME,
    '--text': '#12071f',
    '--muted': '#5b4f7a',
    '--label': '#3b3160',
    '--primary': VIOLET,
    '--primary-soft': 'rgba(109, 40, 217, 0.12)',
    '--on-primary': '#ffffff',
    '--success': '#0f9d6b',
    '--danger': MAGENTA,
    '--success-soft': 'rgba(15, 157, 107, 0.1)',
    '--success-border': 'rgba(15, 157, 107, 0.32)',
    '--danger-soft': 'rgba(219, 39, 119, 0.1)',
    '--danger-border': 'rgba(219, 39, 119, 0.32)',
    '--focus-ring': MAGENTA,
    '--overlay': 'rgba(18, 7, 31, 0.42)',
    '--bar-bg': 'rgba(255, 255, 255, 0.88)',
    '--backdrop-blur': '14px',
    '--radius-sm': '2px',
    '--radius': '2px',
    '--radius-lg': '4px',
    '--radius-pill': '2px',
    '--border-width': '1px',
    '--weight-base': '500',
    '--weight-strong': '700',
    '--line-height-scale': '1',
    '--letter-spacing': '0.06em',
    '--icon-stroke': '2',
    '--motion-scale': '1',
    '--shadow': '0 0 0 1px rgba(109, 40, 217, 0.2), 0 6px 18px rgba(109, 40, 217, 0.1)',
    '--shadow-lg': '0 0 0 1px rgba(219, 39, 119, 0.28), 0 24px 60px rgba(109, 40, 217, 0.18)',
    '--bg-image':
      'repeating-linear-gradient(0deg, rgba(109, 40, 217, 0.06) 0 1px, transparent 1px 44px), repeating-linear-gradient(90deg, rgba(109, 40, 217, 0.06) 0 1px, transparent 1px 44px), linear-gradient(180deg, #f3f4ff 0%, #efe8ff 100%)',
    '--font-family': 'mono',
    '--font-size': '16px'
  },
  css: cyberCss.trim()
}
