# 智能体接入矩阵（2026-10-23 实测）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261023-506-C02-BE-AgentMatrix |
| 版本与日期 | v0.1，2026-10-23，Asia/Shanghai |
| 分支 | `backend/C02` |
| 取证方式 | 只读探测：PATH 命令、数据目录、文件计数与最新修改时间（未读取对话内容） |

## 1. 本机已发现的智能体与数据源（实测）

| 智能体 | 入口 | 本地数据 | 规模 | 最新写入 |
|---|---|---|---|---|
| Claude Code | `claude`（npm 全局） | `~/.claude/projects/**/*.jsonl` | 81 文件 / 13 jsonl | 2026-09-30 |
| Codex | `~/.codex` | `~/.codex/sessions/**/*.jsonl`（rollout-*.jsonl） | 115 文件 / 30 jsonl | 2026-10-18 |
| Gemini CLI | `~/.gemini` | 含 `conversation_summaries.db` 等 | 7003 文件 / 650 jsonl / 6 db | 2026-10-22 |
| Qoder | `%LOCALAPPDATA%\Programs\Qoder` | `~/.qoder`（含 308 jsonl） | 1666 文件 | 2026-10-23（今天） |
| Cursor | `cursor` / `cursor-agent` | `%APPDATA%\Cursor\User\globalStorage`（`state.vscdb`、`conversation-search.db`） | 2676 文件 / 2 db | 2026-10-15 |
| Windsurf | `~/.windsurf` | 扩展与配置为主，无 jsonl | 294 文件 | 2026-04-23（久未用） |
| Copilot CLI | VS Code 扩展内 `copilot` | `%APPDATA%\Code\User\globalStorage\github.copilot-chat\` | 422 文件 / 2 jsonl / 3 db | 2026-10-20 |
| Cline | `cline`（npm 全局） | 经 VS Code globalStorage 落盘 | 同上 | — |
| opencode | `opencode` | `~/.local/share/opencode/opencode.db` | 54 文件 / 1 db | 2026-09-30 |
| Antigravity（反重力） | 应用已安装 | 应用数据目录待定位 | — | — |
| dsh | 已接入 | `~/.dsh/sessions/**` | 已在 0.2.7 插件采集 | 今天 |

## 2. 适配优先级（按可采集性与新鲜度）

1. **Qoder**（今天仍在写、308 个 jsonl）——第一优先；
2. **dsh**（已接入，作为基线对照）；
3. **Gemini CLI**（650 jsonl、10-22 仍写）；
4. **Codex**（30 jsonl，10-18 停）；
5. **Claude Code**（13 jsonl，09-30 停）；
6. **Cursor / Copilot / Cline**（SQLite/WAL，需只读快照或 VACUUM INTO 副本，风险更高）；
7. **Windsurf / opencode / Antigravity**（数据陈旧或未定位）。

## 3. 统一适配器约定（不复制各家实现）

- 只读：不写目标目录、不加锁；SQLite 用只读连接 + 导出副本；
- 增量：按文件偏移（jsonl）或 `mtime + 主键`（SQLite）去重，落库带 `source`、`session_ref`、`event_sequence`；
- 归一化：统一成 `{occurredAt, kind, summary, payloadHash}`，原文不落库；
- 失败：解析失败计 `parseErrors` 并跳过，不中断其他来源；
- 凭证：不读取 token/密钥字段，命中即丢弃。

## 4. 下一步

1. 先做 Qoder jsonl 适配器（读取 → 归一化 → 现有 observation 入库链路）+ 测试；
2. 再做 Gemini CLI 与 Codex；
3. Cursor 系用只读副本方案，单列风险说明；
4. 每接入一家，在本文追加“实测事件样例（脱敏）”与 COD/EVD。
