# 反重力（Antigravity）会话采集（C03 第三刀）

- 读 `%USERPROFILE%\.gemini\antigravity*\brain\<会话 id>\.system_generated\logs\transcript.jsonl`；先拷少量去凭证样本到隔离盘再扫。
- 按会话收：一个 `transcript.jsonl` 就是一段会话，`session_ref` 取会话目录名（brain 下是稳定 uuid）。
- 只取可见句：`type` 为 `USER_INPUT` 的是用户那句（去掉 `<USER_REQUEST>` 包装与 `<ADDITIONAL_METADATA>` 段），
  `PLANNER_RESPONSE` 且有 `content` 的是助手那句。
- 不入库：`GENERIC`、`SYSTEM_MESSAGE`、`CHECKPOINT`、`ERROR_MESSAGE`、只有 `thinking`／`tool_calls`／
  `input_tokens` 的机内行；`gemini.message` 这类标题也不入。
- 打码复用 `../cursor/redact.js`，内容键复用 `../cursor/read.js` 的 `textKeyOf`／`lineKeyOf`，不复制第二份。
- 摘要写人话：`用户：…`／`助手：…`；`created_at` 是有效 ISO 就写入 `occurred_at`，否则如实空。
- 工具名用「反重力」；`findToolByToolName` 会把它认到已登记的 `gemini` 项，不新增 `TOOL_AGENTS`。
- 去重、偏移、授权根前缀校验与凭证目录跳过与 Cursor／Claude 同口径；重扫不双份。
- 只读日志，不写 `~/.gemini` 配置，不装官方 hook；本刀只写隔离库。
