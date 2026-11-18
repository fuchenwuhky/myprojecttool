# codex 适配器用例

覆盖该家日志的解析、入库、增量与去重；用例只在临时目录构造，不读取真实日志。

- `scan.test.ts`：旧适配器 `packages/collectors/adapters/codex/` 的类型名摘要口径（H00 基线，本刀未改）。
- `transcript.test.ts`：新采集器 `packages/collectors/codex/` 的可见句口径（COD/EVD-20261103-003）——
  只收用户与助手可见句、注入段与工具面不入库、重扫不双份、越权拒绝、假凭据打码、`Codex` 别名映射。
