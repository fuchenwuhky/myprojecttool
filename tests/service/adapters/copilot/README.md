# Copilot 适配器用例

`scan.test.ts` 覆盖：

- `transcripts`（事件行）与 `chatSessions`（`kind=0` 快照）两种 JSONL 各收一问一答；`session.start`、`tool.execution_start`、`kind=1` 增量行不入库；摘要写「用户：／助手：」，`occurred_at` 非空；`findToolByToolName("Copilot")` 认到 `copilot`；
- 重扫同一偏移不入库，换偏移重扫只记重复，行数不变；
- 授权根外路径被拒绝且不读文件；
- 夹具里的假凭据（`sk-` 与 PEM 块）入库前被打码，库内无原文。

打码与内容键复用 `packages/collectors/cursor/` 的实现，不复制第二份。夹具在临时目录生成，库走隔离目录。
