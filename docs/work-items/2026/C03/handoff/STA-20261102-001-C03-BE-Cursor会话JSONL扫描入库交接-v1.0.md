# C03 后端：Cursor 会话 JSONL 扫描入库（第一刀）

| 字段 | 内容 |
|---|---|
| 文档编号 | STA-20261102-001 |
| 版本 | v1.0 |
| 日期 | 2026-11-02，Asia/Shanghai |
| 状态 | **已被吸收，不要单独转交。** 范围并进 [STA-20261102-007](STA-20261102-007-C03-BE-Cursor会话扫描入库交接-v1.0.md)。见 [DEC-20261102-009](../../../../decisions/DEC-20261102-009-调研收口与三角色第一刀开工决定-v1.0.md) |
| 来源 | [DEC-20261102-007](../../../../decisions/DEC-20261102-007-桌面快捷方式与C03多助手接入开工决定-v1.0.md)、[PLN-20261102-001](../plan/PLN-20261102-001-C03-多助手会话接入-v0.1.md) |
| 维护角色 | 集成与交接：当前 Cursor 会话；Grok 4.7（会话声明，未独立核验） |
| 适用范围 | 只把 Cursor JSONL 扫进**隔离库**。不含 hook、不含其他助手、不含真实库 |
| 审批依据 | DEC-007。GOV-0004 v0.4 |

开工前读 GOV-0004。先写会红的测试。

## 1. 接收

后端施工。工作树 `D:/myprojecttool-worktrees/C03-BE`，分支 `backend/C03`，起点 `a93ccf7`，追加，不改写。登记智能体／模型。

隔离盘：`D:\myprojecttool-local\C03\s1-userdata`（自建，带 `OWNER.txt`）。启动或测库只许指这里。

## 2. 做什么

1. 新适配器，建议 `packages/collectors/cursor/`（子目录，遵守每目录 ≤5 个手写文件、每文件 ≤500 行、函数 ≤60）。
2. 读 `%USERPROFILE%\.cursor\projects\**\agent-transcripts\**\*.jsonl`。本机现约 332 个文件，先拷 **少量样本** 进隔离盘再扫，不要把整盘秘密会话直接灌进库。样本去凭证。
3. 用户句／助手可见句变成现有 `observation` 行：`source` 工具名 `Cursor`，`session_ref` 用会话 id，`occurred_at` 有则 ISO，无则如实空。走现有去重，重扫不双份。
4. 未列入授权根的路径拒绝。不写 `~/.cursor/hooks.json`。
5. 测试：夹具 JSONL → 条数对；重扫 duplicate；越权路径失败。集成只打隔离库。

## 3. 禁止

- 不写 `%APPDATA%\myprojecttool C01 内部验证`。不停桌面上正在跑的应用。
- 不关、不重启 dsh。不换 0.2.8。
- 不加 METHODS 别名。不做 Claude／反重力／Codex／Copilot。不装 hook。
- 不搬 OpenClaw 仓库。真要抄代码先写许可证。
- 不改 C01-BE／C02-BE。不推远端。

进度写「提交待验收」。复验预按 ACC-20261102-007。

签发：本对话集成与交接；Cursor；Grok 4.7（会话声明，未独立核验）；2026-11-02。
