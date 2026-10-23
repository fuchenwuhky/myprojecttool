# 联动复跑补跑（COD-20261023-045）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261023-045-C01-BE-LinkRerun2 |
| 版本与日期 | v0.1，2026-10-23，Asia/Shanghai |
| 依据 | STA-20261022-003、RWK-20261022-001 §2、DEC-20261023-001（先决解除） |
| 分支 | backend/C01 @`a0889b3` 起；应用源代码 frontend/C01 @`f8d5629` |
| 结论 | 写操作闭环完成（人工关联写入，含前后库内与审计证据）；三时间戳具备产生/入库/接口可见，**页面 DOM 仍显示旧列表（F2 部分未达成）**；产物两次构建哈希一致；探针 99 书面答复见 §4；EVD 见 EVD-20261023-046 |

## 1. 写操作闭环（人工关联）

- 操作：对真实会话 `session-38a202f6…` 在工具关联页做“确认关联”，调用桥接口
  `window.myprojecttool.bindRun({projectId, taskId, sourceId, sessionRef, planRevisionId, stageId, assignmentId})`。
- 前态（只读）：该会话 `run` 不存在；全库 run 数 109；待核对记录 8 条。
- 接口返回：`ok:true`、`requestId=0c59f09b-3afe-4636-9a8f-5b754715bafa`、`objectId=aa6ed9b3-8ee9-40fd-b64e-a5febb270a20`，
  `run.sessionCheck="declared"`（该会话候选窗口已过期，未升级为 verified），绑定 `87b6e17b-d1f5-46ec-a348-0b8e6b989df1`、`origin=manual`、`effectiveFrom=2026-10-23T04:33:19.209Z`。
- 后态（只读）：`run aa6ed9b3… session_check=declared`；`run_binding` 一行，`stage_id=9483b251…`、`effective_to=null`；
  审计 `run.bind / run / succeeded`。
- 已知缺口：当前产品没有“单条待核对记录改归属”的接口，只有会话级人工关联（本次即该路径）；8 条待核对记录仍待后续接口。

## 2. 三时间戳（文本证据）

| 段落 | 值 |
|---|---|
| 产生 | `occurred_at=2026-10-23T04:33:26.412Z`（seq 13735，会话 `session-37650e1f…`） |
| 入库 | `received_at=2026-10-23T04:33:27.043Z`（差 631ms） |
| 接口可见 | `listObservations` 返回该行（`occurredAt/receivedAt` 同上，`pendingReview=false`） |
| 页面可见 | **未达成**：DOM 采样（12:33:29 / 12:33:34 / 12:33:59）显示 `发生: 09:08:37 / 09:08:26 / 09:08:22`，即页面列表未刷新到最新记录；刷新与重进页面后仍相同，属页面数据绑定缺陷 |

## 3. 产物锁定

- 源：frontend/C01 @`f8d5629`（工作树干净），`npm run package:internal` 连续两次构建。
- 两次一致：exe 246,302,720 字节 `87AFD978B297DF1600B48AEFE21B5968E86A185ED94A89DB272508E6D36D74A2`；
  asar 19,950,200 字节 `648FBEC6E108C8AA4F04A27D59E607BDA5C15A9E8F7EA54AD498C2543E3F90CA`。
- 说明：该组哈希**不等于**登记值（exe `fe369f82…`、asar `5848893f…`），因本轮改动含已批准的默认发现窗口语义与工作台/记录刷新等前端功能；同树两次构建一致，无“同尺寸第三哈希”。请计划方对新值预重算确认。

## 4. 探针 99 书面答复

- 探针 132～135（20:03:54 前后的四次启动）均为**我手工/诊断触发的启动**：一次为会话确认（`--c01-session`），其余为 CDP 调试启动（`--remote-debugging-port=9222`）。
- 四次均无“自动重启”行为：应用代码不含自动重启逻辑；记录中的连续运行目录来自每次显式启动。
- 有界：单次启动的最长存活由我显式结束（重建前 kill 或命令结束）；不存在无限自启循环。

## 5. 未达成项

- 页面 DOM 未显示最新记录（F2 页面可见部分）：属前端数据绑定缺陷，需修复后重取 DOM 文本证据；
- 待核对记录 8 条无单条归属接口（产品缺口）；
- 新产物哈希待计划方确认。
