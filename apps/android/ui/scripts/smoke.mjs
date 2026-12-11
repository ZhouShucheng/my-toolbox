import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { chromium } from 'playwright'
import { brokenThemePack, themePackFile } from './theme-fixture.mjs'

const APP_URL = process.env.SMOKE_URL ?? 'http://127.0.0.1:4174'
const APP_PORT = new URL(APP_URL).port || '4174'
const MOCK_PORT = Number(process.env.SMOKE_MOCK_PORT ?? 8789)
const MOCK_URL = `http://127.0.0.1:${MOCK_PORT}`
const TOKEN = 'smoke-token'
const SHOT_DIR = '/tmp/opencode'
const MOCK_VIDEO = Buffer.from('mock-video-bytes')
const MOCK_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)

let preview = null
let mockServer = null

function corsHeaders() {
  return {
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    vary: 'origin'
  }
}

function sendJson(response, status, body) {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(payload)),
    ...corsHeaders()
  })
  response.end(payload)
}

function readyJob() {
  return {
    id: 'job_mock',
    status: 'ready',
    progress: 100,
    createdAt: Date.now() - 2000,
    updatedAt: Date.now(),
    error: null,
    result: {
      platform: 'douyin',
      kind: 'video',
      title: '冒烟测试视频',
      author: '测试作者',
      cover: `${MOCK_URL}/api/jobs/job_mock/cover?token=file-token`,
      durationMs: 65_000,
      media: [
        {
          index: 0,
          kind: 'video',
          label: '1080×1384',
          fileName: '冒烟测试视频_1080×1384.mp4',
          size: 1024,
          state: 'ready',
          url: '/api/jobs/job_mock/file?index=0&token=file-token'
        },
        {
          index: 1,
          kind: 'audio',
          label: '音频（AAC_抽轨）',
          fileName: '冒烟测试视频_1080×1384_音频.m4a',
          size: 128,
          state: 'ready',
          url: '/api/jobs/job_mock/file?index=1&token=file-token'
        }
      ],
      coverDownload: {
        fileName: '冒烟测试视频_封面.jpg',
        size: 64,
        state: 'ready',
        source: 'origin',
        width: 1080,
        height: 1384,
        url: '/api/jobs/job_mock/cover?token=file-token'
      }
    }
  }
}

function startMockServer() {
  return new Promise((resolve, reject) => {
    mockServer = createServer(async (request, response) => {
      const origin = request.headers.origin
      if (origin) {
        response.setHeader('access-control-allow-origin', origin)
        response.setHeader('access-control-allow-credentials', 'true')
      }
      if (request.method === 'OPTIONS') {
        response.writeHead(204, corsHeaders())
        response.end()
        return
      }

      const url = new URL(request.url ?? '/', 'http://127.0.0.1')

      if (url.pathname === '/health') {
        sendJson(response, 200, { ok: true, version: '0.1.0-mock', platforms: ['douyin'] })
        return
      }
      if (url.pathname === '/api/config') {
        sendJson(response, 200, {
          platforms: ['douyin', 'kuaishou', 'bilibili'],
          maxFileMb: 512,
          jobTtlMinutes: 60,
          serverDownload: true,
          appMode: true,
          appDownloadUrl: '',
          version: '0.1.0-mock'
        })
        return
      }
      if (url.pathname === '/api/credentials') {
        sendJson(response, 200, {
          credentials: [
            { platform: 'douyin', configured: false, updatedAt: null, source: null },
            { platform: 'kuaishou', configured: false, updatedAt: null, source: null },
            { platform: 'bilibili', configured: false, updatedAt: null, source: null }
          ]
        })
        return
      }
      if (url.pathname === '/api/third-party') {
        sendJson(response, 200, {
          thirdParty: {
            configured: false,
            enabled: false,
            ack: false,
            host: null,
            updatedAt: null,
            source: null
          }
        })
        return
      }
      if (url.pathname === '/api/resolve' && request.method === 'POST') {
        for await (const chunk of request) {
          void chunk
        }
        sendJson(response, 202, {
          job: {
            id: 'job_mock',
            status: 'queued',
            progress: 0,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            error: null,
            result: null
          }
        })
        return
      }
      if (url.pathname === '/api/jobs/job_mock/events') {
        response.writeHead(200, {
          'content-type': 'application/x-ndjson; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          ...corsHeaders()
        })
        const resolving = { ...readyJob(), status: 'resolving', progress: 0, result: null }
        const downloading = {
          ...readyJob(),
          status: 'downloading',
          progress: 55,
          result: null
        }
        response.write(`${JSON.stringify({ job: resolving })}\n`)
        setTimeout(() => {
          response.write(`${JSON.stringify({ job: downloading })}\n`)
        }, 300)
        setTimeout(() => {
          response.write(`${JSON.stringify({ job: readyJob() })}\n`)
          response.end()
        }, 900)
        return
      }
      if (url.pathname === '/api/jobs/job_mock') {
        if (request.method === 'DELETE') {
          response.writeHead(204, corsHeaders())
          response.end()
          return
        }
        sendJson(response, 200, { job: readyJob() })
        return
      }
      if (url.pathname === '/api/jobs/job_mock/file') {
        response.writeHead(200, {
          'content-type': url.searchParams.get('index') === '1' ? 'audio/mp4' : 'video/mp4',
          'content-length': String(MOCK_VIDEO.length),
          ...corsHeaders()
        })
        response.end(MOCK_VIDEO)
        return
      }
      if (url.pathname === '/api/jobs/job_mock/cover') {
        response.writeHead(200, {
          'content-type': 'image/png',
          'content-length': String(MOCK_PNG.length),
          ...corsHeaders()
        })
        response.end(MOCK_PNG)
        return
      }

      sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'mock not found' } })
    })
    mockServer.once('error', reject)
    mockServer.listen(MOCK_PORT, '127.0.0.1', resolve)
  })
}

function stopMockServer() {
  return new Promise((resolve) => {
    if (!mockServer) return resolve()
    mockServer.close(() => resolve())
  })
}

