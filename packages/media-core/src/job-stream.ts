import { joinUrl, type ResolveJob } from './media.ts'

export interface JobStreamEvent {
  job?: ResolveJob
  removed?: boolean
}

export interface JobStreamError {
  status?: number
  message?: string
}

export interface WatchJobOptions {
  onJob: (job: ResolveJob) => void
  onRemoved?: () => void
  onError?: (error: JobStreamError) => void
  onEnd?: () => void
}

export interface WatchHandle {
  close: () => void
}

/** 解析一行 NDJSON；空行（心跳）和坏行返回 null。 */
export function parseJobStreamLine(line: string): JobStreamEvent | null {
  const trimmed = line.trim()
  if (!trimmed) return null
  try {
    const parsed = JSON.parse(trimmed) as unknown
    if (!parsed || typeof parsed !== 'object') return null
    const record = parsed as Record<string, unknown>
    if (record.removed === true) return { removed: true }
    if (record.job && typeof record.job === 'object') {
      return { job: record.job as ResolveJob }
    }
    // 兼容直接推送 job 对象的服务端
    if (typeof record.id === 'string' && typeof record.status === 'string') {
      return { job: record as unknown as ResolveJob }
    }
    return null
  } catch {
    return null
  }
}

export function isTerminalJob(job: ResolveJob): boolean {
  return job.status === 'ready' || job.status === 'failed' || job.status === 'canceled'
}

/**
 * 用 fetch + ReadableStream 读 NDJSON 事件流。
 * 不用 EventSource：它不能带 Authorization 头，只能把 Token 放进 URL。
 */
export function watchJob(
  baseUrl: string,
  token: string,
  jobId: string,
  options: WatchJobOptions
): WatchHandle {
  const controller = new AbortController()
  let closed = false

  const close = () => {
    if (closed) return
    closed = true
    controller.abort()
  }

  const run = async () => {
    try {
      const response = await fetch(joinUrl(baseUrl, `/api/jobs/${jobId}/events`), {
        headers: { authorization: `Bearer ${token}` },
        signal: controller.signal,
        cache: 'no-store'
      })
      if (!response.ok) {
        options.onError?.({ status: response.status })
        return
      }
      if (!response.body) {
        options.onError?.({ status: response.status, message: '事件流没有内容' })
        return
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let ended = false

      const consume = (text: string) => {
        buffer += text
        let newline = buffer.indexOf('\n')
        while (newline >= 0) {
          const line = buffer.slice(0, newline)
          buffer = buffer.slice(newline + 1)
          const event = parseJobStreamLine(line)
          if (event?.job) {
            options.onJob(event.job)
            if (isTerminalJob(event.job)) ended = true
          } else if (event?.removed) {
            options.onRemoved?.()
            ended = true
          }
          newline = buffer.indexOf('\n')
        }
      }

      while (!closed && !ended) {
        const { done, value } = await reader.read()
        if (done) break
        consume(decoder.decode(value, { stream: true }))
      }
      if (buffer.trim() && !ended) {
        const event = parseJobStreamLine(buffer)
        if (event?.job) {
          options.onJob(event.job)
          if (isTerminalJob(event.job)) ended = true
        }
      }
      if (!closed) options.onEnd?.()
      void reader.cancel().catch(() => undefined)
    } catch (error) {
      if (closed || (error as Error)?.name === 'AbortError') return
      options.onError?.({ message: error instanceof Error ? error.message : '事件流中断' })
    }
  }

  void run()
  return { close }
}
