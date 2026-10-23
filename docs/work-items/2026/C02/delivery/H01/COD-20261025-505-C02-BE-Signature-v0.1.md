# S5 智能体签名（后端，COD-20261025-505）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261025-505-C02-BE-Signature |
| 版本与日期 | 2026-10-24，Asia/Shanghai |
| 分支 | `backend/C02` |
| 依据 | DES-20261025-001 §7、CHK-20261025-001 S5 |
| 状态 | 后端完成（签名生成/去重/查询）；页面徽章待做 |

## 1. 后端

- `packages/service/signature/sign.ts`：
  - `createSignature`：接收 agent/tool/model/source/session/assignment/task/起止时间/产出清单；
  - `artifactsHash`：产出按 path 排序后 JSON 的 sha256；
  - `signatureHash`：对（项目|任务|任职|来源|会话|agent|tool|model|起止|产出哈希）的 sha256；
  - 重复 `signatureHash` → 拒绝（只追加不改写）；
  - `listSignatures`：按项目/任务查询，最多 200 条。
- 表 `agent_signature`（schema v11 已建）。

## 2. 实测（运行中应用）

```text
artifact：docs/work-items/2026/C02/plan/PLN-20261022-001-C02-BE-v0.1.md
sha256  ：0F3CD9B1F655B14EC01F3E5DA21046F49BC7DB84EC2B5385F3DBE9672FD8AD90
首次签名：ok=true，signatureHash 40cb692900f5…
重复签名：ok=false，CONFLICT_VERSION
列表     ：total=1
```

## 3. 检查

typecheck 通过、单元 38/38、结构 0。

## 4. 未完成（下一步）

1. 页面徽章：记录页“签名”列、文档馆正文底部签名块；
2. 文档尾部签名块自动追加（HTML 注释格式）；
3. 主进程系统通知（S4 遗留）。
