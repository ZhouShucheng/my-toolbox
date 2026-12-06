# schema

- `media-plan.schema.json`：`MediaPlan` 的 JSON Schema（draft-07），由 `packages/contract/test` 用 Ajv 校验。

改字段时同步更新 `packages/media-core/src/types.ts`、服务端 `src/plan.ts` 和 `apps/services/media-resolver/docs/api.md`。
