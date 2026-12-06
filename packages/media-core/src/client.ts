import type { MediaPlan, PlanRequest } from './types.ts'

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface ResolverClient {
  plan(request: PlanRequest, signal?: AbortSignal): Promise<MediaPlan>
}

export interface HttpResolverOptions {
  /** 解析服务根地址，例如 http://127.0.0.1:8787 */
  baseUrl: string
  token?: string
  fetch?: FetchLike
}

export interface ResolverErrorInfo {
  code: string
  message: string
  status: number
  action?: string
  retryable?: boolean
  hint?: string
}

export class ResolverError extends Error {
  readonly code: string
  readonly status: number
  readonly action?: string
  readonly retryable: boolean
  readonly hint?: string

  constructor(info: ResolverErrorInfo) {
    super(info.message)
    this.name = 'ResolverError'
    this.code = info.code
    this.status = info.status
    this.action = info.action
    this.retryable = info.retryable ?? false
    this.hint = info.hint
  }
}

interface ErrorPayload {
  error?: {
    code?: string
    message?: string
    action?: string
    retryable?: boolean
    hint?: string
  }
}

interface PlanPayload {
  plan?: MediaPlan
}

function isPlan(value: unknown): value is MediaPlan {
  if (!value || typeof value !== 'object') return false
  const plan = value as Partial<MediaPlan>
  return plan.planVersion === 1 && Array.isArray(plan.assets)
}

/** 调用解析服务的 /api/plan；只消费 MediaPlan，不直接拼接口参数 */
export class HttpResolver implements ResolverClient {
  private readonly baseUrl: string
  private readonly token?: string
  private readonly fetchImpl: FetchLike

  constructor(options: HttpResolverOptions) {
    this.baseUrl = options.baseUrl.trim().replace(/\/+$/, '')
    this.token = options.token?.trim() || undefined
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init))
  }

  async plan(request: PlanRequest, signal?: AbortSignal): Promise<MediaPlan> {
    if (!this.baseUrl)
      throw new ResolverError({ code: 'BAD_CONFIG', message: '没有配置解析服务地址', status: 0 })

    let response: Response
    try {
      response = await this.fetchImpl(`${this.baseUrl}/api/plan`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(this.token ? { authorization: `Bearer ${this.token}` } : {})
        },
        body: JSON.stringify(request),
        signal
      })
    } catch (error) {
      if (signal?.aborted) throw error
      throw new ResolverError({
        code: 'NETWORK',
        message: '连接解析服务失败，请确认服务已启动',
        status: 0,
        retryable: true
      })
    }

    const payload = (await response.json().catch(() => null)) as (PlanPayload & ErrorPayload) | null

    if (!response.ok || payload?.error) {
      const detail = payload?.error
      throw new ResolverError({
        code: detail?.code ?? `HTTP_${response.status}`,
        message: detail?.message ?? `解析服务返回 ${response.status}`,
        status: response.status,
        action: detail?.action,
        retryable: detail?.retryable ?? response.status >= 500,
        hint: detail?.hint
      })
    }

    if (!isPlan(payload?.plan)) {
      throw new ResolverError({
        code: 'INVALID_RESPONSE',
        message: '解析服务返回的计划格式不正确',
        status: response.status,
        retryable: false
      })
    }

    return payload.plan
  }
}
