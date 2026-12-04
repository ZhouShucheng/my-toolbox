import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filterByMaxHeight, qualityRange, shortSide } from '../src/quality.ts'

test('画质档位按短边判断，竖屏取宽边', () => {
  assert.equal(shortSide({ width: 1920, height: 1080 }), 1080)
  assert.equal(shortSide({ width: 1080, height: 1920 }), 1080)
  assert.equal(shortSide({ width: 720, height: 1280 }), 720)
  assert.equal(shortSide({ width: 0, height: 1280 }), 1280)
})

test('qualityRange 返回短边最小和最大值', () => {
  assert.deepEqual(
    qualityRange([
      { width: 3840, height: 2160 },
      { width: 1080, height: 1920 },
      { width: 720, height: 1280 }
    ]),
    { min: 720, max: 2160 }
  )
  assert.equal(qualityRange([]), null)
  assert.equal(qualityRange([{ width: 0, height: 0 }]), null)
})

test('不传上限时返回原候选列表', () => {
  const items = [
    { width: 3840, height: 2160 },
    { width: 1280, height: 720 }
  ]
  assert.equal(filterByMaxHeight(items), items)
})

test('过滤高于上限的候选，保留上限内最高档', () => {
  const items = [
    { width: 3840, height: 2160 },
    { width: 1080, height: 1920 },
    { width: 720, height: 1280 }
  ]
  assert.deepEqual(filterByMaxHeight(items, 1080), [items[1], items[2]])
  assert.deepEqual(filterByMaxHeight(items, 720), [items[2]])
  assert.deepEqual(filterByMaxHeight(items, 2160), items)
})

test('没有低于上限的候选时退回最低档，尽量下载', () => {
  const items = [
    { width: 1920, height: 1080 },
    { width: 1280, height: 720 }
  ]
  assert.deepEqual(filterByMaxHeight(items, 200), [items[1]])
})

test('缺少尺寸的候选不参与上限筛选，全缺时保留全部', () => {
  const items = [
    { width: 1920, height: 1080 },
    { width: 0, height: 0 }
  ]
  assert.deepEqual(filterByMaxHeight(items, 720), [items[0]])

  const unknown = [{}, { width: 0, height: 0 }]
  assert.equal(filterByMaxHeight(unknown, 720).length, 2)
})
