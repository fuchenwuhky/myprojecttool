# 待核对记录归属接口落地（COD-20261023-515）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261023-515-C02-BE-Attribution |
| 版本与日期 | v0.1，2026-10-23，Asia/Shanghai |
| 依据 | COD-20261023-047 设计草案（S4 输入）、CHK v0.3 §3 S4 |
| 分支 | `backend/C02` |

## 1. 实现

| 项 | 内容 |
|---|---|
| 接口 | `observation.assign({projectId, observationId, planRevisionId, stageId, assignmentId})` |
| 校验 | 观察存在且属于项目；计划版本存在；阶段属于该版本；任职属于项目与任务（不满足分别 `NOT_FOUND`/`SCOPE_DENIED`/`INVALID_INPUT`） |
| 写入 | 取该任务该阶段最新 `run_binding`，把观察的 `task_id/run_id/binding_id` 指向它，`pending_review=0`；记审计 `observation.assign` |
| 不变 | 不改 `occurred_at`、`duplicate_count`、原始摘要 |

## 2. 用例与检查

| 项 | 结果 |
|---|---|
| `tests/service/attribution/assign.test.ts` | 1/1：待核对记录归属后 `pending_review=0`、`run_id`/`binding_id` 与绑定一致、审计存在 |
| `npm run typecheck` | 通过 |
| 结构 | issues 0 |

## 3. 未完成

- UI 尚无“指定步骤”入口（记录面板列出待核对后，需要步骤下拉 + 调用该接口）；
- 跨项目/失效任职的拒绝分支有实现但缺独立用例。
