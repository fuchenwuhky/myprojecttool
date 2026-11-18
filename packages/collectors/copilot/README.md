# Copilot 会话采集（C03 第十刀）

- 读两种本机 JSONL：`%APPDATA%\Code\User\workspaceStorage\*\chatSessions\*.jsonl` 与
  `...\GitHub.copilot-chat\transcripts\*.jsonl`；先拷少量去凭证样本到隔离盘再扫。
- `transcripts` 只收 `user.message`／`assistant.message` 的 `content`；
  `chatSessions` 只收 `kind=0` 快照里的 `requests`（user 取 `message.text`／`parts`，assistant 取 `response` 文本项）。
- 工具调用、推理、`session.start`、`turn_start/end`、`kind=1/2` 增量行不取正文。
- 摘要写人话：`用户：…`／`助手：…`；不写 `token_count`、`function_call`、`tool_activity` 机内名。
- 打码复用 `../cursor/redact.js`，内容键复用 `../cursor/read.js` 的 `textKeyOf`／`lineKeyOf`，不复制第二份。
- `occurred_at` 有 ISO／epoch 毫秒则写入，没有则如实空；去重、偏移、授权根前缀校验与凭证目录跳过同前几刀。
- 本刀不接自动采集：不改 `service/agents/kinds.ts` 的 `AGENT_KINDS`，只登记 `copilot` 工具项。