async function isUp(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) })
    return response.ok
  } catch {
    return false
  }
}

async function ensurePreview() {
  if (await isUp(APP_URL)) return null
  const child = spawn(
    'pnpm',
    ['exec', 'vite', 'preview', '--host', '127.0.0.1', '--port', APP_PORT, '--strictPort'],
    { cwd: process.cwd(), stdio: 'ignore' }
  )
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await isUp(APP_URL)) return child
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  child.kill('SIGTERM')
  throw new Error(`App 预览服务没有启动：${APP_URL}`)
}

async function main() {
  if (!existsSync(`${SHOT_DIR}`)) mkdirSync(SHOT_DIR, { recursive: true })
  if (!existsSync('dist/index.html'))
    throw new Error('缺少 dist/index.html，请先运行 pnpm -C apps/android/ui build')

  await startMockServer()
  preview = await ensurePreview()

  const browser = await chromium.launch()
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write']
  })
  const page = await context.newPage()
  const consoleErrors = []
  page.on('console', (message) => {
    // 主题高级样式被沙箱拒掉时只是一条 warning，但整段样式会被丢弃，按错误处理
    if (message.type() === 'error' || message.text().startsWith('[theme]')) {
      consoleErrors.push(message.text())
      console.error('[console]', message.text())
    }
  })
  page.on('pageerror', (error) => {
    consoleErrors.push(error.message)
    console.error('[pageerror]', error.message)
  })

  try {
    await page.addInitScript(
      ([baseUrl, token]) => {
        try {
          window.ToolboxNative = {
            saveUrl(url, name) {
              window.__saved = window.__saved ?? []
              window.__saved.push({ url, name })
            }
          }
          localStorage.setItem(
            'toolbox:resolver',
            JSON.stringify({
              baseUrl,
              token,
              maxHeight: 0,
              fileNameTemplate: {
                video: '{platform}_{author}_{title}_{pubdate}_{resolution}',
                images: '{platform}_{author}_{title}_{pubdate}_{resolution}_{index}',
                live: '{platform}_{author}_{title}_{pubdate}_{resolution}_live{index}'
              }
            })
          )
        } catch {
          /* 忽略 */
        }
      },
      [MOCK_URL, TOKEN]
    )

    await page.goto(APP_URL, { waitUntil: 'load' })
    await page.getByRole('heading', { level: 1, name: '视频解析' }).waitFor()
    await page.getByText('解析服务已连接 · v0.1.0-mock').waitFor()
    console.log('✓ App 启动后自动连接本地接口（冒烟用 mock 服务）')

    await page.getByRole('button', { name: '设置', exact: true }).click()
    const settingsDialog = page.getByRole('dialog', { name: '解析服务' })
    await settingsDialog.waitFor()
    assert(
      (await settingsDialog.getByRole('textbox', { name: '服务地址' }).count()) === 0,
      'App 设置不应要求填写服务地址'
    )
    assert(
      (await settingsDialog.getByRole('textbox', { name: '访问 Token' }).count()) === 0,
      'App 设置不应要求填写 Token'
    )
    assert((await settingsDialog.getByLabel('画质上限').inputValue()) === '0', '画质默认最高')
    assert(
      (await settingsDialog.getByLabel('下载历史保留时间').inputValue()) === '30',
      '历史默认保留 30 天'
    )
    await settingsDialog.getByRole('button', { name: 'Cookie 配置', exact: true }).click()
    await page
      .getByRole('dialog', { name: 'Cookie 配置' })
      .getByRole('button', { name: '完成' })
      .click()
    await settingsDialog.getByRole('button', { name: '文件名模板', exact: true }).click()
    const templateDialog = page.getByRole('dialog', { name: '文件名模板' })
    await templateDialog.waitFor()
    assert(
      (await templateDialog.locator('.media-template-preview').innerText()).includes('示例作品'),
      '模板预览应显示示例文件名'
    )
    await templateDialog.getByRole('button', { name: '取消' }).click()

    await settingsDialog.getByRole('button', { name: '取消' }).click()
    console.log('✓ App 解析设置只保留画质、历史、Cookie、第三方和文件名模板，地址与 Token 自动配置')

    const shareInput = page.getByRole('textbox', { name: '分享文案' })
    await shareInput.fill('冒烟测试 https://v.douyin.com/mock/')
    await page.getByRole('button', { name: '解析', exact: true }).click()
    await page.getByRole('progressbar', { name: '解析进度' }).waitFor()
    await page.getByRole('heading', { level: 2, name: '冒烟测试视频' }).waitFor()
    assert(
      (await page.locator('.media-meta').innerText()).startsWith('@测试作者'),
      '结果元信息应以作者开头'
    )
    assert((await page.locator('.media-row').count()) >= 3, '结果应包含封面、视频和音频')
    assert((await page.getByText('音频（AAC_抽轨）').count()) === 1, '完整模式应显示抽轨音频行')

    const videoLink = page.getByRole('link', { name: /^下载视频/ }).first()
    const href = await videoLink.getAttribute('href')
    const fileName = await videoLink.getAttribute('download')
    assert(href?.startsWith(MOCK_URL), `下载链接应指向 App 内置服务：${href}`)
    assert(href?.includes('name='), `下载链接应带上文件名：${href}`)
    assert(fileName?.endsWith('.mp4'), `下载文件名异常：${fileName}`)

    await videoLink.click()
    const saved = await page.evaluate(() => window.__saved ?? [])
    assert(saved.length === 1, `原生保存桥应被调用一次：${JSON.stringify(saved)}`)
    assert(saved[0]?.name.endsWith('.mp4'), `传给原生保存的名字缺后缀：${saved[0]?.name}`)
    assert(saved[0]?.url.startsWith(MOCK_URL), `保存的 URL 异常：${saved[0]?.url}`)
    console.log('✓ 解析、进度、完整结果与原生保存桥正常')

    await page.getByRole('button', { name: '历史', exact: true }).click()
    const historyDialog = page.getByRole('dialog', { name: '下载历史' })
    await historyDialog.waitFor()
    assert((await historyDialog.locator('.history-row').count()) === 1, '完成的任务应写入历史')
    await historyDialog.getByRole('button', { name: '关闭下载历史' }).click()
    console.log('✓ 下载历史自动记录')

    const tabbar = page.locator('.app-tabbar')
    assert((await tabbar.getByRole('link').count()) === 4, '底部应有 4 个导航按钮')

    // 书签页：添加书签，数据写入共享的 bookmark 存储
    await tabbar.getByRole('link', { name: '书签' }).click()
    await page.getByRole('heading', { level: 1, name: '书签' }).waitFor()
    await page
      .locator('.bookmark-tools')
      .getByRole('button', { name: '添加书签', exact: true })
      .click()
    const addBookmarkDialog = page.getByRole('dialog', { name: '添加书签' })
    await addBookmarkDialog.getByLabel('书签名称').fill('App 书签')
    await addBookmarkDialog.getByLabel('地址').fill('https://app.example.com')
    await addBookmarkDialog.getByRole('button', { name: '添加', exact: true }).click()
    await page.locator('.bookmark-name').filter({ hasText: 'App 书签' }).waitFor()
    console.log('✓ App 书签页：文件夹 / 书签列表与新增可用')

    // 工具页：JSON 格式化
    await tabbar.getByRole('link', { name: '工具' }).click()
    await page.getByRole('heading', { level: 1, name: '工具' }).waitFor()
    await page.getByRole('link', { name: /JSON 格式化/ }).click()
    await page.getByRole('heading', { level: 1, name: 'JSON 格式化' }).waitFor()
    await page.getByLabel('JSON 输入').fill('{"b":2,"a":1}')
    await page.getByRole('button', { name: '格式化', exact: true }).click()
    const jsonOutput = await page.getByLabel('JSON 输出').innerText()
    assert(jsonOutput.includes('"a": 1'), `JSON 格式化输出异常：${jsonOutput}`)
    console.log('✓ 工具页：JSON 格式化可用')

    // 设置页：账号、书签同步、Cookie 同步入口
    await tabbar.getByRole('link', { name: '设置' }).click()
    await page.getByRole('heading', { level: 1, name: '设置' }).waitFor()
    assert(
      (await page.getByRole('textbox', { name: '邮箱' }).count()) === 1,
      '设置页缺少登录邮箱输入框'
    )
    assert(
      (await page.getByLabel('书签同步').innerText()).includes('Web'),
      '设置页没有说明书签与 Web 共用'
    )
    assert((await page.getByLabel('平台 Cookie 同步').count()) === 1, '设置页缺少 Cookie 同步区域')

    // 外观：五个操作常驻，没选主题时只留新建和安装
    const actionState = () =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll('.appearance-action')).map((button) => ({
          label: button.textContent?.trim(),
          disabled: button.disabled
        }))
      )
    assert.deepEqual(
      (await actionState()).map((item) => item.label),
      ['编辑', '另存', '新建', '安装', '导出'],
      '主题操作按钮不是五个（编辑 / 另存 / 新建 / 安装 / 导出）'
    )
    assert.deepEqual(
      (await actionState()).map((item) => item.disabled),
      [true, true, false, false, true],
      '默认主题下主题操作的禁用状态不对'
    )

    // 外观：内置主题独立、自定义主题独立叠加
    await page.getByRole('button', { name: '深色' }).click()
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      'dark',
      '切换到深色后 data-theme 不正确'
    )
    await page.getByRole('button', { name: '浅色' }).click()
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      'light',
      '切换到浅色后 data-theme 不正确'
    )

    await page.getByLabel('选择自定义主题').selectOption({ label: '暖砂纸' })
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      'pack',
      '选择内置主题后没有切到 pack'
    )
    assert(
      await page.evaluate(() =>
        Boolean(document.getElementById('toolbox-custom-theme')?.textContent?.includes('#f7f3ea'))
      ),
      '内置主题没有写入 style'
    )
    assert.deepEqual(
      (await actionState()).map((item) => item.disabled),
      [true, false, false, false, false],
      '选中内置主题后，编辑应禁用、另存和导出应可用'
    )

    // 像素主题包自带字体：字体文件要真的加载进来
    await page.getByLabel('选择自定义主题').selectOption({ label: '像素（深）' })
    assert(
      await page.evaluate(() => {
        const style = getComputedStyle(document.body)
        return (
          style.backgroundImage.includes('conic-gradient') &&
          style.backgroundSize.replace(/\s+/g, ' ') === '16px 16px'
        )
      }),
      '像素主题没有铺上棋盘格底纹'
    )

    // 面板、按钮、输入框、代码区都要是抖动面，不能有大块实心
    const dithered = await page.evaluate(() => {
      const pick = (selector) => {
        const element = document.querySelector(selector)
        return element ? getComputedStyle(element).backgroundImage : ''
      }
      return {
        card: pick('.settings-card'),
        button: pick('.appearance-action'),
        select: pick('.appearance-select-wrap select'),
        primary: pick('.btn-primary')
      }
    })
    for (const [name, image] of Object.entries(dithered)) {
      if (!image) continue
      assert(image.includes('conic-gradient'), `像素主题的 ${name} 没有铺抖动底纹：${image}`)
    }

    // 代码区（任意路由都能命中 .code-area 规则）：像素字体 + 抖动底
    const codeFont = await page.evaluate(() => {
      const area = document.createElement('textarea')
      area.className = 'code-area'
      document.body.appendChild(area)
      const style = getComputedStyle(area)
      const result = {
        family: style.fontFamily,
        size: style.fontSize,
        image: style.backgroundImage
      }
      area.remove()
      return result
    })
    assert(
      codeFont.family.includes('Fusion Pixel') && codeFont.size === '16px',
      `代码区没有用像素字体：${JSON.stringify(codeFont)}`
    )
    assert(codeFont.image.includes('conic-gradient'), `代码区没有铺抖动底纹：${codeFont.image}`)

    // 表单控件也是像素字体
    const fieldFont = await page.evaluate(() => {
      const field = document.querySelector(
        '.settings-page input[type="email"], .settings-page input'
      )
      return field ? getComputedStyle(field).fontFamily : ''
    })
    assert(fieldFont.includes('Fusion Pixel'), `设置页输入框没有用像素字体：${fieldFont}`)
    await page.waitForFunction(() =>
      getComputedStyle(document.body).fontFamily.includes('Fusion Pixel')
    )
    await page.waitForFunction(() =>
      Array.from(document.fonts).some(
        (face) => face.family.includes('Fusion Pixel') && face.status === 'loaded'
      )
    )
    assert(
      await page.evaluate(() =>
        document.fonts.check('16px "Fusion Pixel 12px Proportional SC"', '视频解析')
      ),
      '像素字体没有覆盖中文'
    )

    // 内置包导出时要把字体二进制一起打进去
    const fontPackDownload = page.waitForEvent('download')
    await page.getByRole('button', { name: '导出' }).click()
    const fontPackPath = await (await fontPackDownload).path()
    assert(
      statSync(fontPackPath).size > 500_000,
      `像素主题包没有带上字体：${statSync(fontPackPath).size} 字节`
    )

    // 内置主题可以另存为可编辑副本，字体跟着引用走
    await page.getByRole('button', { name: '另存' }).click()
    await page.waitForFunction(() => {
      const select = document.querySelector('select[aria-label="选择自定义主题"]')
      return Boolean(
        select?.value.startsWith('pack:pack-') &&
        getComputedStyle(document.body).fontFamily.includes('Fusion Pixel')
      )
    })
    assert(
      await page
        .getByLabel('选择自定义主题')
        .evaluate((element) =>
          Array.from(element.options).some(
            (option) =>
              option.textContent?.trim() === '像素（深） 副本' &&
              option.parentElement?.label === '我的主题'
          )
        ),
      '另存的副本没有进「我的主题」分组'
    )

    await page.getByRole('button', { name: '编辑' }).click()
    const copyDialog = page.getByRole('dialog', { name: '编辑自定义主题' })
    await copyDialog.waitFor()
    assert(
      (await copyDialog.locator('textarea.theme-textarea').inputValue()).includes(
        '--font-family: Fusion Pixel 12px Proportional SC;'
      ),
      '另存的副本丢了字体声明'
    )
    await copyDialog.getByRole('button', { name: '删除主题' }).click()
    await copyDialog.getByRole('button', { name: '确认删除' }).click()
    await page.waitForFunction(() => {
      const select = document.querySelector('select[aria-label="选择自定义主题"]')
      if (!select) return false
      return Array.from(select.options).every(
        (option) => option.textContent?.trim() !== '像素（深） 副本'
      )
    })

    // 内置主题扩展：每个包都要真的换掉整站风格（底纹 + 字体 + 组件样式）
    assert.equal(
      await page
        .getByLabel('选择自定义主题')
        .evaluate(
          (element) =>
            Array.from(element.querySelectorAll('optgroup[label="内置主题"] option')).length
        ),
      8,
      '内置主题数量不对'
    )

    const builtinSkinChecks = [
      { label: '像素（浅）', token: '#eae4cc', font: 'Fusion Pixel' },
      { label: '赛博朋克（深）', token: '#22e3f5', font: 'monospace' },
      { label: '赛博朋克（浅）', token: '#f3f4ff', font: 'monospace' },
      { label: '中国风（深）', token: '#e0573a', font: 'serif' },
      { label: '中国风（浅）', token: '#b33a28', font: 'serif' }
    ]

    for (const check of builtinSkinChecks) {
      await page.getByLabel('选择自定义主题').selectOption({ label: check.label })
      await page.waitForFunction(
        (token) =>
          document.documentElement.dataset.theme === 'pack' &&
          Boolean(document.getElementById('toolbox-custom-theme')?.textContent?.includes(token)),
        check.token
      )
      const skin = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement)
        const button = document.querySelector('.btn')
        return {
          image: getComputedStyle(document.body).backgroundImage,
          font: getComputedStyle(document.body).fontFamily,
          shadow: button ? getComputedStyle(button).boxShadow : '',
          radius: root.getPropertyValue('--radius').trim()
        }
      })
      assert(
        skin.image.includes('repeating-linear-gradient'),
        `${check.label} 没有铺底纹：${skin.image}`
      )
      assert(skin.font.includes(check.font), `${check.label} 的字体不对：${skin.font}`)
      assert(skin.shadow && skin.shadow !== 'none', `${check.label} 没有套上按钮样式`)
      assert(skin.radius, `${check.label} 没有写入圆角变量`)
    }

    await page.getByRole('button', { name: '浅色' }).click()
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      'light',
      '切回浅色后 data-theme 不正确'
    )

    await page.getByRole('button', { name: '新建' }).click()
    const themeDialog = page.getByRole('dialog', { name: '新建自定义主题' })
    await themeDialog.waitFor()
    const defaultTokens = await themeDialog.locator('textarea.theme-textarea').inputValue()
    const defaultLines = defaultTokens.split('\n').filter((line) => line.startsWith('--'))
    assert(
      defaultLines.length === 38,
      `新建主题没有默认展示全部变量（实际 ${defaultLines.length} 个）`
    )
    assert(
      defaultTokens.includes('/* 主题名称:') && defaultTokens.includes('--density:'),
      '新建主题的默认内容不完整'
    )
    await themeDialog
      .locator('textarea.theme-textarea')
      .fill(
        '/* 主题名称: 冒烟主题 */\n--primary: #ff7a45; /* 主色 */\n--on-primary: #ffffff;\n--font-size: 18px;'
      )
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      'preview',
      '编辑主题时没有实时预览'
    )
    await themeDialog.getByRole('button', { name: '复制代码' }).click()
    assert(
      (await themeDialog.locator('.theme-ai-notice').innerText()).includes('已复制'),
      '复制主题代码没有成功提示'
    )
    await themeDialog.getByRole('button', { name: '问 AI' }).click()
    const aiPrompt = await page.evaluate(() => navigator.clipboard.readText())
    assert(aiPrompt.includes('/* 主题名称: 夜间橙 */'), 'AI 提示词没有给出主题模板')
    assert(
      aiPrompt.includes('--bg: #f5f7fa; /* 必填：') &&
        aiPrompt.includes('--on-primary: #ffffff; /* 必填：'),
      'AI 提示词的基础变量没有带行尾注释'
    )
    assert(
      aiPrompt.includes('--density: 1; /* 可选：') &&
        aiPrompt.includes('--radius-pill: 999px; /* 可选：'),
      'AI 提示词的可选变量没有带行尾注释'
    )
    await themeDialog.getByRole('button', { name: '保存主题' }).click()
    // 保存要写 IndexedDB，等真正生效再断言
    await page.waitForFunction(() => {
      const style = document.getElementById('toolbox-custom-theme')?.textContent ?? ''
      return document.documentElement.dataset.theme === 'pack' && style.includes('#ff7a45')
    })
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      'pack',
      '保存自定义主题后没有切到 pack'
    )
    assert(
      await page.evaluate(() =>
        Boolean(
          document
            .getElementById('toolbox-custom-theme')
            ?.textContent?.includes('--primary: #ff7a45')
        )
      ),
      '自定义主题没有写入 style'
    )
    assert(
      await page.evaluate(
        () => parseFloat(getComputedStyle(document.querySelector('.tool-title h1')).fontSize) > 28
      ),
      '自定义主题字号没有作用到页面标题'
    )

    // 扩展变量：圆角 / 密度 / 字距 / 字体 / 遮罩 / color-scheme
    await page.getByRole('button', { name: '编辑' }).click()
    const tokensDialog = page.getByRole('dialog', { name: '编辑自定义主题' })
    await tokensDialog.waitFor()
    await tokensDialog
      .locator('textarea.theme-textarea')
      .fill(
        [
          '/* 主题名称: 冒烟主题 */',
          '--bg: #0d1117;',
          '--surface: #161b22;',
          '--text: #e6edf3;',
          '--primary: #f0883e;',
          '--radius-sm: 4px;',
          '--density: 1.05;',
          '--letter-spacing: -0.005em;',
          '--font-family: serif;',
          '--overlay: rgba(0, 0, 0, 0.8);',
          '--border-width: 3px;',
          '--weight-base: 700;',
          '--line-height-scale: 0.9;',
          '--icon-stroke: 3;',
          '--bg-image: linear-gradient(180deg, #0d1117 0%, #17233a 100%);',
          '--bar-bg: rgb(20, 30, 44);',
          '--motion-scale: 0.5;'
        ].join('\n')
      )
    const themeMetrics = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement)
      const card = document.querySelector('.settings-page .settings-card')
      const layer = document.querySelector('.dialog-layer')
      const title = document.querySelector('.tool-title h1')
      const button = document.querySelector('.btn')
      const icon = document.querySelector('.lucide')
      const bar = document.querySelector('.app-tabbar')
      const body = getComputedStyle(document.body)
      return {
        scheme: root.colorScheme,
        font: body.fontFamily,
        cardGap: card ? getComputedStyle(card).marginBottom : '',
        overlay: layer ? getComputedStyle(layer).backgroundColor : '',
        letter: title ? getComputedStyle(title).letterSpacing : '',
        radius: button ? getComputedStyle(button).borderTopLeftRadius : '',
        borderWidth: button ? getComputedStyle(button).borderTopWidth : '',
        weight: button ? getComputedStyle(button).fontWeight : '',
        lineHeight: body.lineHeight,
        stroke: icon ? getComputedStyle(icon).strokeWidth : '',
        bgImage: body.backgroundImage,
        barBg: bar ? getComputedStyle(bar).backgroundColor : '',
        transition: button ? getComputedStyle(button).transitionDuration : ''
      }
    })
    assert.equal(themeMetrics.scheme, 'dark', '深色自定义主题没有自动切换 color-scheme')
    assert(themeMetrics.font.includes('serif'), '--font-family: serif 没有作用到正文')
    assert.equal(themeMetrics.radius, '4px', '--radius-sm 没有作用到按钮')
    assert.equal(themeMetrics.cardGap, '12.6px', '--density 没有作用到间距')
    assert.equal(themeMetrics.overlay, 'rgba(0, 0, 0, 0.8)', '--overlay 没有作用到弹层遮罩')
    assert(Math.abs(parseFloat(themeMetrics.letter)) < 0.5, '--letter-spacing 没有作用到页面标题')
    assert.equal(themeMetrics.borderWidth, '3px', '--border-width 没有作用到按钮边框')
    assert.equal(themeMetrics.weight, '700', '--weight-base 没有作用到按钮字重')
    assert(themeMetrics.bgImage.includes('linear-gradient'), '--bg-image 没有作用到页面背景')
    assert.equal(themeMetrics.barBg, 'rgb(20, 30, 44)', '--bar-bg 没有作用到导航栏')
    assert.equal(themeMetrics.stroke, '3px', '--icon-stroke 没有作用到图标')
    assert(
      themeMetrics.transition.includes('0.075s'),
      `--motion-scale 没有作用到过渡时长：${themeMetrics.transition}`
    )
    assert(
      parseFloat(themeMetrics.lineHeight) < 24,
      `--line-height-scale 没有作用到行高：${themeMetrics.lineHeight}`
    )
    await tokensDialog.getByRole('button', { name: '取消' }).click()

    // 非法变量要被拦住
    const invalidTokens = [
      { tokens: '--nope: 1;', expect: '不支持变量' },
      { tokens: '--density: 1.4;', expect: '0.95 到 1.05' },
      { tokens: '--font-family: 微软雅黑;', expect: 'sans / serif / mono' },
      { tokens: '--bg: var(--text);', expect: '不允许的内容' },
      { tokens: '--font-size: 10vw;', expect: '固定字号' },
      { tokens: '--bg-image: url(https://x/y.png);', expect: '不允许的内容' },
      { tokens: '--bg-image: image-set("a.png" 1x);', expect: '渐变' },
      { tokens: '--border-width: 9px;', expect: '0 到 4px' },
      { tokens: '--motion-scale: 3;', expect: '0 到 1.5' }
    ]
    for (const item of invalidTokens) {
      await page.getByRole('button', { name: '新建' }).click()
      const dialog = page.getByRole('dialog', { name: '新建自定义主题' })
      await dialog.waitFor()
      await dialog.locator('textarea.theme-textarea').fill(item.tokens)
      await dialog.getByRole('button', { name: '保存主题' }).click()
      const message = await dialog.locator('.theme-error').innerText()
      assert(message.includes(item.expect), `非法主题 ${item.tokens} 的提示不正确：${message}`)
      await dialog.getByRole('button', { name: '取消' }).click()
    }
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      'pack',
      '取消编辑后没有回到原主题'
    )

    // 安装 .tooltheme 主题包 → 生效 → 导出 → 卸载
    await page.setInputFiles('input.appearance-file-input', themePackFile())
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'pack')
    assert(
      await page.evaluate(() =>
        Boolean(document.getElementById('toolbox-custom-theme')?.textContent?.includes('#101820'))
      ),
      '安装主题包后没有生效'
    )
    assert(
      await page
        .getByLabel('选择自定义主题')
        .evaluate((element) =>
          Array.from(element.options).some(
            (option) =>
              option.textContent?.trim() === '测试主题包' &&
              option.parentElement?.label === '已安装'
          )
        ),
      '已安装主题包没有出现在下拉列表'
    )
    assert(
      (await page.locator('.appearance-pack-item').first().innerText()).includes('v1.2.3'),
      '已安装主题包没有显示版本'
    )
    assert(
      (await page.locator('.appearance-pack-item').first().innerText()).includes('冒烟'),
      '已安装主题包没有显示作者'
    )
    assert(
      (await page.locator('.appearance-empty').last().innerText()).includes('共占'),
      '已安装列表没有显示占用汇总'
    )

    // 同 ID 再装一次要问一声，不能悄悄覆盖
    await page.setInputFiles('input.appearance-file-input', themePackFile())
    const updateDialog = page.getByRole('dialog', { name: '更新主题包' })
    await updateDialog.waitFor()
    assert(
      (await updateDialog.innerText()).includes('要用新文件里的 v1.2.3 覆盖吗'),
      '覆盖更新弹窗没有说明版本'
    )
    await updateDialog.getByRole('button', { name: '取消' }).click()
    assert(
      await page
        .getByLabel('选择自定义主题')
        .evaluate((element) =>
          Array.from(element.options).some((option) => option.textContent?.trim() === '测试主题包')
        ),
      '取消覆盖后主题包被删掉了'
    )

    // 确认覆盖要能更新版本
    await page.setInputFiles(
      'input.appearance-file-input',
      themePackFile({ version: '1.3.0', tokens: { '--bg': '#0b1220', '--text': '#ffffff' } })
    )
    await page.getByRole('dialog', { name: '更新主题包' }).waitFor()
    await page
      .getByRole('dialog', { name: '更新主题包' })
      .getByRole('button', { name: '覆盖更新' })
      .click()
    await page.waitForFunction(() =>
      Boolean(document.querySelector('.appearance-pack-item')?.textContent?.includes('v1.3.0'))
    )
    assert(
      (await page.locator('.appearance-pack-item').first().innerText()).includes('v1.3.0'),
      '覆盖更新后版本没有变'
    )

    // 路径穿越 / 未知文件 / 非法变量 / 缺字体都要拒绝
    for (const [kind, expect] of [
      ['traversal', '不安全的路径'],
      ['unknown', '不需要的文件'],
      ['token', '不合法'],
      ['no-font', '缺少字体文件']
    ]) {
      await page.setInputFiles('input.appearance-file-input', brokenThemePack(kind))
      await page.waitForFunction(
        (text) => Boolean(document.querySelector('.app-toast')?.textContent?.includes(text)),
        expect
      )
    }
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      'pack',
      '安装非法主题包后主题被改掉了'
    )

    const packDownload = page.waitForEvent('download')
    await page.getByRole('button', { name: '导出' }).click()
    assert.equal(
      (await packDownload).suggestedFilename(),
      '测试主题包-1.3.0.tooltheme',
      '导出的主题包文件名不正确'
    )

    await page.getByRole('button', { name: '卸载' }).click()
    await page.getByRole('button', { name: '确认卸载' }).click()
    await page.waitForFunction(() => {
      const select = document.querySelector('select[aria-label="选择自定义主题"]')
      if (!select) return false
      return Array.from(select.options).every(
        (option) => option.textContent?.trim() !== '测试主题包'
      )
    })
    assert(
      await page
        .getByLabel('选择自定义主题')
        .evaluate((element) =>
          Array.from(element.options).every((option) => option.textContent?.trim() !== '测试主题包')
        ),
      '卸载后主题包仍在下拉列表'
    )
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light')
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      'light',
      '卸载当前主题包后没有回到默认主题'
    )

    // 同名主题自动加序号，不出现两个同名项
    await page.getByRole('button', { name: '新建' }).click()
    const duplicateDialog = page.getByRole('dialog', { name: '新建自定义主题' })
    await duplicateDialog.waitFor()
    await duplicateDialog
      .locator('textarea.theme-textarea')
      .fill('/* 主题名称: 冒烟主题 */\n--primary: #22c55e;\n--on-primary: #06210f;')
    await duplicateDialog.getByRole('button', { name: '保存主题' }).click()
    await page.waitForFunction(() => {
      const select = document.querySelector('select[aria-label="选择自定义主题"]')
      if (!select) return false
      return Array.from(select.options).some(
        (option) => option.textContent?.trim() === '冒烟主题 2'
      )
    })
    const themeSelect = page.getByLabel('选择自定义主题')
    assert(
      await themeSelect.evaluate((element) =>
        Array.from(element.options).some((option) => option.textContent?.trim() === '冒烟主题 2')
      ),
      '同名自定义主题没有自动加序号'
    )
    await page.getByRole('button', { name: '编辑' }).click()
    const duplicateEditDialog = page.getByRole('dialog', { name: '编辑自定义主题' })
    await duplicateEditDialog.waitFor()
    await duplicateEditDialog.getByRole('button', { name: '删除主题' }).click()
    await duplicateEditDialog.getByRole('button', { name: '确认删除' }).click()
    await page.waitForFunction(() => {
      const select = document.querySelector('select[aria-label="选择自定义主题"]')
      if (!select) return false
      return Array.from(select.options).every(
        (option) => option.textContent?.trim() !== '冒烟主题 2'
      )
    })
    assert(
      await themeSelect.evaluate((element) =>
        Array.from(element.options).every((option) => option.textContent?.trim() !== '冒烟主题 2')
      ),
      '同名测试主题没有删除'
    )

    await page.getByRole('button', { name: '浅色' }).click()
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      'light',
      '切回浅色后 data-theme 不正确'
    )
    assert.equal(
      await page.evaluate(() => document.getElementById('toolbox-custom-theme')?.textContent ?? ''),
      '',
      '切回内置浅色后自定义主题仍残留'
    )
    await page.getByRole('button', { name: '深色' }).click()
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      'dark',
      '切回深色后 data-theme 不正确'
    )
    assert.equal(
      await page.evaluate(() => document.getElementById('toolbox-custom-theme')?.textContent ?? ''),
      '',
      '切回内置深色后自定义主题仍残留'
    )

    await themeSelect.selectOption({ label: '冒烟主题' })
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      'pack',
      '选择自定义主题后没有切到 pack'
    )
    await page.screenshot({ path: `${SHOT_DIR}/smoke-app-settings.png`, fullPage: true })

    await page.getByRole('button', { name: '编辑' }).click()
    const editDialog = page.getByRole('dialog', { name: '编辑自定义主题' })
    await editDialog.waitFor()
    await editDialog.getByRole('button', { name: '删除主题' }).click()
    await editDialog.getByRole('button', { name: '确认删除' }).click()
    await page.waitForFunction(() => {
      const select = document.querySelector('select[aria-label="选择自定义主题"]')
      if (!select) return false
      return Array.from(select.options).every((option) => option.textContent?.trim() !== '冒烟主题')
    })
    assert(
      await page
        .getByLabel('选择自定义主题')
        .evaluate((element) =>
          Array.from(element.options).every((option) => option.textContent?.trim() !== '冒烟主题')
        ),
      '自定义主题没有删除'
    )
    // 高级样式：安装带 css 的主题包要真正生效，并且只作用于外观
    await page.setInputFiles(
      'input.appearance-file-input',
      themePackFile({
        id: 'fixture-css',
        name: '样式包',
        css: '.btn { border-radius: 0; box-shadow: 3px 3px 0 #000000; }\n.app-tab { background: rgb(1, 2, 3); }'
      })
    )
    await page.waitForFunction(() => {
      const button = document.querySelector('.btn')
      return Boolean(button && getComputedStyle(button).borderTopLeftRadius === '0px')
    })
    // 导航栏背景有 0.15s 过渡，等它走完再断言
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('.app-tab')).backgroundColor === 'rgb(1, 2, 3)'
    )
    assert.equal(
      await page.evaluate(
        () => getComputedStyle(document.querySelector('.app-tab')).backgroundColor
      ),
      'rgb(1, 2, 3)',
      '主题包的高级样式没有压过组件自己的样式'
    )
    await page.getByRole('button', { name: '卸载' }).click()
    await page.getByRole('button', { name: '确认卸载' }).click()
    await page.waitForFunction(() => {
      const select = document.querySelector('select[aria-label="选择自定义主题"]')
      if (!select) return false
      return Array.from(select.options).every((option) => option.textContent?.trim() !== '样式包')
    })

    // 字体是全局资源：装包 → 别的主题能直接引用 → 卸载后回收
    await page.setInputFiles(
      'input.appearance-file-input',
      themePackFile({ id: 'fixture-font', name: '字体包', withFont: true })
    )
    await page.waitForFunction(() =>
      Array.from(document.fonts).some(
        (face) => face.family === 'Fixture Pixel' && face.status === 'loaded'
      )
    )

    await page.getByRole('button', { name: '新建' }).click()
    const fontDialog = page.getByRole('dialog', { name: '新建自定义主题' })
    await fontDialog.waitFor()
    await fontDialog
      .locator('textarea.theme-textarea')
      .fill(
        '/* 主题名称: 复用字体 */\n--bg: #111827;\n--text: #ffffff;\n--font-family: Fixture Pixel;'
      )
    await fontDialog.getByRole('button', { name: '保存主题' }).click()
    await page.waitForFunction(() => {
      const select = document.querySelector('select[aria-label="选择自定义主题"]')
      return Boolean(
        select?.value.startsWith('pack:pack-') &&
        getComputedStyle(document.body).fontFamily.includes('Fixture Pixel')
      )
    })

    await page.getByRole('button', { name: '编辑' }).click()
    const reuseDialog = page.getByRole('dialog', { name: '编辑自定义主题' })
    await reuseDialog.waitFor()
    await reuseDialog.getByRole('button', { name: '删除主题' }).click()
    await reuseDialog.getByRole('button', { name: '确认删除' }).click()
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light')

    await page.getByRole('button', { name: '卸载' }).click()
    await page.getByRole('button', { name: '确认卸载' }).click()
    await page.waitForFunction(() => {
      const select = document.querySelector('select[aria-label="选择自定义主题"]')
      if (!select) return false
      return Array.from(select.options).every((option) => option.textContent?.trim() !== '字体包')
    })

    // 字体已经没人用了，应该被回收：再引用同一个族名会被拒绝
    await page.getByRole('button', { name: '新建' }).click()
    const goneDialog = page.getByRole('dialog', { name: '新建自定义主题' })
    await goneDialog.waitFor()
    await goneDialog
      .locator('textarea.theme-textarea')
      .fill('--bg: #111827;\n--font-family: Fixture Pixel;')
    await goneDialog.getByRole('button', { name: '保存主题' }).click()
    const fontGone = await goneDialog.locator('.theme-error').innerText()
    assert(fontGone.includes('sans / serif / mono'), `卸载后字体没有被回收：${fontGone}`)
    await goneDialog.getByRole('button', { name: '取消' }).click()

    // 变量和高级样式在同一个输入框：非法属性要拦住，合法样式能保存生效
    await page.getByRole('button', { name: '新建' }).click()
    const cssDialog = page.getByRole('dialog', { name: '新建自定义主题' })
    await cssDialog.waitFor()
    await cssDialog
      .locator('textarea.theme-textarea')
      .fill(
        '/* 主题名称: 样式主题 */\n--bg: #101820;\n--text: #ffffff;\n\n.btn { position: fixed; }'
      )
    await cssDialog.getByRole('button', { name: '保存主题' }).click()
    const cssError = await cssDialog.locator('.theme-error').innerText()
    assert(cssError.includes('不支持的属性 position'), `非法高级样式没有拦住：${cssError}`)

    // 新提示词要同时覆盖变量和高级样式
    await cssDialog.getByRole('button', { name: '问 AI' }).click()
    const cssPrompt = await page.evaluate(() => navigator.clipboard.readText())
    assert(
      cssPrompt.includes('.settings-card') && cssPrompt.includes('box-shadow'),
      'AI 提示词没有列出可用选择器和属性'
    )
    assert(
      cssPrompt.includes('先一次性列出下面 6 个问题') &&
        cssPrompt.includes('必须等我回答完') &&
        cssPrompt.includes('只输出一个 ```css 代码块'),
      'AI 提示词没有先问后答的工作方式'
    )

    await cssDialog
      .locator('textarea.theme-textarea')
      .fill(
        '/* 主题名称: 样式主题 */\n--bg: #101820;\n--text: #ffffff;\n\n.btn { border-radius: 6px; }'
      )
    await cssDialog.getByRole('button', { name: '保存主题' }).click()
    await page.waitForFunction(() => {
      const button = document.querySelector('.btn')
      return Boolean(
        button &&
        document.documentElement.dataset.theme === 'pack' &&
        getComputedStyle(button).borderTopLeftRadius === '6px'
      )
    })

    await page.getByRole('button', { name: '编辑' }).click()
    const cssEditDialog = page.getByRole('dialog', { name: '编辑自定义主题' })
    await cssEditDialog.waitFor()
    const editedSource = await cssEditDialog.locator('textarea.theme-textarea').inputValue()
    assert(
      editedSource.includes('border-radius: 6px') &&
        editedSource.indexOf('--bg:') < editedSource.indexOf('.btn'),
      '编辑主题时没有把变量和样式拼回同一段文本'
    )
    await cssEditDialog.getByRole('button', { name: '删除主题' }).click()
    await cssEditDialog.getByRole('button', { name: '确认删除' }).click()
    await page.waitForFunction(() => {
      const select = document.querySelector('select[aria-label="选择自定义主题"]')
      if (!select) return false
      return Array.from(select.options).every((option) => option.textContent?.trim() !== '样式主题')
    })

    // AI 整段回复（带说明 + 代码块）直接粘贴也能保存
    await page.getByRole('button', { name: '新建' }).click()
    const fenceDialog = page.getByRole('dialog', { name: '新建自定义主题' })
    await fenceDialog.waitFor()
    await fenceDialog
      .locator('textarea.theme-textarea')
      .fill(
        '这是我给你做的主题：\n\n```css\n/* 主题名称: 围栏主题 */\n--bg: #1a1030;\n--text: #ffffff;\n```\n\n想再暖一点随时说。'
      )
    await fenceDialog.getByRole('button', { name: '保存主题' }).click()
    await page.waitForFunction(() => {
      const style = document.getElementById('toolbox-custom-theme')?.textContent ?? ''
      return document.documentElement.dataset.theme === 'pack' && style.includes('#1a1030')
    })
    assert(
      await page
        .getByLabel('选择自定义主题')
        .evaluate((element) =>
          Array.from(element.options).some((option) => option.textContent?.trim() === '围栏主题')
        ),
      '带代码块的 AI 回复没有正确提取成主题'
    )
    await page.getByRole('button', { name: '编辑' }).click()
    const fenceEdit = page.getByRole('dialog', { name: '编辑自定义主题' })
    await fenceEdit.getByRole('button', { name: '删除主题' }).click()
    await fenceEdit.getByRole('button', { name: '确认删除' }).click()
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light')

    await page.getByRole('button', { name: '跟随系统' }).click()
    assert.equal(
      await page.getByRole('button', { name: '快速切换主题' }).count(),
      0,
      '设置页不应显示全局快捷主题按钮'
    )

    await page.getByRole('button', { name: '打开解析设置' }).click()
    const routedSettings = page.getByRole('dialog', { name: '解析服务' })
    await routedSettings.waitFor()
    await routedSettings.getByRole('button', { name: '取消' }).click()
    await page.waitForTimeout(300)
    assert(page.url().endsWith('#/media'), `打开解析设置后没有回到解析页：${page.url()}`)
    await page.getByRole('heading', { level: 2, name: '冒烟测试视频' }).waitFor()
    assert.equal(
      await page.getByRole('button', { name: '快速切换主题' }).count(),
      1,
      '解析页缺少全局快捷主题按钮'
    )
    console.log('✓ 设置页：账号 / 书签同步 / Cookie 同步 / 解析设置入口；切换页面保留解析结果')

    await page.screenshot({ path: `${SHOT_DIR}/smoke-app-media.png`, fullPage: true })
    assert(consoleErrors.length === 0, `浏览器控制台报错：\n${consoleErrors.join('\n')}`)
    console.log('✓ 无控制台报错')
    console.log('\nApp UI 冒烟测试全部通过。')
  } finally {
    await browser.close()
  }
}

try {
  await main()
} finally {
  await stopMockServer()
  preview?.kill('SIGTERM')
}
