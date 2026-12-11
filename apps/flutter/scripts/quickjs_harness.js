// 在 QuickJS（qjs）里验证 parse bundle 的兼容性。
// 与 assets/js/host-spike.js 同源，只是换成 qjs 可用的 print 与全局写法。
function jsonResponse(payload) {
  return {
    status: 200,
    ok: true,
    url: 'https://api.bilibili.com/test',
    headers: {
      get: function () {
        return null
      },
      getSetCookie: function () {
        return []
      }
    },
    text: async function () {
      return JSON.stringify(payload)
    },
    json: async function () {
      return payload
    },
    discard: async function () {}
  }
}

var routes = [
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
        pages: [{ cid: 123, duration: 60, dimension: { width: 1920, height: 1080 } }]
      }
    }
  ],
  [
    '/x/frontend/finger/spi',
    {
      code: 0,
      data: { b_3: 'test-buvid3', b_4: 'test-buvid4' }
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

var state = new Map()
var host = {
  userAgent: 'test-ua',
  bilibiliUserAgent: 'test-bilibili-ua',
  resolveTimeoutMs: 25000,
  directTimeoutMs: 45000,
  directProbeOrigin: 'http://127.0.0.1:5173',
  state: {
    get: function (key) {
      return state.has(key) ? state.get(key) : null
    },
    set: function (key, value) {
      state.set(key, value)
    }
  },
  now: function () {
    return 1700000000000
  },
  hash: function () {
    return 'stub'
  },
  getCredential: function () {
    return null
  },
  getThirdParty: function () {
    return null
  },
  request: async function (url) {
    for (var i = 0; i < routes.length; i += 1) {
      if (url.indexOf(routes[i][0]) >= 0) return jsonResponse(routes[i][1])
    }
    throw new Error('unexpected request: ' + url)
  }
}

async function main() {
  if (typeof ToolboxParse === 'undefined') throw new Error('ToolboxParse 未加载')
  var out = await ToolboxParse.parseInput(
    'https://www.bilibili.com/video/BV1test',
    { aborted: false },
    {},
    host
  )
  print(JSON.stringify(out))
}

main().catch(function (error) {
  print('ERROR_MESSAGE: ' + (error && error.message))
  print('ERROR_CODE: ' + (error && error.code))
  print(
    'ERROR_STACK: ' +
      (error && error.stack ? error.stack.split('\n').slice(0, 3).join(' | ') : error)
  )
})
