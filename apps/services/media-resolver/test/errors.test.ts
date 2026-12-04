import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AppError, toPublicError } from '../src/errors.ts'

test('错误自带可行动提示与默认值', () => {
  const unauthorized = toPublicError(new AppError('UNAUTHORIZED', 'Token 错误', 401))
  assert.equal(unauthorized.action, 'open-settings')
  assert.equal(unauthorized.retryable, false)
  assert.ok(unauthorized.hint)

  const quality = toPublicError(new AppError('QUALITY_NOT_AVAILABLE', '画质太低', 422))
  assert.equal(quality.action, 'open-quality-settings')

  const expired = toPublicError(new AppError('URL_EXPIRED', '链接过期', 422))
  assert.equal(expired.action, 'retry')
  assert.equal(expired.retryable, true)
})

test('可以覆盖默认 action / retryable / hint', () => {
  const error = new AppError('DOWNLOAD_FAILED', '下载失败', 502, {
    action: 'none',
    retryable: false,
    hint: '自定义提示'
  })
  const info = toPublicError(error)
  assert.equal(info.action, 'none')
  assert.equal(info.retryable, false)
  assert.equal(info.hint, '自定义提示')
})

test('未知错误统一归类为 INTERNAL 且可重试', () => {
  const info = toPublicError(new Error('boom'))
  assert.equal(info.code, 'INTERNAL')
  assert.equal(info.action, 'retry')
  assert.equal(info.retryable, true)
})
