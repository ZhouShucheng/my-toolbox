import type { ThemePack } from '../types'

const CYAN = '#22e3f5'
const MAGENTA = '#ff2e88'
const FRAME = '#3b2a63'

/** 赛博朋克：霓虹描边、发光投影、等宽字体和极小的圆角。 */
const cyberCss = `
.panel, .settings-card, .tool-card, .dialog-card {
  border-color: ${FRAME};
  box-shadow: 0 0 0 1px rgba(34, 227, 245, 0.3), 0 0 22px rgba(34, 227, 245, 0.12);
}

.dialog-card {
  border-color: ${MAGENTA};
  box-shadow: 0 0 0 1px rgba(255, 46, 136, 0.5), 0 0 40px rgba(255, 46, 136, 0.22);
}

.settings-card-title, .panel-title, .tool-title {
  letter-spacing: 0.16em;
  text-shadow: 0 0 10px rgba(34, 227, 245, 0.6);
}

.tool-card-head, .settings-card-title {
  text-transform: uppercase;
}

.dialog-head {
  border-bottom: 1px solid rgba(34, 227, 245, 0.35);
  box-shadow: 0 6px 18px rgba(34, 227, 245, 0.1);
}

.btn {
  border-color: rgba(34, 227, 245, 0.45);
  border-radius: 0;
  letter-spacing: 0.08em;
  box-shadow: inset 0 0 0 1px rgba(34, 227, 245, 0.12), 0 0 12px rgba(34, 227, 245, 0.1);
}

.btn-primary {
  border-color: #9bf6ff;
  box-shadow: 0 0 18px rgba(34, 227, 245, 0.55), inset 0 0 0 1px #d8fdff;
}

.btn-sm {
  letter-spacing: 0.06em;
}

.media-row, .bookmark-row, .media-service {
  border-color: rgba(255, 46, 136, 0.35);
}

.media-thumb, .media-cover {
  border: 1px solid ${CYAN};
  box-shadow: 0 0 14px rgba(34, 227, 245, 0.35);
}

.code-area {
  border-color: rgba(34, 227, 245, 0.3);
  box-shadow: inset 0 0 16px rgba(34, 227, 245, 0.12);
}

.app-tabbar {
  border-top: 1px solid ${CYAN};
  box-shadow: 0 -8px 24px rgba(34, 227, 245, 0.16);
}

.app-tab {
  letter-spacing: 0.12em;
}

.app-toast {
  border: 1px solid ${CYAN};
  border-radius: 0;
  box-shadow: 0 0 20px rgba(34, 227, 245, 0.4);
}

.appearance-segmented, .segmented, .options-bar {
  border-color: rgba(255, 46, 136, 0.4);
  border-radius: 0;
}
`

/** 赛博朋克（深）：霓虹青 + 品红、发光描边、等宽字体的夜景终端。 */
export const cyberPack: ThemePack = {
  schema: 1,
  id: 'cyber',
  name: '赛博朋克（深）',
  version: '1.0.0',
  author: '内置',
  description: '霓虹青配品红、发光描边、等宽字体、极小圆角，夜景终端风',
  base: 'dark',
  tokens: {
    '--bg': '#08040f',
    '--surface': '#120a22',
    '--surface-2': '#1a0f30',
    '--border': FRAME,
    '--text': '#e8f7ff',
    '--muted': '#9d8fc7',
    '--label': '#c3b6e8',
    '--primary': CYAN,
    '--primary-soft': 'rgba(34, 227, 245, 0.16)',
    '--on-primary': '#04121a',
    '--success': '#3ef2a0',
    '--danger': MAGENTA,
    '--success-soft': 'rgba(62, 242, 160, 0.12)',
    '--success-border': 'rgba(62, 242, 160, 0.4)',
    '--danger-soft': 'rgba(255, 46, 136, 0.14)',
    '--danger-border': 'rgba(255, 46, 136, 0.45)',
    '--focus-ring': MAGENTA,
    '--overlay': 'rgba(4, 2, 10, 0.84)',
    '--bar-bg': 'rgba(18, 10, 34, 0.86)',
    '--backdrop-blur': '8px',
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
    '--shadow': '0 0 0 1px rgba(34, 227, 245, 0.28), 0 0 18px rgba(34, 227, 245, 0.14)',
    '--shadow-lg': '0 0 0 1px rgba(255, 46, 136, 0.45), 0 24px 70px rgba(255, 46, 136, 0.2)',
    '--bg-image':
      'repeating-linear-gradient(0deg, rgba(34, 227, 245, 0.06) 0 1px, transparent 1px 44px), repeating-linear-gradient(90deg, rgba(34, 227, 245, 0.06) 0 1px, transparent 1px 44px), linear-gradient(180deg, #08040f 0%, #150a2b 55%, #24063a 100%)',
    '--font-family': 'mono',
    '--font-size': '16px'
  },
  css: cyberCss.trim()
}
