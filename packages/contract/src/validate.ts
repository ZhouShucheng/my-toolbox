import { readFile } from 'node:fs/promises'
import { Ajv } from 'ajv'

const schema = JSON.parse(
  await readFile(new URL('../schema/media-plan.schema.json', import.meta.url), 'utf8')
)

const ajv = new Ajv({ allErrors: true, strict: true })
const validate = ajv.compile(schema)

/** 校验 /api/plan 返回的 MediaPlan；服务端测试与客户端示例共用这一份 schema。 */
export function validateMediaPlan(plan: unknown): boolean {
  return validate(plan)
}

/** 上一次校验失败的原因，配合 validateMediaPlan 输出断言信息。 */
export function mediaPlanErrors(): unknown {
  return validate.errors
}
