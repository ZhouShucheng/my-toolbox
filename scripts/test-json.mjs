import assert from 'node:assert/strict'
import {
  byteLength,
  describeJson,
  formatBytes,
  formatJson,
  minifyJson,
  parseJson
} from '../src/utils/json.ts'

// 格式化 + 递归按键排序
const formatted = formatJson('{"b":2,"a":{"d":4,"c":3}}', 2, true)
assert.equal(formatted.ok, true)
assert.equal(
  formatted.text,
  '{\n  "a": {\n    "c": 3,\n    "d": 4\n  },\n  "b": 2\n}'
)
console.log('✓ 格式化 + 键排序')

// 压缩
const minified = minifyJson(' { "a": 1 } ')
assert.equal(minified.ok, true)
assert.equal(minified.text, '{"a":1}')
console.log('✓ 压缩')

// 错误位置：第 3 行第 8 列
const broken = formatJson('{\n  "a": 1,\n  "b": }\n', 2, false)
assert.equal(broken.ok, false)
assert.equal(broken.line, 3)
assert.equal(broken.column, 8)
console.log('✓ 错误定位 3:8')

// 合法样本
const validSamples = [
  'null',
  'true',
  'false',
  '0',
  '-0',
  '1.5',
  '1e10',
  '-2.5E-3',
  '"hello"',
  '"\\u4e2d\\u6587"',
  '"a\\/b"',
  '"\\""',
  '{}',
  '[]',
  '{"a":[1,{"b":null}]}',
  ' [ 1 , 2 , 3 ] ',
  '{"emoji":"😀"}',
  '"\\ud83d\\ude00"'
]
for (const sample of validSamples) {
  assert.equal(parseJson(sample).ok, true, `应接受：${sample}`)
}
console.log(`✓ 合法样本 ${validSamples.length} 个`)

// 非法样本
const invalidSamples = [
  '',
  '   ',
  '{',
  '[',
  '{"a"',
  '{"a":}',
  '{"a":1,}',
  '[1,2,]',
  '{a:1}',
  "{'a':1}",
  '{"a":01}',
  '{"a":.5}',
  '{"a":1.}',
  '{"a":+1}',
  '{"a":NaN}',
  '{"a":1 "b":2}',
  '{"a":1}}',
  'tru',
  'nulll',
  '"abc',
  '"a\nb"',
  '"\\q"',
  '"\\u12"',
  '// comment\n{}',
  '{}\n{}'
]
for (const sample of invalidSamples) {
  assert.equal(parseJson(sample).ok, false, `应拒绝：${JSON.stringify(sample)}`)
}
console.log(`✓ 非法样本 ${invalidSamples.length} 个`)

// 嵌套深度保护
assert.equal(parseJson('['.repeat(100) + ']'.repeat(100)).ok, true)
const tooDeep = parseJson('['.repeat(600) + ']'.repeat(600))
assert.equal(tooDeep.ok, false)
assert.match(tooDeep.message, /嵌套层级过深/)
console.log('✓ 嵌套深度保护')

// 描述与字节统计
const arrayValue = parseJson('[1,2,3]')
assert.equal(arrayValue.ok, true)
assert.equal(describeJson(arrayValue.value), '数组 · 3 项')
const objectValue = parseJson('{"a":1,"b":2}')
assert.equal(objectValue.ok, true)
assert.equal(describeJson(objectValue.value), '对象 · 2 个键')
assert.equal(byteLength('中文'), 6)
assert.equal(formatBytes(1536), '1.5 KB')
console.log('✓ 描述与字节统计')

console.log('\nJSON 工具测试全部通过。')
