import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { chromium } from 'playwright'
import { themePackFile } from './theme-fixture.mjs'

const APP_URL = process.env.VISUAL_URL ?? 'http://127.0.0.1:4174'
const APP_PORT = new URL(APP_URL).port || '4174'
const ROOT = new URL('..', import.meta.url).pathname
const BASELINE_DIR = join(ROOT, 'tests/visual/baseline')
const CURRENT_DIR = join(ROOT, 'tests/visual/current')
const UPDATE = process.env.VISUAL_UPDATE === '1'

const CUSTOM_TOKENS = `/* 主题名称: 截图主题 */
--bg: #0d1117;
--surface: #161b22;
--surface-2: #1c2430;
--border: #2b3644;
--text: #e6edf3;
--muted: #9aa7b4;
--label: #c9d4de;
--primary: #f0883e;
--primary-soft: rgba(240, 136, 62, 0.16);
--on-primary: #1a1207;
--success: #3fb950;
--danger: #f85149;
--success-soft: color-mix(in srgb, #3fb950 12%, #161b22);
--success-border: color-mix(in srgb, #3fb950 40%, #2b3644);
--danger-soft: color-mix(in srgb, #f85149 12%, #161b22);
--danger-border: color-mix(in srgb, #f85149 40%, #2b3644);
--focus-ring: #f0883e;
--overlay: rgba(0, 0, 0, 0.78);
--shadow: 0 2px 10px rgba(0, 0, 0, 0.5);
--shadow-lg: 0 30px 80px rgba(0, 0, 0, 0.7);
--radius-sm: 4px;
--radius: 6px;
--radius-lg: 8px;
--radius-pill: 4px;
--letter-spacing: -0.01em;
--font-size: 17px;
--font-family: sans;
--bg-image: linear-gradient(160deg, #0d1117 0%, #17233a 100%);
--bar-bg: rgba(17, 25, 36, 0.72);
--backdrop-blur: 16px;`

