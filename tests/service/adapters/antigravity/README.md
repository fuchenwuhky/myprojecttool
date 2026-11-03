# 反重力适配器用例

`scan.test.ts` 覆盖：

- 两个会话目录各入库可见发言；只收 `USER_INPUT` 与带 `content` 的 `PLANNER_RESPONSE`，
  `GENERIC`、`SYSTEM_MESSAGE`、只有 `thinking`／`tool_calls` 的机内行不入库；
  `<USER_REQUEST>` 包装与 `<ADDITIONAL_METADATA>` 段被去掉；`occurred_at` 非空；`session_ref` 取会话目录名。
- 重扫同一偏移不入库，换偏移重扫只记重复，行数不变。
- 授权根外路径被拒绝且不读文件。
- 夹具里的假凭据（`sk-` 与 PEM 块）入库前被打码，库内无原文。
- `findToolByToolName("反重力")` 认到已登记的 `gemini` 项，不新增 `TOOL_AGENTS`。

打码与内容键复用 `packages/collectors/cursor/` 的实现，不复制第二份。夹具在临时目录生成，库走隔离目录。
