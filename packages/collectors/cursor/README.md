# Cursor 会话转写采集（C03 第一刀）

- 读 `%USERPROFILE%\.cursor\projects\**\agent-transcripts\<会话id>\<会话id>.jsonl`。
- 只取 `message.content` 里的 `text` 项：用户与助手可见的句子各成为一条观察；工具调用块不取正文。
- 入库前打码：私钥块、`sk-`／`ghp_`／`xox*`／AKIA、JWT、Bearer、`scheme://user:pass@` 与键值型密钥。
- 摘要写人话：`用户：…`／`助手：…`；不写 `tool_activity`、`类别 shell`、`file` 这类机内名。
- 去重按打码后文本的内容键；重扫同一偏移不再入库，换偏移重扫只记重复。
- 不出授权根：`isWithinRoot` 前缀校验，越权路径直接拒绝且不读文件；凭证目录整段跳过。
- 偏移落 `offsetDir`；轮转或截断时从头重读，靠内容键去重。
- 本刀只写隔离库；真实 roaming 库、hook、别家助手都不做。
