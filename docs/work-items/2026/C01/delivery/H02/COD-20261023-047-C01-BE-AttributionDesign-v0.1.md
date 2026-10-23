# 待核对观察归属接口设计（C02 输入，未实现）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261023-047-C01-BE-AttributionDesign |
| 版本与日期 | v0.1，2026-10-23，Asia/Shanghai |
| 性质 | **设计草案**（C02 范围，等 `backend/C02` 第二次批准后实现；本文不含代码） |
| 触发 | 记录页缺陷与产品缺口：待核对记录（`pending_review=1`）只能靠会话级 `run.bind` 处理，没有单条改归属的入口；记录页“所属步骤”显示 `binding_id` 而非阶段名 |

## 1. 现状与缺口

| 现象 | 证据 |
|---|---|
| 待核对无人可改 | 库内 8 条 `pending_review=1`；桥接口只有 `bindRun/readRun/listObservations`，无单条归属 |
| 步骤列错显 | 页面文本 `第 c2f48923-3ac7-4c8d-9171-90c9c94d7a83 步`（bindingId 被当阶段名） |
| 归属语义 | 观察入库时带 `binding_id`（发送时刻的绑定）；跨绑定或未绑定即 `pending_review=1` |

## 2. 接口设计（建议）

```
observation.assign({
  projectId, observationId, planRevisionId, stageId, assignmentId, expectedRevision?
})
→ { ok, requestId, objectId, revision, data: { observationId, stageId, bindingId, pendingReview } }
```

规则：

1. 只能改本项目、本来源的观察；`observationId` 必须存在且属于该项目；
2. `stageId` 必须属于 `planRevisionId`；`assignmentId` 必须在职且属于该项目任务；
3. 写入 `observation.stage_id`（或等价归属列）并把 `pending_review` 置 0，同时写 `audit_record`（`observation.assign/succeeded`）；
4. 幂等：相同目标重复提交返回 `ok` 且不新增审计；
5. 失败码：`SCOPE_DENIED`、`CONFLICT_VERSION`、`VALIDATION_FAILED`；
6. 不改历史 `occurred_at`、不改 `duplicate_count`。

## 3. 页面改动（记录页）

1. 步骤列改为显示阶段名（`plan_stage.name`），缺失时显示“未关联”；
2. 待核对页签每条提供“指定步骤”操作，调用上述接口；
3. 操作后整行就地更新（`pending_review=false`），并显示 toast 与审计可查入口；
4. 空态/错误态：无待核对时给明确文案；接口失败展示稳定错误码与重试。

## 4. 验收要点（提议）

- 归属前 `pending_review=1`、`stage_id` 空；归属后 `pending_review=0`、`stage_id` 正确，审计一条；
- 跨项目/跨来源/失效任职全部拒绝；
- 页面步骤列显示阶段名，且操作后无需刷新即更新；
- 全程文本留证（库只读查询 + 接口返回 + DOM 转录）。
