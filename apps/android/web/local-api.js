/**
 * Android 本地接口层。
 *
 * App 不再启动 Node HTTP 服务：解析 bundle 跑在同一个 WebView 里，界面发出的
 * /api/* 请求由这里的 fetch 拦截处理。网络、哈希、文件和 ffmpeg 通过
 * ToolboxNative 原语访问，平台 CDN 字节不经过任何服务器。
 */
;(function () {
  'use strict'

  const NATIVE = window.ToolboxHost
  const PARSE = window.ToolboxParse
  const ORIGIN = window.location.origin
  const PLATFORMS = ['douyin', 'kuaishou', 'bilibili']
  const APP_VERSION = '1.0'
  const JOB_TTL_MS = 60 * 60 * 1000
  const RESOLVE_TIMEOUT_MS = 25_000
  const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000
  const DEFAULT_TEMPLATES = PARSE
    ? PARSE.DEFAULT_FILE_NAME_TEMPLATES
    : { video: '', images: '', live: '' }
  const MOBILE_UA =
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
  const DESKTOP_UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  const PLATFORM_HEADERS = {
    douyin: {
      'user-agent': MOBILE_UA,
      referer: 'https://www.douyin.com/',
      accept: '*/*'
    },
    kuaishou: {
      'user-agent': MOBILE_UA,
      referer: 'https://www.kuaishou.com/'
    },
    bilibili: {
      'user-agent': DESKTOP_UA,
      referer: 'https://www.bilibili.com/'
    }
  }

  const native = {
    now: () => NATIVE.now(),
    hash: (algorithm, value) => NATIVE.hash(algorithm, value),
    stateGet: (key) => NATIVE.stateGet(key),
    stateSet: (key, value) => NATIVE.stateSet(key, value),
    credentialGet: (platform) => NATIVE.credentialGet(platform),
    credentialList: () => JSON.parse(NATIVE.credentialList()),
    credentialSave: (platform, cookie) => NATIVE.credentialSave(platform, cookie),
    credentialDelete: (platform) => NATIVE.credentialDelete(platform),
    thirdPartyGet: () => NATIVE.thirdPartyGet(),
    thirdPartyInfo: () => JSON.parse(NATIVE.thirdPartyInfo()),
    thirdPartySave: (input) => NATIVE.thirdPartySave(JSON.stringify(input)),
    thirdPartyDelete: () => NATIVE.thirdPartyDelete(),
    httpStart: (method, url, headers, body, manual, timeout) =>
      NATIVE.httpStart(method, url, headers, body, manual, timeout),
    httpStatus: (id) => JSON.parse(NATIVE.httpStatus(id)),
    httpAbort: (id) => NATIVE.httpAbort(id),
    downloadStart: (url, headers, path, timeout) =>
      NATIVE.downloadStart(url, headers, path, timeout),
    downloadStatus: (id) => JSON.parse(NATIVE.downloadStatus(id)),
    downloadCancel: (id) => NATIVE.downloadCancel(id),
    ffmpeg: (args) => JSON.parse(NATIVE.ffmpeg(JSON.stringify(args))),
    videoSize: (path) => NATIVE.videoSize(path),
    absolutePath: (path) => NATIVE.absolutePath(path),
    fileExists: (path) => NATIVE.fileExists(path),
    fileSize: (path) => NATIVE.fileSize(path),
    fileMove: (from, to) => NATIVE.fileMove(from, to),
    fileDelete: (path) => NATIVE.fileDelete(path),
    fileDeleteDir: (path) => NATIVE.fileDeleteDir(path),
    fileWriteText: (path, text) => NATIVE.fileWriteText(path, text),
    fileList: (path) => JSON.parse(NATIVE.fileList(path))
  }

  if (!PARSE || !NATIVE) {
    showFatal('本地解析引擎没有加载，请重新安装 App')
    return
  }

  if (!AbortSignal.timeout) {
    AbortSignal.timeout = (ms) => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(), ms)
      return controller.signal
    }
  }
  if (!AbortSignal.any) {
    AbortSignal.any = (signals) => {
      const controller = new AbortController()
      for (const signal of signals) {
        if (!signal) continue
        if (signal.aborted) controller.abort()
        else signal.addEventListener('abort', () => controller.abort(), { once: true })
      }
      return controller.signal
    }
  }

  seedResolver()
  patchFetch()

  // ---------------------------------------------------------------- 本地接口

  const jobs = new Map()
  const queue = []
  let active = false

  function seedResolver() {
    try {
      const raw = localStorage.getItem('toolbox:resolver')
      const parsed = raw ? JSON.parse(raw) : {}
      if (!raw || parsed.baseUrl !== ORIGIN || !parsed.token) {
        localStorage.setItem(
          'toolbox:resolver',
          JSON.stringify({
            ...parsed,
            baseUrl: ORIGIN,
            token: 'local',
            maxHeight: parsed.maxHeight ?? 0,
            fileNameTemplate: parsed.fileNameTemplate ?? DEFAULT_TEMPLATES
          })
        )
      }
    } catch {
      /* 隐私模式忽略 */
    }
  }

  function patchFetch() {
    const originalFetch = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      const request = typeof input === 'string' ? null : input
      const url = request ? request.url : String(input)
      if (!isLocalApi(url)) return originalFetch(input, init)
      try {
        const response = await handleApi(url, request ?? { method: init?.method }, init)
        if (response) return response
      } catch (error) {
        return jsonResponse(publicError(error), error.status || 500)
      }
      return originalFetch(input, init)
    }
  }

  function isLocalApi(url) {
    try {
      const parsed = new URL(url, ORIGIN)
      if (parsed.origin !== ORIGIN) return false
      return parsed.pathname === '/health' || parsed.pathname.startsWith('/api/')
    } catch {
      return false
    }
  }

  async function handleApi(url, request, init) {
    const parsed = new URL(url, ORIGIN)
    const path = parsed.pathname
    const method = (init?.method ?? request.method ?? 'GET').toUpperCase()
    const body = await readBody(init, request)

    if (path === '/health') {
      return jsonResponse({
        ok: true,
        version: APP_VERSION,
        platforms: PLATFORMS,
        uptimeSeconds: 0
      })
    }
    if (path === '/api/config') return jsonResponse(configPayload())
    if (path === '/api/credentials' && method === 'GET') {
      return jsonResponse({ credentials: credentialInfo() })
    }
    if (path === '/api/credentials' && method === 'PUT') {
      native.credentialSave(String(body.platform), String(body.cookie))
      return jsonResponse({ ok: true })
    }
    if (path.startsWith('/api/credentials/') && method === 'DELETE') {
      native.credentialDelete(decodeURIComponent(path.slice('/api/credentials/'.length)))
      return emptyResponse(204)
    }
    if (path === '/api/third-party' && method === 'GET') {
      return jsonResponse({ thirdParty: native.thirdPartyInfo() })
    }
    if (path === '/api/third-party' && method === 'PUT') {
      native.thirdPartySave(body)
      return jsonResponse({ ok: true })
    }
    if (path === '/api/third-party' && method === 'DELETE') {
      native.thirdPartyDelete()
      return emptyResponse(204)
    }
    if (path === '/api/resolve' && method === 'POST') {
      const text = String(body.text ?? '').trim()
      if (!text) throw appError('BAD_REQUEST', '请粘贴分享文案或链接', 400)
      const job = createJob(text, body)
      return jsonResponse({ job: publicJob(job) })
    }

    const match = /^\/api\/jobs\/([^/]+)(?:\/(events|file|cover|file-names))?$/.exec(path)
    if (!match) return null
    const job = jobs.get(decodeURIComponent(match[1]))
    const action = match[2]

    if (!job || expired(job)) throw appError('NOT_FOUND', '任务不存在或已过期', 404)
    if (action === 'events' && method === 'GET') return eventStream(job)
    if (action === 'file' && method === 'GET') return fileRedirect(job, parsed)
    if (action === 'cover' && method === 'GET') return coverRedirect(job)
    if (action === 'file-names' && method === 'PUT') {
      await renameJobFiles(job, body.fileNameTemplate)
      return jsonResponse({ job: publicJob(job) })
    }
    if (!action && method === 'GET') return jsonResponse({ job: publicJob(job) })
    if (!action && method === 'DELETE') {
      cancelJob(job)
      return emptyResponse(204)
    }
    throw appError('BAD_REQUEST', '不支持的请求', 400)
  }

  async function readBody(init, request) {
    if (init?.body) return parseBody(init.body)
    if (request && typeof request.text === 'function') {
      const text = await request.text()
      return parseBody(text)
    }
    return {}
  }

  function parseBody(value) {
    if (typeof value !== 'string') return value || {}
    if (!value.trim()) return {}
    return JSON.parse(value)
  }

  function configPayload() {
    return {
      platforms: PLATFORMS,
      maxFileMb: 512,
      jobTtlMinutes: 60,
      serverDownload: true,
      appMode: true,
      appDownloadUrl: '',
      authEnabled: false,
      version: APP_VERSION
    }
  }

  function credentialInfo() {
    return native.credentialList().map((entry) => ({
      platform: entry.platform,
      configured: Boolean(entry.configured),
      updatedAt: entry.updatedAt || null,
      source: entry.source || null
    }))
  }

  // ---------------------------------------------------------------- 解析宿主

  function parseHost() {
    return {
      userAgent: MOBILE_UA,
      bilibiliUserAgent: DESKTOP_UA,
      resolveTimeoutMs: RESOLVE_TIMEOUT_MS,
      directTimeoutMs: 45_000,
      directProbeOrigin: ORIGIN,
      now: () => native.now(),
      hash: (algorithm, value) => native.hash(algorithm, value),
      state: {
        get: (key) => {
          const raw = native.stateGet(key)
          return raw ? JSON.parse(raw) : null
        },
        set: (key, value) => native.stateSet(key, JSON.stringify(value))
      },
      getCredential: (platform) => {
        const raw = native.credentialGet(platform)
        return raw ? JSON.parse(raw) : null
      },
      getThirdParty: () => {
        const raw = native.thirdPartyGet()
        return raw ? JSON.parse(raw) : null
      },
      async request(url, init = {}) {
        const id = native.httpStart(
          init.method || 'GET',
          url,
          JSON.stringify(init.headers || {}),
          init.body || '',
          init.redirect === 'manual',
          init.timeoutMs || RESOLVE_TIMEOUT_MS
        )
        const signal = init.signal
        for (;;) {
          if (signal?.aborted) {
            native.httpAbort(id)
            throw new DOMException('aborted', 'AbortError')
          }
          const status = native.httpStatus(id)
          if (status.state === 'done') return hostResponse(status)
          if (status.state === 'error') throw new Error(status.error || '网络请求失败')
          await sleep(40)
        }
      }
    }
  }

  function hostResponse(status) {
    const headers = {
      get(name) {
        const key = String(name).toLowerCase()
        for (const [header, value] of Object.entries(status.headers || {})) {
          if (header.toLowerCase() === key) return value
        }
        return null
      },
      getSetCookie() {
        return status.setCookies || []
      }
    }
    return {
      status: status.status || 0,
      ok: Boolean(status.ok),
      url: status.url || '',
      headers,
      async text() {
        return status.body || ''
      },
      async json() {
        return JSON.parse(status.body || 'null')
      },
      async discard() {}
    }
  }

  // ---------------------------------------------------------------- 任务

  function createJob(text, input) {
    const now = Date.now()
    const job = {
      id: `job_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      input: text,
      maxHeight: input.maxHeight,
      templates: PARSE.validateFileNameTemplates(input.fileNameTemplate),
      status: 'queued',
      progress: 0,
      createdAt: now,
      updatedAt: now,
      error: null,
      resolved: null,
      media: [],
      cover: null,
      archiveBase: null,
      qualityNotice: null,
      canceled: false,
      downloadId: null,
      videoFiles: [],
      listeners: new Set()
    }
    jobs.set(job.id, job)
    enqueue(job)
    return job
  }

  function enqueue(job) {
    queue.push(job)
    pump()
  }

  async function pump() {
    if (active) return
    const job = queue.shift()
    if (!job) return
    active = true
    try {
      await runJob(job)
    } finally {
      active = false
      cleanupExpired()
      pump()
    }
  }

  async function runJob(job) {
    if (job.canceled) return finishCanceled(job)
    try {
      setStatus(job, 'resolving')
      const resolved = await PARSE.parseInput(
        job.input,
        AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
        {
          ...(job.maxHeight ? { maxHeight: job.maxHeight } : {})
        },
        parseHost()
      )
      if (job.canceled) return finishCanceled(job)
      if (!resolved.items.length) throw appError('NO_MEDIA', '没有找到可下载的内容', 422)

      job.resolved = resolved
      if (resolved.qualityFallback && job.maxHeight) {
        job.qualityNotice = { code: 'HIGHER_CAP_FALLBACK', maxHeight: job.maxHeight }
      }
      const named = PARSE.nameMediaAssets(resolved, job.templates)
      job.archiveBase = named.archiveBase
      job.media = resolved.items.map((item) => ({
        index: item.index,
        kind: item.kind,
        label: item.label,
        fileName: named.names.get(item.index) || `${item.fileNameBase}.bin`,
        size: 0,
        state: 'pending'
      }))

      setStatus(job, 'downloading')
      job.updatedAt = Date.now()
      emit(job)

      let lastVideo = ''
      let finished = 0
      for (const item of resolved.items) {
        if (job.canceled) return finishCanceled(job)
        const media = job.media.find((entry) => entry.index === item.index)
        if (!media) continue
        media.state = 'downloading'
        emit(job)

        const result = await downloadItem(job, item, media, (loaded, total) => {
          media.size = loaded
          if (total > 0) {
            job.progress = Math.min(
              99,
              Math.round(((finished + loaded / total) / job.media.length) * 100)
            )
            job.updatedAt = Date.now()
            emit(job)
          }
        })

        finished += 1
        media.size = result.size
        media.state = 'ready'
        media.fileName = result.fileName
        if (result.label) media.label = result.label
        if (item.kind === 'video') {
          lastVideo = result.relativePath
          const size = native.videoSize(result.relativePath)
          const match = /^(\d+),(\d+)$/.exec(size)
          if (match) {
            media.label = `${match[1]}×${match[2]}`
            item.label = media.label
          }
          job.videoFiles.push(result.relativePath)
        }
        job.progress = Math.min(99, Math.round((finished / job.media.length) * 100))
        job.updatedAt = Date.now()
        emit(job)
      }

      await renameJobFiles(job, job.templates)
      await downloadCover(job, lastVideo)
      if (job.canceled) return finishCanceled(job)
      job.progress = 100
      setStatus(job, 'ready')
    } catch (error) {
      if (job.canceled) return finishCanceled(job)
      const info = publicError(error).error || {
        code: 'INTERNAL',
        message: '本地解析失败',
        action: 'retry',
        retryable: true
      }
      job.error = {
        code: info.code,
        message: info.message,
        action: info.action,
        retryable: info.retryable,
        ...(info.hint ? { hint: info.hint } : {})
      }
      setStatus(job, 'failed')
    }
  }

  async function downloadItem(job, item, media, onProgress) {
    const headers = PLATFORM_HEADERS[job.resolved.platform] || PLATFORM_HEADERS.douyin
    const dir = job.id
    const fileName = media.fileName
    const relativePath = `${dir}/${media.index}${extensionOf(fileName)}`

    if (item.kind === 'image') {
      const ok = await downloadCandidates(
        job,
        [item.source],
        headers,
        relativePath,
        onProgress,
        item.allowedHost
      )
      if (!ok) throw appError('DOWNLOAD_FAILED', `图片下载失败：${fileName}`, 502)
      return { fileName, relativePath, size: native.fileSize(relativePath) }
    }

    if (item.kind === 'audio') {
      if (item.audioDirect) {
        const urls = [item.source, ...(item.fallbackSources || [])]
        const ok = await downloadCandidates(
          job,
          urls,
          headers,
          relativePath,
          onProgress,
          item.allowedHost
        )
        if (!ok) throw appError('DOWNLOAD_FAILED', `音频下载失败：${fileName}`, 502)
        return { fileName, relativePath, size: native.fileSize(relativePath) }
      }
      if (!job.videoFiles.length) {
        throw appError('DOWNLOAD_FAILED', '没有可抽取音频的视频', 502)
      }
      const source = job.videoFiles[job.videoFiles.length - 1]
      const result = native.ffmpeg([
        '-y',
        '-i',
        native.absolutePath(source),
        '-vn',
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        native.absolutePath(relativePath)
      ])
      if (result.code !== 0) {
        throw appError('FFMPEG_FAILED', `音频抽取失败：${tail(result.output)}`, 502)
      }
      return { fileName, relativePath, size: native.fileSize(relativePath) }
    }

    // video
    const urls =
      /^https?:\/\//i.test(item.source) || item.source.startsWith('data:')
        ? [item.source, ...(item.fallbackSources || [])]
        : PARSE.douyinPlayUrls(item.source, item.maxHeight)

    if (item.audioSource) {
      const videoPart = `${dir}/${media.index}-video${extensionOf(fileName)}`
      const audioPart = `${dir}/${media.index}-audio.m4a`
      const videoOk = await downloadCandidates(
        job,
        urls,
        headers,
        videoPart,
        onProgress,
        item.allowedHost
      )
      const audioOk = await downloadCandidates(
        job,
        [item.audioSource, ...(item.audioFallbackSources || [])],
        headers,
        audioPart,
        onProgress,
        item.allowedHost
      )
      if (!videoOk || !audioOk) throw appError('DOWNLOAD_FAILED', `视频下载失败：${fileName}`, 502)
      const merged = native.ffmpeg([
        '-y',
        '-i',
        native.absolutePath(videoPart),
        '-i',
        native.absolutePath(audioPart),
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        native.absolutePath(relativePath)
      ])
      native.fileDelete(videoPart)
      native.fileDelete(audioPart)
      if (merged.code !== 0) {
        throw appError('FFMPEG_FAILED', `合流失败：${tail(merged.output)}`, 502)
      }
      return { fileName, relativePath, size: native.fileSize(relativePath) }
    }

    if (item.segmentSources && item.segmentSources.length > 1) {
      const parts = []
      for (let index = 0; index < item.segmentSources.length; index += 1) {
        const part = `${dir}/${media.index}-seg${index}.m4s`
        const ok = await downloadCandidates(
          job,
          [item.segmentSources[index]],
          headers,
          part,
          onProgress,
          item.allowedHost
        )
        if (!ok) throw appError('DOWNLOAD_FAILED', `分段下载失败：${fileName}`, 502)
        parts.push(part)
      }
      const list = `${dir}/${media.index}-segments.txt`
      native.fileWriteText(
        list,
        parts.map((part) => `file '${native.absolutePath(part).replace(/'/g, "'\\''")}'`).join('\n')
      )
      const joined = native.ffmpeg([
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        native.absolutePath(list),
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        native.absolutePath(relativePath)
      ])
      for (const part of parts) native.fileDelete(part)
      native.fileDelete(list)
      if (joined.code !== 0) {
        throw appError('FFMPEG_FAILED', `拼接失败：${tail(joined.output)}`, 502)
      }
      return { fileName, relativePath, size: native.fileSize(relativePath) }
    }

    const ok = await downloadCandidates(
      job,
      urls,
      headers,
      relativePath,
      onProgress,
      item.allowedHost
    )
    if (!ok) throw appError('DOWNLOAD_FAILED', `视频下载失败：${fileName}`, 502)
    return { fileName, relativePath, size: native.fileSize(relativePath) }
  }

  async function downloadCandidates(job, urls, headers, relativePath, onProgress, allowedHost) {
    for (const url of urls) {
      if (!url) continue
      if (!/^https?:\/\//i.test(url)) continue
      if (allowedHost && !hostAllowed(url, allowedHost)) continue
      native.fileDelete(relativePath)
      const id = native.downloadStart(
        url,
        JSON.stringify(headers),
        relativePath,
        DOWNLOAD_TIMEOUT_MS
      )
      job.downloadId = id
      for (;;) {
        if (job.canceled) {
          native.downloadCancel(id)
          throw appError('CANCELED', '任务已取消', 409)
        }
        const status = native.downloadStatus(id)
        if (status.state === 'done') {
          job.downloadId = null
          return true
        }
        if (status.state === 'error') {
          job.downloadId = null
          break
        }
        onProgress?.(status.loaded || 0, status.total || 0)
        await sleep(250)
      }
    }
    return false
  }

  async function downloadCover(job, lastVideo) {
    const resolved = job.resolved
    const candidates = resolved.coverCandidates || []
    if (!candidates.length) return
    const fileName = PARSE.nameCoverFileName(resolved)
    if (!fileName) return
    const ext = extensionOf(fileName)
    const relativePath = `${job.id}/cover${ext}`
    const headers = PLATFORM_HEADERS[resolved.platform] || PLATFORM_HEADERS.douyin

    for (const candidate of candidates) {
      if (candidate.kind === 'frame') {
        if (!lastVideo) continue
        const result = native.ffmpeg([
          '-y',
          '-i',
          native.absolutePath(lastVideo),
          '-frames:v',
          '1',
          '-q:v',
          '3',
          native.absolutePath(relativePath)
        ])
        if (result.code === 0 && native.fileExists(relativePath)) {
          job.cover = {
            fileName,
            size: native.fileSize(relativePath),
            state: 'ready',
            source: 'frame',
            width: null,
            height: null
          }
          return
        }
        continue
      }
      if (!candidate.source) continue
      const ok = await downloadCandidates(job, [candidate.source], headers, relativePath, null)
      if (ok) {
        job.cover = {
          fileName,
          size: native.fileSize(relativePath),
          state: 'ready',
          source: candidate.kind,
          width: null,
          height: null
        }
        return
      }
    }
    job.cover = {
      fileName,
      size: 0,
      state: 'failed',
      source: null,
      width: null,
      height: null
    }
  }

  function cancelJob(job) {
    job.canceled = true
    if (job.downloadId) native.downloadCancel(job.downloadId)
    jobs.delete(job.id)
    native.fileDeleteDir(job.id)
    finishCanceled(job)
  }

  function finishCanceled(job) {
    if (job.status !== 'canceled') {
      job.status = 'canceled'
      job.updatedAt = Date.now()
      job.progress = 0
      emit(job)
    }
    for (const listener of job.listeners) {
      try {
        listener.controller.close()
      } catch {
        /* ignore */
      }
    }
    job.listeners.clear()
  }

  function setStatus(job, status) {
    job.status = status
    job.updatedAt = Date.now()
    emit(job)
  }

  function emit(job) {
    if (!job.listeners.size) return
    const line = `${JSON.stringify({ job: publicJob(job) })}\n`
    for (const listener of job.listeners) {
      try {
        listener.controller.enqueue(listener.encoder.encode(line))
      } catch {
        job.listeners.delete(listener)
      }
    }
    if (job.status === 'ready' || job.status === 'failed' || job.status === 'canceled') {
      for (const listener of job.listeners) {
        try {
          listener.controller.close()
        } catch {
          /* ignore */
        }
      }
      job.listeners.clear()
    }
  }

  function eventStream(job) {
    const encoder = new TextEncoder()
    let listener = null
    const stream = new ReadableStream({
      start(controller) {
        listener = { controller, encoder }
        controller.enqueue(encoder.encode(`${JSON.stringify({ job: publicJob(job) })}\n`))
        if (job.status === 'ready' || job.status === 'failed' || job.status === 'canceled') {
          controller.close()
          return
        }
        job.listeners.add(listener)
      },
      cancel() {
        if (listener) job.listeners.delete(listener)
      }
    })
    return new Response(stream, {
      status: 200,
      headers: {
        'content-type': 'application/x-ndjson; charset=utf-8',
        'cache-control': 'no-store'
      }
    })
  }

  function publicJob(job) {
    return {
      id: job.id,
      status: job.status,
      progress: job.progress,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      error: job.error,
      result: job.resolved
        ? {
            platform: job.resolved.platform,
            kind: job.resolved.kind,
            title: job.resolved.title,
            desc: job.resolved.desc,
            author: job.resolved.author,
            cover: job.resolved.cover,
            durationMs: job.resolved.durationMs,
            publishedAt: job.resolved.publishedAt,
            live: job.resolved.live,
            qualityNotice: job.qualityNotice,
            archiveBase: job.archiveBase,
            media: job.media.map((media) => ({
              ...media,
              url:
                job.status === 'ready' && media.state === 'ready' ? fileUrl(job, media.index) : null
            })),
            coverDownload: job.cover
              ? {
                  ...job.cover,
                  url: job.status === 'ready' && job.cover.state === 'ready' ? coverUrl(job) : null
                }
              : null
          }
        : null
    }
  }

  async function renameJobFiles(job, input) {
    const templates = PARSE.validateFileNameTemplates(input)
    job.templates = templates
    if (!job.resolved) return
    const resolved = job.resolved
    const named = PARSE.nameMediaAssets(resolved, templates)
    for (const media of job.media) {
      const next = named.names.get(media.index)
      if (!next || next === media.fileName) continue
      media.fileName = next
    }
    job.archiveBase = named.archiveBase
    job.updatedAt = Date.now()
    emit(job)
  }

  function fileUrl(job, index) {
    return `${ORIGIN}/media/${encodeURIComponent(job.id)}/${index}`
  }

  function coverUrl(job) {
    return `${ORIGIN}/cover/${encodeURIComponent(job.id)}`
  }

  function fileRedirect(job, parsed) {
    const index = Number(parsed.searchParams.get('index'))
    if (!Number.isFinite(index)) throw appError('BAD_REQUEST', '缺少文件序号', 400)
    const media = job.media.find((entry) => entry.index === index)
    if (!media || media.state !== 'ready') throw appError('NOT_READY', '文件还没准备好', 409)
    return Response.redirect(fileUrl(job, index), 302)
  }

  function coverRedirect(job) {
    if (!job.cover || job.cover.state !== 'ready') throw appError('NOT_FOUND', '没有封面', 404)
    return Response.redirect(coverUrl(job), 302)
  }

  function cleanupExpired() {
    const now = Date.now()
    for (const [id, job] of jobs) {
      if (now - job.updatedAt > JOB_TTL_MS) {
        if (job.downloadId) native.downloadCancel(job.downloadId)
        jobs.delete(id)
        native.fileDeleteDir(id)
      }
    }
  }

  function expired(job) {
    return Date.now() - job.updatedAt > JOB_TTL_MS
  }

  // ---------------------------------------------------------------- 工具

  function extensionOf(fileName) {
    const match = /\.(mp4|m4a|aac|mp3|jpe?g|png|webp|gif|avif|zip)$/i.exec(fileName)
    return match ? `.${match[1].toLowerCase().replace('jpeg', 'jpg')}` : '.bin'
  }

  function hostAllowed(url, allowedHost) {
    try {
      return new URL(url).hostname.toLowerCase() === String(allowedHost).toLowerCase()
    } catch {
      return false
    }
  }

  function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
    })
  }

  function emptyResponse(status) {
    return new Response(null, { status })
  }

  function appError(code, message, status) {
    const error = new Error(message)
    error.code = code
    error.status = status
    return error
  }

  function publicError(error) {
    if (error && error.code) {
      return {
        error: {
          code: error.code,
          message: error.message,
          status: error.status || 502,
          action: error.action || 'none',
          retryable: error.retryable ?? false,
          ...(error.hint ? { hint: error.hint } : {})
        }
      }
    }
    return {
      error: {
        code: 'INTERNAL',
        message: error?.message || '本地解析失败',
        status: 500,
        action: 'retry',
        retryable: true
      }
    }
  }

  function showFatal(message) {
    const node = document.createElement('div')
    node.textContent = message
    node.style.cssText =
      'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;font:15px sans-serif;text-align:center;background:#111;color:#fff;z-index:9999'
    document.body.appendChild(node)
  }

  function tail(text) {
    return String(text || '').slice(-200)
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }
})()