const CUSTOM_TOKENS_MAP = Object.fromEntries(
  CUSTOM_TOKENS.split('\n')
    .map((line) => line.replace(/\/\*[\s\S]*?\*\//g, '').trim())
    .filter((line) => line.startsWith('--'))
    .map((line) => {
      const at = line.indexOf(':')
      return [
        line.slice(0, at).trim(),
        line
          .slice(at + 1)
          .replace(/;$/, '')
          .trim()
      ]
    })
)

const themes = [
  { id: 'light', theme: 'light', storage: { version: 2, mode: 'light' } },
  { id: 'dark', theme: 'dark', storage: { version: 2, mode: 'dark' } },
  { id: 'warm', theme: 'pack', storage: { version: 2, mode: 'pack', activePackId: 'warm' } },
  { id: 'lime', theme: 'pack', storage: { version: 2, mode: 'pack', activePackId: 'lime' } },
  { id: 'pixel', theme: 'pack', storage: { version: 2, mode: 'pack', activePackId: 'pixel' } },
  {
    id: 'pixel-light',
    theme: 'pack',
    storage: { version: 2, mode: 'pack', activePackId: 'pixel-light' }
  },
  { id: 'cyber', theme: 'pack', storage: { version: 2, mode: 'pack', activePackId: 'cyber' } },
  {
    id: 'cyber-light',
    theme: 'pack',
    storage: { version: 2, mode: 'pack', activePackId: 'cyber-light' }
  },
  { id: 'ink', theme: 'pack', storage: { version: 2, mode: 'pack', activePackId: 'ink' } },
  {
    id: 'ink-light',
    theme: 'pack',
    storage: { version: 2, mode: 'pack', activePackId: 'ink-light' }
  },
  {
    id: 'custom',
    theme: 'pack',
    storage: { version: 2, mode: 'pack', activePackId: 'visual-custom' },
    // 走真实的安装流程，包契约改了这里会跟着报错
    install: {
      id: 'visual-custom',
      name: '截图主题',
      base: 'dark',
      tokens: CUSTOM_TOKENS_MAP,
      // 顺带固定一行高级样式，确认沙箱规则渲染稳定
      css: '.btn { border-radius: 2px; }\n.panel { border-radius: 2px; }'
    }
  }
]

const pages = [
  { id: 'media', path: '#/media', heading: '视频解析' },
  { id: 'bookmarks', path: '#/bookmarks', heading: '书签' },
  { id: 'json', path: '#/tools/json', heading: 'JSON 格式化' },
  { id: 'tools', path: '#/tools', heading: '工具' },
  { id: 'settings', path: '#/settings', heading: '设置' }
]

let preview = null

function isUp(url) {
  return fetch(url, { signal: AbortSignal.timeout(800) })
    .then((response) => response.ok || response.status < 500)
    .catch(() => false)
}

async function ensurePreview() {
  if (await isUp(APP_URL)) return null
  const child = spawn(
    'pnpm',
    ['exec', 'vite', 'preview', '--host', '127.0.0.1', '--port', APP_PORT, '--strictPort'],
    { cwd: ROOT, stdio: 'ignore' }
  )
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await isUp(APP_URL)) return child
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  child.kill('SIGTERM')
  throw new Error(`预览服务没有启动：${APP_URL}`)
}

function hash(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

/** 只差几十个像素时多半是字体抗锯齿，按噪声处理；真改动会成片变化。 */
async function diffRatio(probe, current, baseline) {
  const left = readFileSync(baseline).toString('base64')
  const right = readFileSync(current).toString('base64')
  return probe.evaluate(
    async ([a, b]) => {
      const load = (src) =>
        new Promise((resolve, reject) => {
          const image = new Image()
          image.onload = () => resolve(image)
          image.onerror = () => reject(new Error('截图解码失败'))
          image.src = `data:image/png;base64,${src}`
        })
      const [ia, ib] = await Promise.all([load(a), load(b)])
      if (ia.width !== ib.width || ia.height !== ib.height) return 1
      const canvas = document.createElement('canvas')
      canvas.width = ia.width
      canvas.height = ia.height
      const ctx = canvas.getContext('2d')
      const grab = (image) => {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(image, 0, 0)
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data
      }
      const one = grab(ia)
      const two = grab(ib)
      let changed = 0
      for (let i = 0; i < one.length; i += 4) {
        if (one[i] !== two[i] || one[i + 1] !== two[i + 1] || one[i + 2] !== two[i + 2]) {
          changed += 1
        }
      }
      return changed / (canvas.width * canvas.height)
    },
    [left, right]
  )
}

const DIFF_TOLERANCE = 0.001

function pageName(theme, page) {
  return `${theme.id}-${page.id}.png`
}

async function main() {
  if (!existsSync('dist/index.html')) {
    throw new Error('缺少 dist/index.html，请先运行 pnpm -C apps/android/ui build')
  }
  mkdirSync(BASELINE_DIR, { recursive: true })
  mkdirSync(CURRENT_DIR, { recursive: true })

  preview = await ensurePreview()
  const browser = await chromium.launch()
  const probe = await browser.newPage()

  try {
    let failed = 0
    for (const theme of themes) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        reducedMotion: 'reduce'
      })
      const page = await context.newPage()
      await page.goto(`${APP_URL}/#/settings`)
      if (theme.install) {
        await page.setInputFiles('input.appearance-file-input', themePackFile(theme.install))
        await page.waitForFunction(() => document.documentElement.dataset.theme === 'pack')
      }
      await page.evaluate((value) => {
        localStorage.setItem('toolbox:appearance', JSON.stringify(value))
      }, theme.storage)
      await page.reload()
      await page.waitForFunction(
        (expected) => document.documentElement.dataset.theme === expected,
        theme.theme
      )
      // 字体是异步加载的，等它落地再截图，避免基线抖动
      await page.evaluate(() => document.fonts.ready)

      for (const item of pages) {
        await page.goto(`${APP_URL}/${item.path}`)
        await page.getByRole('heading', { level: 1, name: item.heading }).waitFor()
        await page.addStyleTag({
          content:
            '*, *::before, *::after { animation: none !important; transition: none !important; }'
        })
        if (item.id === 'media') {
          await page
            .waitForFunction(
              () => {
                const service = document.querySelector('.media-service')
                return (
                  service &&
                  (service.classList.contains('is-offline') ||
                    service.classList.contains('is-online'))
                )
              },
              { timeout: 5000 }
            )
            .catch(() => undefined)
        }
        await page.waitForTimeout(700)
        await page.evaluate(() => {
          document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close())
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
          window.scrollTo(0, 0)
        })
        const name = pageName(theme, item)
        const current = join(CURRENT_DIR, name)
        const baseline = join(BASELINE_DIR, name)
        await page.screenshot({ path: current, fullPage: false })

        if (UPDATE) {
          mkdirSync(dirname(baseline), { recursive: true })
          writeFileSync(baseline, readFileSync(current))
          console.log(`更新 ${name}`)
          continue
        }

        if (!existsSync(baseline)) {
          console.error(`缺少基线：${name}`)
          failed += 1
          continue
        }
        if (hash(current) === hash(baseline)) {
          console.log(`通过 ${name}`)
          continue
        }

        const ratio = await diffRatio(probe, current, baseline)
        if (ratio > DIFF_TOLERANCE) {
          console.error(`截图变化：${name}（${(ratio * 100).toFixed(2)}% 像素不同）`)
          failed += 1
        } else {
          console.log(`通过 ${name}（抗锯齿差异 ${(ratio * 100).toFixed(3)}%）`)
        }
      }

      await context.close()
    }

    if (failed > 0) {
      throw new Error(
        `有 ${failed} 张截图与基线不一致；确认改动后运行 VISUAL_UPDATE=1 pnpm visual:update`
      )
    }
    console.log(`视觉回归通过：${themes.length * pages.length} 张截图`)
  } finally {
    await browser.close()
  }
}

try {
  await main()
} finally {
  preview?.kill('SIGTERM')
}
