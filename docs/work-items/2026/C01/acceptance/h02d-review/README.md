# C01 后端 H02-D 与 0.2.2 独立复核

| 项目 | 内容 |
|---|---|
| 文档编号 | EVD-20261017-002-C01-BE-H02D |
| 日期、角色 | 2026-10-17，Codex 计划方独立复核 |
| 固定源码 | `698a0b22c27c4289f96d9719ef279918e5cf5df7` |
| 固定交付 | `1083313b348e35a6a79e5d3f7ff6537f0cee06c0`，相对源码仅修改 H02 证明与索引 |
| 结论 | **未通过，H02-A 不关闭，H03 不准入；0.2.2 不安装、不恢复采集** |
| 接续 | [专项返工 v1.6](../../rework/RWK-20261015-003-C01-BE插件候选专项返工-v1.6.md)，材料 v0.10 |

## 1. 已独立确认的进展

前次十九项具体行为中，本轮十八项保持通过，B05 末读卸载出现回归。逐项结果见 [原九项](fix-results.json)、[其后五项](boundary-results.json)、[生命周期](lifecycle-results.json)，不能再写成「十九项全部保持通过」。

本轮新确认：已提交的诊断写入在卸载后成功或失败，均不再更改保存序号、失败次数和退避；初读、内部读、末读仍扣住时，调用者会按整轮截止结束等待；20 个候选共享一份前置读取，避免原先直接产生 20 个读。**这些局部修复不等于底层任务已有统一上限**：该场景仍出现另一个刷新读，实际同时 2 个，与 COD「全局 ≤1」不一致。

接收端实测 12 种有限摘要返回 200，4 种非白名单正文返回 400 且不回显、不入库。实际 SQLite 中仅 12 条合法记录，全部待核对且 task/run/binding 为空。这证明当前内容检查和无归属记录的对应行为，不关闭原 R01/R02/R03 全矩阵。按 [DEC-20261017-003](../../../../../decisions/DEC-20261017-003-H02B边界与返工接续澄清-v1.0.md)，不再要求补「A 方案」用户确认。

## 2. 四项未通过

| 编号、影响 | 固定源码复现 | 原因及需要的结果 |
|---|---|---|
| B05 回归，P2 | 第三次指针读扣住→卸载→释放：raw snapshot 从 null 恢复，lastSuccessAt 被写入；currentConfig 仍因 disposed 返回 null，未观察到真实投递 | `runtime.ts` 的 `readRound` 末读返回及 `runRefresh → applyRound` 缺失代次/卸载检查。最后完成点也必须拒绝失效结果 |
| D07 资源未收口，P1 | 80ms 整轮预算、20ms 封顶退避，连续 5 轮超时，底层读始终扣住；活动读为 1→2→3→4→5 | `requestRefresh.finally` 先释放 refreshing，初读/内部读/末读未由 sharedPointerRead 管理。调用者结束不代表资源释放，旧任务未结束仍须占用有界槽位 |
| D08 同一轮重复结算，P2 | 只发起 1 轮，内部读超时后 failures=1；释放迟到结果后变成 2，退避再延长 | 外层超时与 `readWithHelper → settleIfExpired` 均结算，同一代次未终结。每轮终态只结算一次，迟到结果只收尾 |
| D09 卸载不能结束文件等待，P2 | 初读仍扣住时卸载；100ms 后 awaitRefresh 仍未结束，配置截止为 2000ms；释放文件后才结束 | `awaitWithDeadline` 只有 task/timer 竞争，没接 lifecycle 取消。卸载要结束调用者等待，并保留底层任务的资源归属直至实际完成 |

D09 的 100ms 是观察窗口，不是新增性能合格线。D07 的缩短预算用于确定性重现连续重试，不是更改生产默认值。实际资源计数来自被控制的文件操作，不仅查看产品自己的 `refreshing` / `pointerReadCount`。这些探针证明缺陷路径，**不声称已测得真实 dsh 卡顿或重新发生宿主事故**。

证据：[末读回归](boundary-results.json)、[超时已结束但内部读重复记账](deadline-results.json)、[资源与取消三项](residual/results.json)。`deadline-results` 的 pass 只判断等待是否结束；资源是否有界以 residual 结果为准，不能将探针退出 0 当作全部通过。

## 3. 包与构建

候选：`D:/myprojecttool-local/C01/evidence/F09/myprojecttool-c01-collector-0.2.2.tgz`，15795 字节，SHA-256 `27d9bea155c445a4bb5982b15974a5c470cae0e7c25d0c0761ba10a2a971c285`。

独立提取固定 Git 源码，借用现有依赖，仅在仓库外编译/构建。归档导出仍给 PowerShell 助手带入 CRLF；首个构建留在 `archive-export-build`，核对仅 helper 不同。用同一固定提交的原始 Git LF blob 恢复助手后重建，**整个包逐字节一致**，四个包内文件一致，apply / sessions 导出正确。未执行包的 apply。锁文件与各文件哈希见 [交付结果](delivery/results.json)。包来源问题已修正，不能把源码缺陷归为包来源不一致。

类型检查通过；受影响 H02-B 自有用例、结构检查和工具完整性结果见 [manifest](manifest.json) 及 [delivery](delivery/README.md)。自有代码结构检查按 packages/scripts/tests/apps 分别执行；首次对混入构建产物的暂存根扫描有误报，保留日志并注明范围，不将生成 bundle 当手写代码违规。

## 4. 复现与边界

本目录直属五个脚本，子目录各按职责拆分；说明见 [COD v1.6](../COD-20261015-010-C01-BE验收工具与证据-v1.6.md)。在项目根使用 Node 24，依次执行：

```powershell
node docs/work-items/2026/C01/acceptance/h02d-review/check-retained.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02d
node docs/work-items/2026/C01/acceptance/h02d-review/check-boundaries.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02d
node docs/work-items/2026/C01/acceptance/h02d-review/check-lifecycle.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02d
node docs/work-items/2026/C01/acceptance/h02d-review/check-deadlines.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02d
node docs/work-items/2026/C01/acceptance/h02d-review/residual/check-resources.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02d
```

每次创建独立临时目录；运行固定 Git 源码转换后的 JS、合成会话和 ASCII 假助手。仅测试进程清除 PSModulePath；没有修改系统环境、执行策略或真实配置。接收端探针另使用真实回环 HTTP、独立 SQLite 和仓库外受保护的合成身份，凭证原文不入日志/Git。

未登录 TEST-SRV-001，未安装任何候选、恢复自动采集、关闭 dsh、改动两端工作树或消耗模型验证额度；新增现金 0。此为独立隔离复核，不能替代 H03 宿主验证、原 R04/R05 或 C01 整体验收。后端按原范围继续；前端独立工作不变。上级：[验收目录](../README.md)。
