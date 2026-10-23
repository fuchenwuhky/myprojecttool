# 智能体采集导入证明（EVD-20261023-508）

| 字段 | 内容 |
|---|---|
| 文档编号 | EVD-20261023-508-C02-BE-AgentIngest |
| 版本与日期 | v0.1，2026-10-23，Asia/Shanghai |
| 对应 | [COD-20261023-507](COD-20261023-507-C02-BE-AgentIngest-v0.1.md) |
| 取证方式 | 文本化：隔离库计数与扫描结果 JSON；零截图；未写真实业务库 |

## 1. 探针脚本与输出（转录）

探针脚本位于仓库外的本地工具目录，使用测试 harness 建临时工作区与临时库，调用三个适配器的目录扫描函数：

```
qoder  : files 299, stored 106161, errors 0, failed []
codex  : files 30,  stored 88999,  errors 0, failed ["...rollout-2026-09-20T17-09-56-...jsonl"]
gemini : sessions 6, stored 383, duplicates 0, failed []
total  : 102897
byKind : tool_activity 102292, session_start 605
```

## 2. 单元用例（文本证据）

| 用例 | 结果 |
|---|---|
| `tests/service/adapters/qoder/read.test.ts` | 2/2（字段映射、坏行与增量） |
| `tests/service/adapters/qoder/ingest.test.ts` | 1/1（入库 2 条、重读 0 条） |
| `tests/service/adapters/qoder/scan.test.ts` | 1/1（两文件各 1 条、重扫 0 条） |
| `tests/service/adapters/codex/ingest.test.ts` | 1/1（2 条、偏移=字节数、重读 0） |
| `tests/service/adapters/codex/scan.test.ts` | 1/1（递归 2 文件、忽略非 rollout） |
| `tests/service/adapters/gemini/ingest.test.ts` | 1/1（2 条、重扫全重复） |
| 全量单元 | 38/38 |

## 3. 判读

- 通过：三家格式解析、去重键、目录扫描、接口归属校验均有实现与用例；真机只读导入 102,897 条事件，坏行 0。
- 未达成：服务启动自动扫描未接；Codex 单文件失败原因未定性；UI 尚未展示这些来源。
