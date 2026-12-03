import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const args = process.argv.slice(2)
const flags = new Set(args.filter((arg) => arg.startsWith('--')))
const urlArg = args.find((arg) => !arg.startsWith('--'))

const BASE_URL = urlArg ?? process.env.SHOT_URL ?? 'http://127.0.0.1:4173/'
const SHOT_DIR = process.env.SHOT_DIR ?? '/tmp/opencode'
const PREVIEW_PORT = new URL(BASE_URL).port || '4173'
const VIEWPORT = { width: 390, height: 844 }

const FRAMES = flags.has('--frames')
const REDUCED_ONLY = flags.has('--reduced')
const SKIP_REDUCED = flags.has('--no-reduced')
const FRAME_DELAYS = [0, 80, 160, 240, 320]

let preview = null

async function isUp() {
  try {
    const response = await fetch(BASE_URL, { signal: AbortSignal.timeout(1500) })
    return response.ok
  } catch {
    return false
  }
}

async function ensurePreview() {
  if (await isUp()) return

  console.log('预览服务未运行，正在启动 vite preview…')
  preview = spawn(
    'pnpm',
    ['exec', 'vite', 'preview', '--host', '127.0.0.1', '--port', PREVIEW_PORT, '--strictPort'],
    { stdio: 'ignore' }
  )

  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (await isUp()) return
    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  throw new Error('预览服务启动超时，请先执行 pnpm build')
}

async function captureOnce(browser) {
  const context = await browser.newContext({ viewport: VIEWPORT })
  const page = await context.newPage()

  try {
    await page.goto(BASE_URL, { waitUntil: 'load' })
    await page.waitForTimeout(500)

    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const file = `${SHOT_DIR}/shot-${stamp}.png`
    await page.screenshot({ path: file })
    console.log(`截图：${file}`)
  } finally {
    await context.close()
  }
}

function readDialogState(page) {
  return page.evaluate(() => {
    const card = document.querySelector('.dialog-card')
    const layer = document.querySelector('.dialog-layer')
    const active = document.activeElement
    return {
      transform: card ? getComputedStyle(card).transform : null,
      cardOpacity: card ? getComputedStyle(card).opacity : null,
      layerOpacity: layer ? getComputedStyle(layer).opacity : null,
      activeTag: active?.tagName ?? null,
      activeLabel: active?.getAttribute?.('aria-label') ?? active?.className ?? null
    }
  })
}

async function captureFrames(browser, reducedMotion) {
  const context = await browser.newContext({ viewport: VIEWPORT, reducedMotion })
  const page = await context.newPage()
  const label = reducedMotion === 'reduce' ? 'reduced' : 'motion'

  try {
    await page.goto(new URL('/#/bookmarks', BASE_URL).toString(), { waitUntil: 'load' })
    await page.getByRole('heading', { level: 1, name: '书签管理' }).waitFor()
    await page.waitForTimeout(300)

    await page.getByRole('button', { name: '回收站', exact: true }).click()
    await page.locator('.dialog-card').waitFor({ state: 'attached' })

    const startedAt = Date.now()
    console.log(`\n[${label}] 回收站弹窗帧捕获：`)

    for (const delay of FRAME_DELAYS) {
      const remaining = startedAt + delay - Date.now()
      if (remaining > 0) await page.waitForTimeout(remaining)

      const state = await readDialogState(page)
      const elapsed = Date.now() - startedAt
      const file = `${SHOT_DIR}/shot-dialog-${label}-${String(delay).padStart(3, '0')}ms.png`
      await page.screenshot({ path: file })

      console.log(
        `  ${String(elapsed).padStart(4)}ms  transform=${state.transform}  cardOpacity=${state.cardOpacity}  layerOpacity=${state.layerOpacity}`
      )
      console.log(`           ${file}`)
    }

    await page.waitForTimeout(400)
    const finalState = await readDialogState(page)
    console.log(`  最终  transform=${finalState.transform}  opacity=${finalState.cardOpacity}`)

    if (finalState.activeTag === 'INPUT' && finalState.activeLabel === '回收站保留天数') {
      console.log('  ⚠️ 焦点落在保留天数输入框上')
    } else {
      console.log(`  ✓ 焦点在 ${finalState.activeTag}.${finalState.activeLabel}`)
    }
  } finally {
    await context.close()
  }
}

await ensurePreview()
await mkdir(SHOT_DIR, { recursive: true })

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage']
})

try {
  if (!FRAMES) {
    await captureOnce(browser)
  } else {
    if (!REDUCED_ONLY) await captureFrames(browser, 'no-preference')
    if (REDUCED_ONLY || !SKIP_REDUCED) await captureFrames(browser, 'reduce')
  }
} finally {
  await browser.close()
  preview?.kill('SIGTERM')
}
