import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const BASE_URL = process.env.SMOKE_URL ?? 'http://127.0.0.1:4173'
const SHOT_DIR = process.env.SMOKE_SHOT_DIR ?? '/tmp/opencode'
const PREVIEW_PORT = new URL(BASE_URL).port || '4173'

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

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function textOf(value) {
  return JSON.stringify(value)
}

await ensurePreview()
await mkdir(SHOT_DIR, { recursive: true })

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage']
})

const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const consoleErrors = []

page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})
page.on('pageerror', (error) => consoleErrors.push(error.message))

try {
  await page.goto(BASE_URL, { waitUntil: 'load' })
  await page.getByRole('heading', { name: 'JSON 格式化' }).waitFor()
  assert((await page.title()).includes('JSON'), `页面标题异常：${await page.title()}`)
  console.log('✓ 页面加载，标题与主标题正常')

  const input = page.getByLabel('JSON 输入')
  const output = page.getByLabel('JSON 输出')
  const status = page.getByRole('status')

  await input.fill('{"b":2,"a":{"d":4,"c":3}}')
  await page.getByRole('checkbox', { name: '按键名排序' }).check()
  await page.getByRole('button', { name: '格式化', exact: true }).click()

  await output.waitFor()
  const formatted = await output.textContent()
  assert(
    formatted === '{\n  "a": {\n    "c": 3,\n    "d": 4\n  },\n  "b": 2\n}',
    `格式化/排序结果不正确：${textOf(formatted)}`
  )
  assert((await status.textContent()).includes('格式化完成'), '状态条没有显示格式化完成')
  console.log('✓ 格式化 + 按键名排序')

  await page.getByRole('button', { name: '压缩', exact: true }).click()
  const minified = await output.textContent()
  assert(minified === '{"b":2,"a":{"d":4,"c":3}}', `压缩结果不正确：${textOf(minified)}`)
  console.log('✓ 压缩')

  await input.fill('{\n  "a": 1,\n  "b": }\n')
  await page.getByRole('button', { name: '校验', exact: true }).click()
  const errorStatus = await status.textContent()
  assert(errorStatus.includes('第 3 行第 8 列'), `错误定位不正确：${textOf(errorStatus)}`)
  await output.waitFor({ state: 'detached' })
  console.log('✓ 错误定位 3:8，且旧输出已清空')

  await page.getByRole('button', { name: '示例', exact: true }).click()
  await output.waitFor()
  const sample = await output.textContent()
  assert(sample.includes('"features"'), '示例内容没有出现在输出区')
  console.log('✓ 示例数据')

  await page.waitForTimeout(600)
  await page.reload({ waitUntil: 'load' })
  await page.getByRole('heading', { name: 'JSON 格式化' }).waitFor()
  const restored = await page.getByLabel('JSON 输入').inputValue()
  assert(restored.includes('"features"'), '刷新后草稿没有恢复')
  console.log('✓ 刷新后草稿恢复')

  const themeButton = page.getByRole('button', { name: /切换主题/ })
  const beforeTheme = await page.evaluate(() => localStorage.getItem('json-toolbox:theme'))
  await themeButton.click()
  const afterTheme = await page.evaluate(() => localStorage.getItem('json-toolbox:theme'))
  assert(afterTheme !== beforeTheme, `主题设置没有变化：${textOf(beforeTheme)}`)
  assert(['light', 'dark'].includes(afterTheme), `主题值异常：${textOf(afterTheme)}`)
  const dataTheme = await page.evaluate(() => document.documentElement.dataset.theme)
  assert(['light', 'dark'].includes(dataTheme), `data-theme 异常：${textOf(dataTheme)}`)
  console.log(`✓ 主题切换（${beforeTheme} → ${afterTheme}，实际 ${dataTheme}）`)

  await page.getByRole('button', { name: '格式化', exact: true }).click()
  await page.getByLabel('JSON 输出').waitFor()
  console.log('✓ 刷新后可重新格式化')

  const sw = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return { supported: false }
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => setTimeout(() => resolve(null), 10_000))
    ])
    return {
      supported: true,
      active: Boolean(registration?.active),
      scope: registration?.scope ?? null
    }
  })
  assert(sw.supported, '浏览器不支持 Service Worker')
  assert(sw.active, 'Service Worker 未激活（离线能力不可用）')
  console.log(`✓ Service Worker 已激活：${sw.scope}`)

  await page.screenshot({ path: `${SHOT_DIR}/smoke-desktop.png`, fullPage: true })
  console.log(`  桌面截图：${SHOT_DIR}/smoke-desktop.png`)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(300)
  const layout = await page.evaluate(() => {
    const editors = document.querySelector('.editors')
    return {
      columns: editors ? getComputedStyle(editors).gridTemplateColumns.split(' ').length : 0,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }
  })
  assert(layout.columns === 1, `手机宽度下编辑区不是单列：${layout.columns} 列`)
  assert(layout.scrollWidth <= layout.innerWidth + 1, '手机宽度出现横向滚动')
  console.log('✓ 手机宽度单列布局，无横向溢出')

  await page.screenshot({ path: `${SHOT_DIR}/smoke-mobile.png`, fullPage: true })
  console.log(`  手机截图：${SHOT_DIR}/smoke-mobile.png`)

  assert(consoleErrors.length === 0, `浏览器控制台报错：\n${consoleErrors.join('\n')}`)
  console.log('✓ 无控制台报错')

  console.log('\nUI 冒烟测试全部通过。')
} finally {
  await browser.close()
  preview?.kill('SIGTERM')
}
