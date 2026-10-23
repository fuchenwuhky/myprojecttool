# S5 文档签名徽章（COD-20261025-511）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261025-511-C02-BE-SignBadge |
| 版本与日期 | 2026-10-24，Asia/Shanghai |
| 分支 | `backend/C02` |
| 依据 | DES-20261025-001 §7、CHK-20261025-001 S5 |
| 状态 | 文档徽章可用；记录页徽章待做 |

## 1. 实现

- `c02OpenDoc` 打开正文后调用 `c02DocSignatureBadge`：拉 `signature.list`，若当前文件出现在任一签名的 `artifacts[].path` 中，在正文底部追加徽章；
- 徽章内容：`签名：<agent> · <model> · <signatureHash 前 12 位>…`，只读。

## 2. 实测

```text
文档馆 → 打开 docs/work-items/2026/C02/plan/PLN-20261022-001-C02-BE-v0.1.md
正文末尾：签名：dsh · deepseekv4.1flash · 40cb692900f5…
```

## 3. 检查

typecheck 通过、单元 38/38、结构 0。

## 4. 未完成

1. 记录页签名徽章（签名按产出文件维度，不按记录行，需先定映射）；
2. 文档尾部签名块自动追加（HTML 注释）；
3. 文档馆搜索 UI 接线（后端 `docs.search` 已就绪，回车触发已在面板实现，待补结果展示）。
