import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { chromium } from 'playwright'

const APP_URL = process.env.VISUAL_URL ?? 'http://127.0.0.1:4174'
const APP_PORT = new URL(APP_URL).port || '4174'
const ROOT = new URL('..', import.meta.url).pathname
const BASELINE_DIR = join(ROOT, 'tests/visual/baseline')
const CURRENT_DIR = join(ROOT, 'tests/visual/current')
const UPDATE = process.env.VISUAL_UPDATE === '1'

const themes = [
  { id: 'light', mode: 'light', name: '浅色' },
  { id: 'dark', mode: 'dark', name: '深色' },
  { id: 'warm', mode: 'preset', presetId: 'warm', name: '暖砂纸' },
  { id: 'lime', mode: 'preset', presetId: 'lime', name: '青柠夜' }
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

  try {
    let failed = 0
    for (const theme of themes) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        reducedMotion: 'reduce'
      })
      const page = await context.newPage()
      await page.goto(`${APP_URL}/#/media`)
      await page.evaluate((value) => {
        localStorage.setItem('toolbox:appearance', JSON.stringify(value))
      }, theme)
      await page.reload()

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
        if (hash(current) !== hash(baseline)) {
          console.error(`截图变化：${name}`)
          failed += 1
        } else {
          console.log(`通过 ${name}`)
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
