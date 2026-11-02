# Claude Code 会话采集（C03 第二刀）

- 读 `%USERPROFILE%\.claude\projects\**\*.jsonl`；先拷少量去凭证样本到隔离盘再扫。
- 只取 `type` 为 `user`／`assistant` 的可见文本：`message.content` 为字符串或 `text` 项都算。
- 侧链（`isSidechain: true`）、工具调用块、`mode`／`snapshot` 等非消息行不取正文。
- 打码复用 `../cursor/redact.js`，内容键复用 `../cursor/read.js` 的 `textKeyOf`／`lineKeyOf`，不复制第二份。
- 摘要写人话：`用户：…`／`助手：…`；不写 `token_count`、`event_msg`、`tool_activity` 机内名。
- `timestamp` 是有效 ISO 就写入 `occurred_at`，没有或非法则如实空。
- 去重、偏移、授权根前缀校验与凭证目录跳过与 Cursor 第一刀同口径。
- 不装官方 hook，不写 `~/.claude/settings.json`；本刀只写隔离库。
