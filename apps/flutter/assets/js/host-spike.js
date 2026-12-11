// 仅用于 Phase 0 Spike A：用假宿主验证 parse bundle 能在浏览器引擎里跑通。
// 正式实现（lib/capabilities/parse）不会使用这个文件。
;(function () {
  const jsonResponse = (payload) => ({
    status: 200,
    ok: true,
    url: 'https://api.bilibili.com/test',
    headers: { get: () => null, getSetCookie: () => [] },
    async text() {
      return JSON.stringify(payload)
    },
    async json() {
      return payload
    },
    async discard() {}
  })

  const routes = [
    [
      '/x/web-interface/view',
      {
        code: 0,
        data: {
          bvid: 'BV1test',
          aid: 1,
          title: '固定样本',
          pic: '',
          duration: 60,
          pubdate: 1700000000,
          owner: { name: '作者' },
          pages: [
            {
              cid: 123,
              duration: 60,
              dimension: { width: 1920, height: 1080 }
            }
          ]
        }
      }
    ],
    [
      '/x/player/playurl',
      {
        code: 0,
        data: {
          quality: 64,
          durl: [
            {
              url: 'https://upos-sz-mirrorcos.bilivideo.com/sample.m4s',
              backup_url: []
            }
          ]
        }
      }
    ]
  ]

  window.__createSpikeHost = function () {
    const state = new Map()
    return {
      userAgent: 'test-ua',
      bilibiliUserAgent: 'test-bilibili-ua',
      resolveTimeoutMs: 25000,
      directTimeoutMs: 45000,
      directProbeOrigin: 'http://127.0.0.1:5173',
      state: {
        get: (key) => (state.has(key) ? state.get(key) : null),
        set: (key, value) => {
          state.set(key, value)
        }
      },
      now: () => 1700000000000,
      hash: () => 'stub',
      getCredential: () => null,
      getThirdParty: () => null,
      async request(url) {
        const hit = routes.find(([needle]) => url.includes(needle))
        if (!hit) throw new Error('unexpected request: ' + url)
        return jsonResponse(hit[1])
      }
    }
  }

  window.__runSpike = async function () {
    if (!window.ToolboxParse) throw new Error('ToolboxParse 未加载')
    const result = await window.ToolboxParse.parseInput(
      'https://www.bilibili.com/video/BV1test',
      { aborted: false },
      {},
      window.__createSpikeHost()
    )
    return JSON.stringify(result)
  }
})()
