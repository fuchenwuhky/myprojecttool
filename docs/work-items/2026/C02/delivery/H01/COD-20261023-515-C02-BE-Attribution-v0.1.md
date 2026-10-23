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

## 4. UI 入口（2026-10-23 18:3x）

- 记录面板在“只看待核对”下列出“指定步骤”按钮；点击后拉取任务、计划版本、阶段与在职任职，弹出阶段选择；
- 真实项目实测：面板提示“无法归属：缺少在职任职”——该项目任职均已结束，属如实拒绝（未执行任何写入，真实库未被修改）；
- 渲染层拆为 live-data.js（引导/项目/看板）与 live-panels.js（记录/节点/成员/证据/提交/归属），避免单文件超 500 行。

## 5. 真实数据闭环演练（2026-10-23 19:00，用户指示"跑闭环"）

前态（只读查询）：待核对 **8** 条；任务 4852ae92… 有在职任职 7d3adb3c…（ended_at=null）。

操作（UI，打包应用）：
1. 打开工作台右下“真实记录” → 切“只看待核对”；
2. 对记录 e01a342d… 点“指定步骤”；
3. 选“核对阶段归属” → 调用 observation.assign。

后态（只读查询）：

| 项 | 值 |
|---|---|
| 观察 e01a342d… | pending_review=0、un_id=95fe2c96…、inding_id=c2f48923… |
| 绑定 c2f48923… | stage_id=954dbef7…、un_id=95fe2c96… |
| 待核对总数 | **8 → 7** |
| 审计 | observation.assign / e01a342d… / succeeded / 2026-10-23T11:00:58.067Z |
| UI | 面板标题变为“真实记录 · 只看待核对 · 7 条” |

演练中发现的缺陷并已修复：listAssignments 返回 {assignment, role, actor} 结构，原 UI 直接读 item.taskId/endedAt 导致误报“缺少在职任职”；已加 c02AssignmentRow() 统一取 ssignment 本体，修复后阶段选择面板正常列出三个阶段。
