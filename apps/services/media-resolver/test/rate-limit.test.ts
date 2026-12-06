import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clearRateLimit, rateLimit } from '../src/rate-limit.ts'

test('limit 为 0 时不限制', () => {
  clearRateLimit()
  for (let i = 0; i < 5; i += 1) {
    assert.equal(rateLimit('ip-a', 0).allowed, true)
  }
})

test('固定窗口内超过上限后拒绝，窗口重置后恢复', () => {
  clearRateLimit()
  const now = 1_000_000
  assert.equal(rateLimit('ip-b', 2, 1000, now).allowed, true)
  assert.equal(rateLimit('ip-b', 2, 1000, now + 10).allowed, true)
  const blocked = rateLimit('ip-b', 2, 1000, now + 20)
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.retryAfterSeconds, 1)
  assert.equal(rateLimit('ip-b', 2, 1000, now + 1001).allowed, true)
})

test('不同 IP 分开计数', () => {
  clearRateLimit()
  assert.equal(rateLimit('ip-c', 1, 1000, 5000).allowed, true)
  assert.equal(rateLimit('ip-d', 1, 1000, 5000).allowed, true)
  assert.equal(rateLimit('ip-c', 1, 1000, 5001).allowed, false)
})
