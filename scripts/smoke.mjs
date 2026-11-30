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
  await page.getByRole('heading', { name: '常用小工具，打开即用' }).waitFor()
  assert((await page.title()) === '工具箱', `首页标题异常：${await page.title()}`)
  const jsonCard = page.getByRole('link', { name: /JSON 格式化/ })
  assert((await jsonCard.count()) === 1, '首页没有 JSON 工具卡片')
  assert(
    (await jsonCard.getAttribute('href')) === '#/json',
    `工具卡片链接异常：${await jsonCard.getAttribute('href')}`
  )
  await page.screenshot({ path: `${SHOT_DIR}/smoke-home.png`, fullPage: true })
  console.log('✓ 首页加载，工具卡片正常')
  console.log(`  首页截图：${SHOT_DIR}/smoke-home.png`)

  await jsonCard.click()
  await page.getByRole('heading', { level: 1, name: 'JSON 格式化' }).waitFor()
  assert((await page.title()).includes('JSON 格式化'), `工具页标题异常：${await page.title()}`)
  assert(
    (await page.getByRole('link', { name: '全部工具' }).count()) === 1,
    '工具页缺少返回首页链接'
  )
  console.log('✓ 进入 JSON 工具页')

  const input = page.getByLabel('JSON 输入')
  const output = page.getByLabel('JSON 输出')
  const status = page.getByRole('status')
  const formatButton = page.getByRole('button', { name: '格式化', exact: true })
  const minifyButton = page.getByRole('button', { name: '压缩', exact: true })
  const validateButton = page.getByRole('button', { name: '校验', exact: true })
  const sampleButton = page.getByRole('button', { name: '示例', exact: true })

  await input.fill('{"b":2,"a":{"d":4,"c":3}}')
  await page.getByRole('checkbox', { name: '按键名排序' }).check()
  await formatButton.click()

  await output.waitFor()
  const formatted = await output.textContent()
  assert(
    formatted === '{\n  "a": {\n    "c": 3,\n    "d": 4\n  },\n  "b": 2\n}',
    `格式化/排序结果不正确：${textOf(formatted)}`
  )
  assert((await status.textContent()).includes('格式化完成'), '状态条没有显示格式化完成')
  assert((await formatButton.getAttribute('aria-pressed')) === 'true', '格式化按钮没有高亮')
  assert((await minifyButton.getAttribute('aria-pressed')) === 'false', '压缩按钮不应高亮')
  console.log('✓ 格式化 + 按键名排序，格式化按钮高亮')

  await minifyButton.click()
  const minified = await output.textContent()
  assert(minified === '{"b":2,"a":{"d":4,"c":3}}', `压缩结果不正确：${textOf(minified)}`)
  assert((await minifyButton.getAttribute('aria-pressed')) === 'true', '压缩按钮没有高亮')
  assert((await formatButton.getAttribute('aria-pressed')) === 'false', '格式化按钮不应再高亮')
  console.log('✓ 压缩，高亮切到压缩')

  await input.fill('{\n  "a": 1,\n  "b": }\n')
  await validateButton.click()
  const errorStatus = await status.textContent()
  assert(errorStatus.includes('第 3 行第 8 列'), `错误定位不正确：${textOf(errorStatus)}`)
  assert((await validateButton.getAttribute('aria-pressed')) === 'true', '校验按钮没有高亮')
  assert((await minifyButton.getAttribute('aria-pressed')) === 'false', '压缩按钮不应再高亮')
  await output.waitFor({ state: 'detached' })
  console.log('✓ 错误定位 3:8，旧输出已清空，高亮切到校验')

  await page.getByRole('button', { name: '关闭提示' }).click()
  assert(
    (await status.getAttribute('class'))?.includes('status-idle'),
    '关闭提示后状态条没有回到就绪'
  )
  console.log('✓ 提示可以关闭')

  await sampleButton.click()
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

  await formatButton.click()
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

  await input.fill('{ "a": }')
  await validateButton.click()
  await page.waitForTimeout(200)
  const popup = await page.evaluate(() => {
    const layer = document.querySelector('.status-layer')
    const card = document.querySelector('.status')
    const backdrop = document.querySelector('.status-backdrop')
    if (!layer || !card) return null
    const cardRect = card.getBoundingClientRect()
    const backdropRect = backdrop?.getBoundingClientRect() ?? null
    return {
      layerPosition: getComputedStyle(layer).position,
      cardDisplay: getComputedStyle(card).display,
      cardTop: cardRect.top,
      cardBottom: cardRect.bottom,
      cardCenter: (cardRect.top + cardRect.bottom) / 2,
      hasBackdrop: Boolean(backdrop),
      backdropTop: backdropRect?.top ?? -1,
      backdropBottom: backdropRect?.bottom ?? -1,
      viewport: window.innerHeight
    }
  })
  assert(popup?.layerPosition === 'fixed', `手机端提示不是固定弹窗：${textOf(popup)}`)
  assert(popup?.hasBackdrop, '手机端提示缺少遮罩')
  assert(popup?.cardDisplay !== 'none', '手机端提示没有显示')
  assert(
    popup !== null && popup.cardTop >= 0 && popup.cardBottom <= popup.viewport,
    '手机端提示超出视口'
  )
  assert(
    popup !== null && Math.abs(popup.cardCenter - popup.viewport / 2) < popup.viewport * 0.12,
    '手机端提示没有显示在视口中央'
  )
  assert(
    popup !== null && popup.backdropTop <= 0 && popup.backdropBottom >= popup.viewport - 1,
    '遮罩没有铺满视口'
  )
  console.log('✓ 手机端提示为居中弹窗，带遮罩且位于视口内')

  await page.screenshot({ path: `${SHOT_DIR}/smoke-mobile.png` })
  console.log(`  手机截图：${SHOT_DIR}/smoke-mobile.png`)

  await page.locator('.status-backdrop').click({ position: { x: 8, y: 8 } })
  await page.waitForTimeout(100)
  const dismissed = await page.evaluate(() => ({
    idle: document.querySelector('.status')?.className.includes('status-idle') ?? false,
    backdrop: Boolean(document.querySelector('.status-backdrop'))
  }))
  assert(dismissed.idle && !dismissed.backdrop, '点击遮罩后手机端弹窗没有关闭')
  console.log('✓ 点击遮罩可关闭手机端弹窗')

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

  await page.locator('.brand').click()
  await page.getByRole('heading', { level: 1, name: '常用小工具，打开即用' }).waitFor()
  const homeLayout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }))
  assert(homeLayout.scrollWidth <= homeLayout.innerWidth + 1, '手机首页出现横向滚动')
  await page.screenshot({ path: `${SHOT_DIR}/smoke-home-mobile.png` })
  console.log('✓ 手机首页卡片无横向溢出')
  console.log(`  手机首页截图：${SHOT_DIR}/smoke-home-mobile.png`)

  assert(consoleErrors.length === 0, `浏览器控制台报错：\n${consoleErrors.join('\n')}`)
  console.log('✓ 无控制台报错')

  console.log('\nUI 冒烟测试全部通过。')
} finally {
  await browser.close()
  preview?.kill('SIGTERM')
}
