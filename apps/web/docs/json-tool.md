# JSON 工具

> **冻结的旧 Web**：`apps/web` 只接受发版级修复，新功能在 `apps/flutter`。本文描述的是旧 Vue 实现，只作维护参考。

JSON 校验、格式化 / 压缩、草稿和状态提示。通用约定见 `architecture.md`。

## 处理流程

```
输入 textarea
  └─ parseJson(text)
       ├─ findSyntaxError()：自写递归下降校验，给出行/列/位置
       └─ JSON.parse()：校验通过后取真实值
          └─ formatJson / minifyJson
             └─ 输出 pre + 状态条
```

## 校验器（`src/utils/json.ts`）

- **为什么不用 `JSON.parse` 的报错**：V8 的错误信息随版本变化，部分错误（如 `Unexpected token '}'`）不带位置。
- `findSyntaxError` 自己扫描 JSON：字符串 / 转义、数字、对象、数组、字面量、尾随内容。
- 错误信息用中文，`JsonFailure` 带 `line` / `column` / `position`。
- 最大嵌套 **512 层**，超出返回「嵌套层级过深」，避免递归爆栈。
- 校验通过后再 `JSON.parse` 取值；`toFailure` 只作为引擎差异的兜底。
- 错误提示要可操作：能定位就给行 / 列，不能定位就说清楚下一步。

## 页面行为（`src/views/JsonToolView.vue`）

- 顶部三个动作按钮：格式化、压缩、校验；用 `activeAction` 记录最后执行的 `format | minify | validate`，只给当前动作加 `btn-primary` 和 `aria-pressed`。
- 格式化支持 2 / 4 空格缩进和按键名排序；压缩输出单行；校验只定位错误，不改变输入。
- 格式化 / 压缩后记录 `formattedFrom`；输入或缩进 / 排序选项再变化会清空旧输出，同时清空 `activeAction`，避免复制到过期结果或高亮不一致。
- 支持示例、文件导入 / 拖拽、复制输出、下载结果和清空输入。
- 编辑区固定高度（桌面 360px / 移动 260px，最大 60–70vh）+ 内部滚动，避免大 JSON 把页面撑长。
- 移动端 textarea 字号 16px，避免 iOS 聚焦自动放大。

## 状态提示

- 桌面端状态条保持内联；`820px` 以下改为带遮罩的居中弹窗（`.status-layer` 固定全屏、`.status-backdrop` 点击关闭、避开 safe-area），空闲状态隐藏。
- 成功提示 5 秒后自动消失；错误提示保留，弹窗和桌面状态条都带「关闭提示」按钮（`dismissStatus`）。
- 新提示会清掉旧定时器，组件卸载时也清理。

## 草稿与选项

- `json-toolbox:draft`：输入草稿，400ms 防抖，最大 512KB，超出则不保存。
- `json-toolbox:json-options`：JSON 字符串 `{ indent: 2|4, sortKeys: boolean }`。
- 所有 localStorage 读写都包 `try/catch`，隐私模式 / 存储满时不能崩。

## 测试同步

- 修改校验逻辑时，同步扩充 `scripts/test-json.mjs` 的合法 / 非法样本。
- `scripts/smoke.mjs` 覆盖格式化 + 按键名排序、压缩、错误定位 3:8、动作按钮高亮互斥、手机端状态弹窗和关闭提示。
