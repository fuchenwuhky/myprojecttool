# 智能体采集接入与真机导入验证（COD-20261023-507）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261023-507-C02-BE-AgentIngest |
| 版本与日期 | v0.1，2026-10-23，Asia/Shanghai |
| 分支 | `backend/C02` |
| 范围 | 三家智能体适配器（Qoder / Codex / Gemini-Antigravity）+ 隔离真机导入 |
| 取证 | 文本：隔离库计数、目录扫描结果；**未写入真实业务库** |

## 1. 交付内容

| 智能体 | 读取 | 入库 | 接口 |
|---|---|---|---|
| Qoder | `~/.qoder/logs/sessions/**/segments/*.jsonl`（`ts/seq/type/data.phase`） | 按 `seq` 去重，`session.*`→`session_start`，其余→`tool_activity` | `agent.scanQoder` |
| Codex | `~/.codex/sessions/**/rollout-*.jsonl`（`timestamp/ordinal/type/payload.type`） | 按 `ordinal` 去重，`session_meta`→`session_start` | `agent.scanCodex` |
| Gemini/Antigravity | `~/.gemini/antigravity/brain/*/.system_generated/messages/*.json`（`timestamp/renderDetails.messageTitle`） | 以时间毫秒去重 | `agent.scanGemini` |

三家共用：只读源目录、偏移按文件路径哈希持久化、坏行计数跳过、来源归属校验（跨项目 `SCOPE_DENIED`）。

## 2. 隔离真机导入结果（2026-10-23 17:37）

在测试 harness 的临时工作区与临时库内，直接读取真实日志目录（只读）导入：

| 智能体 | 文件/会话 | 入库事件 | 坏行 | 失败文件 |
|---|---|---|---|---|
| Qoder | 299 文件 | **106,161** | 0 | 0 |
| Codex | 30 文件 | **88,999** | 0 | 1（`rollout-2026-09-20T17-09-56-…jsonl`） |
| Gemini/Antigravity | 6 会话 | **383** | 0 | 0 |
| 合计 | — | **102,897** | 0 | 1 |

按类型：`tool_activity` 102,292、`session_start` 605。

## 3. 说明与边界

- 以上数字来自**临时库**，真实库未写入、未修改；临时库在探针结束时随 harness 清理；
- 单文件失败记录在 `failed` 数组，不中断其余文件；失败原因待单独排查（不猜测）；
- 迁移/定时扫描（服务启动自动采集）尚未接线，目前通过三个 `agent.scan*` 接口按来源显式触发。

## 4. 下一步

1. 服务启动时按来源自动扫描（默认路径或来源配置）；
2. 失败文件根因排查并补用例；
3. 工作台看板与记录页展示这些真实来源；
4. 安装包构建收尾。

## 5. 大文件验证（2026-10-23 18:02 补充）

此前 Codex 唯一失败文件实为 **820,264,047 字节**（约 820MB），原实现整文件读入内存导致失败。改为 4MB 分块读取后，隔离库单文件导入结果：

| 项 | 值 |
|---|---|
| 文件 | ollout-2026-09-20T17-09-56-…_01a0be14….jsonl |
| 耗时 | 246,050 ms（约 4 分 6 秒） |
| 入库事件 | **57,170** |
| 坏行 | 0 |
| 读到偏移 | 820,264,047（= 文件大小） |
| 库内行数 | 57,170（一致） |

结论：大文件不再失败，内存占用与文件大小解耦；耗时较长属正常（57k 次 INSERT + 820MB 解析）。
