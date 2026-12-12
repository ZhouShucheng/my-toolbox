/**
 * QuickJS 宿主适配器与异步桥（原生端专用）。
 *
 * 解析代码只认 `MediaHost`；这里把它实现出来：
 *
 * - `state` / `getCredential` / `getThirdParty`：由 Dart 在每次解析前注入快照
 * - `now`：`Date.now()`，不跨端
 * - `hash`：同步回调 Dart（`sendMessage`），复用 `crypto` 包
 * - `request`：异步。JS 只把请求排进队列并返回 Promise；Dart 轮询队列，
 *   用 `HttpClient` 发请求，再调 `__toolbox.settle(id, payload)` 回填。
 *
 * 为什么请求要排队而不是直接回调：`flutter_js` 的 QuickJS 是同步 FFI，
 * JS 执行期间 Dart 不能 await；而 Dart 的 HTTP 只有异步 API。
 */
;(function () {
  var config = {
    userAgent: '',
    bilibiliUserAgent: '',
    resolveTimeoutMs: 25000,
    directTimeoutMs: 45000,
    directProbeOrigin: 'http://127.0.0.1:5173'
  }
  var state = {}
  var credentials = {}
  var thirdParty = null

  var seq = 0
  var queue = []
  var pending = {}
  var run = { done: false, error: null, plan: null }

  function has(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key)
  }

  function abortError(message) {
    var error = new Error(message || '请求已取消')
    error.name = 'AbortError'
    return error
  }

  function describeError(error) {
    if (!error) return { code: 'INTERNAL', message: '未知错误', status: null, name: null }
    return {
      code: error.code || 'INTERNAL',
      message: error.message ? String(error.message) : String(error),
      status: typeof error.status === 'number' ? error.status : null,
      name: error.name ? String(error.name) : null
    }
  }

  function toResponse(payload) {
    var headers = payload.headers || {}
    var setCookie = payload.setCookie || []
    var body = payload.body == null ? '' : String(payload.body)
    return {
      status: payload.status,
      ok: payload.status >= 200 && payload.status < 300,
      url: payload.url,
      headers: {
        get: function (name) {
          var key = String(name || '').toLowerCase()
          return has(headers, key) ? headers[key] : null
        },
        getSetCookie: function () {
          return setCookie.slice()
        }
      },
      text: function () {
        return Promise.resolve(body)
      },
      json: function () {
        return Promise.resolve(body).then(function (text) {
          return JSON.parse(text)
        })
      },
      discard: function () {
        return Promise.resolve()
      }
    }
  }

  function hostRequest(url, init) {
    init = init || {}
    if (init.signal && init.signal.aborted) {
      return Promise.reject(abortError())
    }
    var headers = {}
    var source = init.headers || {}
    Object.keys(source).forEach(function (key) {
      headers[key] = String(source[key])
    })
    var id = ++seq
    return new Promise(function (resolve, reject) {
      pending[id] = { resolve: resolve, reject: reject }
      queue.push({
        id: id,
        url: String(url),
        method: (init.method || 'GET').toUpperCase(),
        headers: headers,
        body: init.body == null ? null : String(init.body),
        redirect: init.redirect === 'manual' ? 'manual' : 'follow',
        timeoutMs: typeof init.timeoutMs === 'number' ? init.timeoutMs : null
      })
    })
  }

  var host = {
    get userAgent() {
      return config.userAgent
    },
    get bilibiliUserAgent() {
      return config.bilibiliUserAgent
    },
    get resolveTimeoutMs() {
      return config.resolveTimeoutMs
    },
    get directTimeoutMs() {
      return config.directTimeoutMs
    },
    get directProbeOrigin() {
      return config.directProbeOrigin
    },
    state: {
      get: function (key) {
        return has(state, key) ? state[key] : null
      },
      set: function (key, value) {
        state[key] = value
      }
    },
    now: function () {
      return Date.now()
    },
    request: hostRequest,
    hash: function (algorithm, value) {
      return sendMessage(
        'toolbox-hash',
        JSON.stringify({ algorithm: String(algorithm), value: String(value) })
      )
    },
    getCredential: function (platform) {
      return has(credentials, platform) ? credentials[platform] : null
    },
    getThirdParty: function () {
      return thirdParty
    }
  }

  globalThis.__toolbox = {
    config: function (input) {
      input = input || {}
      config = input
      state = input.state || {}
      credentials = input.credentials || {}
      thirdParty = input.thirdParty || null
      return 'ok'
    },
    start: function (input, options) {
      run = { done: false, error: null, plan: null }
      options = options || {}
      var templates = ToolboxParse.DEFAULT_FILE_NAME_TEMPLATES
      try {
        if (options.fileNameTemplate) {
          templates = ToolboxParse.validateFileNameTemplates(options.fileNameTemplate)
        }
        ToolboxParse.parseInput(input, { aborted: false }, options, host).then(
          function (resolved) {
            try {
              run.plan = ToolboxParse.toMediaPlan(resolved, templates, host)
              run.done = true
            } catch (error) {
              run.error = describeError(error)
              run.done = true
            }
          },
          function (error) {
            run.error = describeError(error)
            run.done = true
          }
        )
        return 'started'
      } catch (error) {
        run.error = describeError(error)
        run.done = true
        return 'failed'
      }
    },
    status: function () {
      return JSON.stringify({ done: run.done, error: run.error })
    },
    take: function () {
      var items = queue
      queue = []
      return JSON.stringify(items)
    },
    settle: function (id, payload) {
      var entry = pending[id]
      if (!entry) return 'missing'
      delete pending[id]
      if (!payload) {
        entry.reject(new Error('桥数据为空'))
        return 'bad'
      }
      if (payload.error) {
        var failure = new Error(payload.message || '网络请求失败')
        failure.name = payload.name || 'Error'
        failure.code = payload.code || 'RESOLVE_FAILED'
        entry.reject(failure)
        return 'error'
      }
      entry.resolve(toResponse(payload))
      return 'ok'
    },
    result: function () {
      return JSON.stringify(run.plan)
    },
    state: function () {
      return JSON.stringify(state)
    }
  }
})()
