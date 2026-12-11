/**
 * QuickJS 缺少的 Web API 垫片。
 *
 * 只实现解析代码实际用到的部分：URL / URLSearchParams / AbortSignal / AbortController。
 * 不引入第三方库，也不实现浏览器完整语义；XHR、fetch、DOM 一律没有。
 *
 * 由 Phase 2 的原生宿主在加载 parse bundle 之前注入。
 */
;(function () {
  if (typeof globalThis.URL === 'undefined') {
    var SCHEME_RE = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/

    function parseAbsolute(value) {
      var match = SCHEME_RE.exec(String(value))
      if (!match) return null
      return {
        protocol: match[1].toLowerCase() + ':',
        authority: match[2],
        pathname: match[3] || '/',
        search: match[4] || '',
        hash: match[5] || ''
      }
    }

    function splitAuthority(authority) {
      var host = authority
      var at = host.lastIndexOf('@')
      if (at >= 0) host = host.slice(at + 1)
      if (host.charAt(0) === '[') {
        var close = host.indexOf(']')
        var end = close < 0 ? host.length : close + 1
        var name = host.slice(0, end)
        var rest = host.slice(end)
        return { hostname: name.toLowerCase(), port: rest.charAt(0) === ':' ? rest.slice(1) : '' }
      }
      var colon = host.lastIndexOf(':')
      if (colon > 0 && host.indexOf(':') === colon) {
        return { hostname: host.slice(0, colon).toLowerCase(), port: host.slice(colon + 1) }
      }
      return { hostname: host.toLowerCase(), port: '' }
    }

    function normalizePath(path) {
      var parts = path.split('/')
      var output = []
      for (var i = 0; i < parts.length; i += 1) {
        var part = parts[i]
        if (part === '.' || part === '') {
          if (part === '' && i !== parts.length - 1) output.push('')
          continue
        }
        if (part === '..') {
          if (output.length > 1) output.pop()
          continue
        }
        output.push(part)
      }
      var joined = output.join('/')
      if (joined.charAt(0) !== '/') joined = '/' + joined
      if (path.charAt(path.length - 1) === '/' && joined.charAt(joined.length - 1) !== '/') {
        joined += '/'
      }
      return joined || '/'
    }

    function mergePath(basePath, relative) {
      if (relative.charAt(0) === '/') return normalizePath(relative)
      var cut = basePath.lastIndexOf('/')
      var prefix = cut < 0 ? '/' : basePath.slice(0, cut + 1)
      return normalizePath(prefix + relative)
    }

    function resolve(base, input) {
      var absolute = parseAbsolute(input)
      if (absolute) return absolute
      if (typeof base === 'string') base = parseAbsolute(base)
      if (!base) return null
      var value = String(input)
      if (value.slice(0, 2) === '//') {
        var rest = parseAbsolute(base.protocol + value)
        return rest
      }
      var hashIndex = value.indexOf('#')
      var hash = hashIndex >= 0 ? value.slice(hashIndex) : ''
      if (hashIndex >= 0) value = value.slice(0, hashIndex)
      var queryIndex = value.indexOf('?')
      var search = queryIndex >= 0 ? value.slice(queryIndex) : ''
      if (queryIndex >= 0) value = value.slice(0, queryIndex)
      if (value === '') {
        return {
          protocol: base.protocol,
          authority: base.authority,
          pathname: base.pathname,
          search: search || (hash ? base.search : base.search),
          hash: hash
        }
      }
      return {
        protocol: base.protocol,
        authority: base.authority,
        pathname: mergePath(base.pathname, value),
        search: search,
        hash: hash
      }
    }

    function encodeComponent(value, spacesAsPlus) {
      var encoded = encodeURIComponent(String(value))
      if (spacesAsPlus) encoded = encoded.replace(/%20/g, '+')
      return encoded
    }

    function URLSearchParams(init) {
      this._entries = []
      if (typeof init === 'string') {
        var text = init.charAt(0) === '?' ? init.slice(1) : init
        if (text) {
          var pairs = text.split('&')
          for (var i = 0; i < pairs.length; i += 1) {
            if (!pairs[i]) continue
            var eq = pairs[i].indexOf('=')
            var key = eq < 0 ? pairs[i] : pairs[i].slice(0, eq)
            var val = eq < 0 ? '' : pairs[i].slice(eq + 1)
            this._entries.push([
              decodeURIComponent(key.replace(/\+/g, ' ')),
              decodeURIComponent(val.replace(/\+/g, ' '))
            ])
          }
        }
      } else if (init && typeof init === 'object') {
        var self = this
        if (Array.isArray(init)) {
          init.forEach(function (pair) {
            self._entries.push([String(pair[0]), String(pair[1])])
          })
        } else {
          Object.keys(init).forEach(function (key) {
            self._entries.push([key, String(init[key])])
          })
        }
      }
    }

    URLSearchParams.prototype.get = function (key) {
      for (var i = 0; i < this._entries.length; i += 1) {
        if (this._entries[i][0] === key) return this._entries[i][1]
      }
      return null
    }

    URLSearchParams.prototype.getAll = function (key) {
      var out = []
      for (var i = 0; i < this._entries.length; i += 1) {
        if (this._entries[i][0] === key) out.push(this._entries[i][1])
      }
      return out
    }

    URLSearchParams.prototype.has = function (key) {
      return this.get(key) !== null
    }

    URLSearchParams.prototype.set = function (key, value) {
      for (var i = 0; i < this._entries.length; i += 1) {
        if (this._entries[i][0] === key) {
          this._entries[i][1] = String(value)
          this._entries = this._entries.filter(function (pair, index) {
            return pair[0] !== key || index <= i
          })
          return
        }
      }
      this._entries.push([key, String(value)])
    }

    URLSearchParams.prototype.append = function (key, value) {
      this._entries.push([key, String(value)])
    }

    URLSearchParams.prototype['delete'] = function (key) {
      this._entries = this._entries.filter(function (pair) {
        return pair[0] !== key
      })
    }

    URLSearchParams.prototype.toString = function () {
      var self = this
      return this._entries
        .map(function (pair) {
          return encodeComponent(pair[0], true) + '=' + encodeComponent(pair[1], true)
        })
        .join('&')
    }

    function URL(input, base) {
      var parsed = resolve(base, input)
      if (!parsed) throw new TypeError('Invalid URL: ' + input)
      var authority = splitAuthority(parsed.authority)
      this.protocol = parsed.protocol
      this.hostname = authority.hostname
      this.port = authority.port
      this.host = authority.port ? authority.hostname + ':' + authority.port : authority.hostname
      this.pathname = parsed.pathname
      this.search = parsed.search
      this.hash = parsed.hash
      this.origin = parsed.protocol + '//' + this.host
      this.href =
        parsed.protocol + '//' + parsed.authority + parsed.pathname + parsed.search + parsed.hash
      this._searchParams = null
    }

    Object.defineProperty(URL.prototype, 'searchParams', {
      get: function () {
        if (!this._searchParams) this._searchParams = new URLSearchParams(this.search)
        return this._searchParams
      }
    })

    URL.prototype.toString = function () {
      return this.href
    }

    URL.prototype.toJSON = function () {
      return this.href
    }

    globalThis.URL = URL
    globalThis.URLSearchParams = URLSearchParams
  }

  if (typeof globalThis.AbortSignal === 'undefined') {
    function AbortSignal() {
      this.aborted = false
      this.reason = undefined
      this._listeners = []
    }

    AbortSignal.prototype.addEventListener = function (type, listener) {
      if (type === 'abort' && typeof listener === 'function') this._listeners.push(listener)
    }

    AbortSignal.prototype.removeEventListener = function (type, listener) {
      if (type !== 'abort') return
      this._listeners = this._listeners.filter(function (item) {
        return item !== listener
      })
    }

    AbortSignal.prototype.throwIfAborted = function () {
      if (this.aborted) throw this.reason || new Error('Aborted')
    }

    AbortSignal.prototype._abort = function (reason) {
      if (this.aborted) return
      this.aborted = true
      this.reason = reason
      for (var i = 0; i < this._listeners.length; i += 1) {
        try {
          this._listeners[i]({ type: 'abort', target: this })
        } catch (error) {
          // 监听器异常不应影响其他监听器
        }
      }
    }

    AbortSignal.abort = function (reason) {
      var signal = new AbortSignal()
      signal._abort(reason)
      return signal
    }

    AbortSignal.timeout = function (ms) {
      var signal = new AbortSignal()
      if (typeof setTimeout === 'function') {
        setTimeout(function () {
          signal._abort(new Error('Timeout after ' + ms + 'ms'))
        }, ms)
      }
      return signal
    }

    AbortSignal.any = function (signals) {
      var output = new AbortSignal()
      function check() {
        for (var i = 0; i < signals.length; i += 1) {
          if (signals[i] && signals[i].aborted) {
            output._abort(signals[i].reason)
            return
          }
        }
      }
      for (var i = 0; i < signals.length; i += 1) {
        if (signals[i] && typeof signals[i].addEventListener === 'function') {
          signals[i].addEventListener('abort', check)
        }
      }
      check()
      return output
    }

    globalThis.AbortSignal = AbortSignal
  }

  if (typeof globalThis.AbortController === 'undefined') {
    function AbortController() {
      this.signal = new AbortSignal()
    }

    AbortController.prototype.abort = function (reason) {
      this.signal._abort(reason)
    }

    globalThis.AbortController = AbortController
  }
})()
