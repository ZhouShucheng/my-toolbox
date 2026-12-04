export type ErrorCode =
  | 'INVALID_URL'
  | 'UNSUPPORTED_PLATFORM'
  | 'SHORTLINK_FAILED'
  | 'RESOLVE_FAILED'
  | 'NO_MEDIA'
  | 'QUALITY_NOT_AVAILABLE'
  | 'INVALID_TEMPLATE'
  | 'TTWID_FAILED'
  | 'DOWNLOAD_FAILED'
  | 'TOO_LARGE'
  | 'TIMEOUT'
  | 'BUSY'
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'NOT_READY'
  | 'CANCELED'
  | 'BAD_REQUEST'
  | 'INTERNAL'

export class AppError extends Error {
  code: ErrorCode
  status: number

  constructor(code: ErrorCode, message: string, status = 502) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.status = status
  }
}

export function toPublicError(error: unknown) {
  if (error instanceof AppError) {
    return { code: error.code, message: error.message, status: error.status }
  }
  return { code: 'INTERNAL' as const, message: '解析服务内部错误', status: 500 }
}
