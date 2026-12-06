import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildServer } from '../src/app.ts'
import type { PlatformAdapter } from '../src/platform.ts'

const adapter: PlatformAdapter = {
  id: 'douyin',
  hosts: ['douyin.com'],
  match(input) {
    return input.includes('mock-plan')
  },
  async resolve(_input, _signal, options) {
    assert.equal(options?.plan, true, '/api/plan 必须走计划模式')
    assert.equal(options?.direct, undefined, '/api/plan 不是浏览器直链模式')
    return {
      platform: 'douyin',
      kind: 'video',
      title: '计划视频',
      author: '作者',
      items: [
        {
          index: 0,
          kind: 'video',
          label: '1080p',
          fileNameBase: 'base',
          source: 'video-id',
          direct: {
            openUrl: 'https://cdn.example.com/video.mp4',
            fetchUrl: 'https://cdn.example.com/video.mp4',
            size: 2048
          }
        },
        {
          index: 1,
          kind: 'audio',
          label: '音频（AAC_抽轨）',
          fileNameBase: 'base_音频',
          source: 'video-id',
          extractFromBase: 'base'
        }
      ]
    }
  },
  download() {
    return Promise.reject(new Error('计划模式不应下载'))
  }
}

test('/api/plan 返回 MediaPlan，不创建任务', async () => {
  const app = buildServer({ token: 'test-token', adapters: [adapter] })
  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/plan',
      headers: {
        authorization: 'Bearer test-token',
        'content-type': 'application/json'
      },
      payload: {
        text: 'mock-plan',
        maxHeight: 1080,
        fileNameTemplate: { video: '{title}_{label}', images: '{title}_{index}' }
      }
    })

    assert.equal(response.statusCode, 200)
    const body = response.json() as {
      plan?: {
        planVersion: number
        format: string
        requiresMerge: boolean
        archiveBase: string | null
        assets: Array<{
          role: string
          fileName: string
          url: string | null
          extractFromIndex?: number
          hasAudio?: boolean
        }>
      }
      job?: unknown
      error?: unknown
    }
    assert.equal(body.error, undefined)
    assert.equal(body.job, undefined)
    assert.equal(body.plan?.planVersion, 1)
    assert.equal(body.plan?.format, 'progressive')
    assert.equal(body.plan?.requiresMerge, false)
    assert.equal(body.plan?.archiveBase, null)
    assert.equal(body.plan?.assets[0]?.fileName, '计划视频_1080p.mp4')
    assert.equal(body.plan?.assets[0]?.hasAudio, true)
    assert.equal(body.plan?.assets[1]?.url, null)
    assert.equal(body.plan?.assets[1]?.extractFromIndex, 0)
  } finally {
    await app.close()
  }
})

test('/api/plan 需要 Token', async () => {
  const app = buildServer({ token: 'test-token', adapters: [adapter] })
  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/plan',
      headers: { 'content-type': 'application/json' },
      payload: { text: 'mock-plan' }
    })
    assert.equal(response.statusCode, 401)
  } finally {
    await app.close()
  }
})
