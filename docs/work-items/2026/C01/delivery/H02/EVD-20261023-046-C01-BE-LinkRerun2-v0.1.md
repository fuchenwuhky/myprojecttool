# 联动复跑补跑证明（EVD-20261023-046）

| 字段 | 内容 |
|---|---|
| 文档编号 | EVD-20261023-046-C01-BE-LinkRerun2 |
| 版本与日期 | v0.1，2026-10-23，Asia/Shanghai |
| 对应 | [COD-20261023-045](COD-20261023-045-C01-BE-LinkRerun2-v0.1.md)、STA-20261022-003 |
| 取证方式 | 文本化：库只读查询、接口返回、DevTools 渲染层转录、构建哈希；零截图（DEC-20261021-002） |

## 1. 复跑命令与输出（转录）

| 步骤 | 命令 | 输出要点 |
|---|---|---|
| 前态 | 只读查询 `run WHERE session_ref=session-38a202f6…` | `null`；run 总数 109 |
| 人工关联 | CDP 执行 `window.myprojecttool.bindRun({...})` | `ok:true`，`objectId=aa6ed9b3…`，`requestId=0c59f09b…`，绑定 `87b6e17b…`，`origin=manual` |
| 后态 | 只读查询 run/run_binding/audit | run `declared`；绑定 `effective_to=null`；审计 `run.bind succeeded` |
| 入库 | 只读查询最新 observation | seq 13735，`occurred_at=2026-10-23T04:33:26.412Z`，`received_at=2026-10-23T04:33:27.043Z` |
| 接口可见 | `window.myprojecttool.listObservations({projectId,limit:50})` | 返回 seq 13735 行，时间同入库，`pendingReview=false` |
| 页面可见 | 渲染层 DOM 文本采样（12:33:29 / 12:33:34 / 12:33:59） | `发生: 09:08:37 / 09:08:26 / 09:08:22`，未出现 12:33 记录（缺陷） |
| 构建 | 同一干净树连续两次 `npm run package:internal` | 两次 exe `87AFD978…D74A2`、asar `648FBEC6…E3F90CA` 完全一致 |

## 2. 哈希与来源

| 项 | 值 |
|---|---|
| 源分支/提交 | frontend/C01 `f8d5629`（工作树干净） |
| exe | 246,302,720 字节 `87AFD978B297DF1600B48AEFE21B5968E86A185ED94A89DB272508E6D36D74A2` |
| asar | 19,950,200 字节 `648FBEC6E108C8AA4F04A27D59E607BDA5C15A9E8F7EA54AD498C2543E3F90CA` |
| 库 | 只读；写操作仅 `run.bind` 一次（人工关联），另有 `source.setEnabled` 审计为开窗操作 |

## 3. 判读

- 通过：写操作闭环（前后态+审计+接口返回）、产生/入库/接口可见三段时间戳、产物双构建一致、探针 99 答复。
- 未通过：页面 DOM 未显示最新记录（F2 页面可见部分）；待核对记录无单条归属接口；新产物哈希待计划方预确认。
- 041～044 为过程记录，本 EVD 与 COD-045 成对，覆盖补跑范围；041～044 不再单列 EVD。
