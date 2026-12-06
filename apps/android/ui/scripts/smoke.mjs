import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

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
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    acceptDownloads: true
  })
  const consoleErrors = []
  page.on('console', (message) => {
    if (message.type() === 'error') {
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
    console.log('✓ App 启动后自动连接内置解析服务')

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

    await settingsDialog.getByRole('button', { name: '账号与同步', exact: true }).click()
    const accountDialog = page.getByRole('dialog', { name: '账号与同步' })
    await accountDialog.waitFor()
    assert(
      (await accountDialog.getByRole('textbox', { name: '邮箱' }).count()) === 1,
      '账号与同步弹窗缺少邮箱输入框'
    )
    assert(
      (await accountDialog.getByRole('textbox', { name: '密码' }).count()) === 1,
      '账号与同步弹窗缺少密码输入框'
    )
    assert(
      (await accountDialog.getByText('本机解析和下载不需要登录').count()) >= 1,
      '账号与同步弹窗没有说明本机模式无需登录'
    )
    await accountDialog.getByRole('button', { name: '关闭账号与同步' }).click()
    await settingsDialog.getByRole('button', { name: '取消' }).click()
    console.log('✓ App 设置只保留画质、历史、Cookie、第三方和文件名模板，地址与 Token 自动注入')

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
