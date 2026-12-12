# schema

- `media-plan.schema.json`：`MediaPlan` 的 JSON Schema（draft-07）。
- 校验统一走 `packages/contract/src/validate.ts` 的 `validateMediaPlan`；服务端映射测试与 `media-core` 客户端示例共用，不在调用方另配 Ajv。

改字段时同步更新 `packages/media-core/src/types.ts`、服务端 `src/plan.ts`、Dart `apps/flutter/lib/core/media/plan.dart` 和 `apps/services/media-resolver/docs/api.md`。
