# Codex 会话采集（C03 第五刀）

- 读 `%USERPROFILE%\.codex\sessions\<年>\<月>\<日>\rollout-*.jsonl`；先拷少量去凭证样本到隔离盘再扫。
- 按会话收：一个 `rollout-*.jsonl` 一段会话，`session_ref` 取文件名里的稳定会话 id（取不到才退回文件名）。
- 只取可见句：`type=response_item`、`payload.type=message`，`payload.role` 为 `user`／`assistant` 的
  `content[].text`。用户记 `用户：…`，助手记 `助手：…`。
- 不入库：`developer` 角色（应用上下文）、`<environment_context>`／`<user_instructions>`／`<app-context>`／
  `<external_codex_apps_open_page>` 这类系统注入段、`reasoning`、`custom_tool_call(_output)`、
  `function_call(_output)`、`event_msg`（`token_count`、`item_completed` 等）、`turn_context`、`token_usage_record`；
  也不写 `type`／`payload.type` 这类类型名当摘要。
- 打码复用 `../cursor/redact.js`，内容键复用 `../cursor/read.js` 的 `textKeyOf`、坏行键用 `lineKeyOf`，不复制第二份。
- `timestamp` 是有效 ISO 就写入 `occurred_at`，否则如实空；序号取 `ordinal`（缺失用行号）。
- 工具名用 `Codex`；`findToolByToolName("Codex")` 认到已登记的 `codex` 项（格式 `codex-rollout-jsonl-v1`），不新增 `TOOL_AGENTS`。
- 去重、偏移、授权根前缀校验与凭证目录跳过与 Cursor／Claude／反重力同口径；重扫不双份。
- 只读日志，不写 `~/.codex` 配置，不装官方 hook；本刀只写隔离库。
- 旧 `../adapters/codex/` 只按类型名写摘要，本目录不是它的替代交付，也不改它。
