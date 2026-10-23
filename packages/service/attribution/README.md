# 观察归属

`assign.ts` 把待核对观察归属到指定计划版本的阶段与任职：校验观察/版本/阶段/任职一致性，取该阶段最新绑定写入观察的 `task_id/run_id/binding_id`，清掉待核对并记审计 `observation.assign`；不改发生时间与重复计数。
