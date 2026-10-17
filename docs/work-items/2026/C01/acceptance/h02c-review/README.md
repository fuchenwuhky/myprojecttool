# C01 候选 0.2.1 独立复核

| 项目 | 内容 |
|---|---|
| 文档编号 | EVD-20261017-001-C01-BE-H02C |
| 版本与日期 | v1.0，2026-10-17，Asia/Shanghai |
| 检查方 | 用户指定的 Codex 计划智能体 |
| 固定源码 | `cfc4cd93dad3bfe4ac366a713a770ca5618ecce1` |
| 交付文档提交 | `765cce5cae37fee363477308f4cfc4025a41296e`；相对源码只增加 H02-C 来源文档 |
| 分支与同步 | `backend/C01` 检查时干净，本地与 GitHub 均为上述文档提交 |
| 结论 | **H02-A 不通过，H03 不准入；0.2.1 来源一致性通过，不代表插件可安装** |
| 接续 | [RWK v1.5](../../rework/RWK-20261015-003-C01-BE插件候选专项返工-v1.5.md)，后端 RMP/CHK/EVD v0.9 |

## 1. 已通过与未关闭范围

| 对象 | 本次独立结果 | 证明 |
|---|---|---|
| 原十四项具体行为 | 9 + 5 项全部保持通过，包括成功缓存、整条异步读取、目录连接拒绝、队列迟到结果及末读卸载 | [九项](fix-results.json)、[五项](boundary-results.json) |
| 本次五项具体修复 | 初读及内部读卸载后均无新助手/额外 I/O；候选迟到不记账不发送；mkdir 后卸载不再开写；单写任务合并三次变化，最终计数为 3 | [生命周期结果](lifecycle-results.json) |
| L02 剩余 | 已提交写入的成功、失败回调仍修改已卸载实例的保存序号/失败次数/退避时间 | 同上，两例 `pass=false` |
| L03 剩余 | 初读、内部读、末读均须等读取返回才结算超时；候选的刷新前检查也没有同一截止点约束，连续事件产生并行读 | [时限结果](deadline-results.json)，四例 `pass=false` |
| 包来源 D06 | 版本修正已提交；锁文件、4 个包内文件及最终 tarball 独立重建一致 | [包与接收端检查](supplement/results.json) |
| H02-B 施工方七项用例 | 隔离重跑 7/7，无跳过；证明对应用例行为，不能替代合格标准或全部 R01/R02/R03 | [补充说明](supplement/README.md) |
| H02-B 原始确认及接收端边界 | 未附两项 A 的原始用户确认；直接向接收端送合成的非白名单摘要，200 并原样存入待核对区 | [补充结果](supplement/results.json) |

十九项具体通过不表示 H02-A 整体通过。本轮不重跑全部 115 项集成测试，不宣称全部后端、原 R01/R02/R03 或全周期已通过；现有阻塞足以拒绝 H03。第一轮 ACC 的未关闭事项继续保留。

## 2. 可复现的剩余问题

### L03：检查“已经超时”不等于按时结束等待

固定源码 `packages/collectors/dsh/plugin/runtime.ts` 的 `runRefresh` 在每个 `await` 后才调用 `settleIfExpired`。若文件操作一直不返回，检查也一直得不到执行。`loadCurrentConfig` 只把剩余时间传给助手，不为前面的目录/文件等待设置退出条件。

- 控制初读和内部读不返回，整轮预算 80 毫秒，约 240 毫秒时仍 `refreshing=true`、等待者未结束、失败数 0；放开文件读后才得到 `ROUND_DEADLINE_EXCEEDED`。
- 控制末读不返回，整轮预算 2500 毫秒，约 2656 毫秒仍同样等待；释放后才结算。
- 对已成功加载配置的实例连续触发 20 个候选，控制刷新前的指针读：20 个读同时在途，240 毫秒后仍无人结算，记录计数 0。源码 `freshConfig → isSnapshotStale → readPointer` 在刷新单任务控制之外，每个调用都新增读；观察到的 20 不是产品上限。
- 连续十次强制刷新没有额外开轮，说明刷新单任务控制有效；它不能替代让等待者按时结束，也不能覆盖候选前置读取。

这些是缩短预算、注入文件延迟的隔离测试。事件循环仍能运行，**不声称已复现真实桌面卡死或测得真实宿主耗时**；但已证明上轮要求的有界等待未实现。

### L02：写入返回后仍能给已卸载实例记账

`flushHealthNow` 在 `mkdir` 后已检查卸载，也已限制同一实例只存在一个写任务；这两项通过。但 `await writeFile` 后和 `catch` 内未检查生命周期：卸载之后放开写入，成功会使 `healthSavedSequence` 从 0 变 1；失败会使 `healthFailures` 从 0 变 1 并新增退避时间。

要求区分两件事：已交给操作系统的写入不一定能撤回；旧完成回调仍必须失效，只释放资源，不再更新业务状态或安排新任务。不能用“写入已经开始”豁免后一要求。

## 3. 包来源与重建

候选位于仓库外 `D:/myprojecttool-local/C01/evidence/F09/myprojecttool-c01-collector-0.2.1.tgz`，14847 字节，SHA-256 `d44fdbf04035be23e38dc477665a806b9a42074ffa07bf3c916c06a9a11b4c2a`。`package-lock.json` SHA-256 为 `2a82f0238a93f92ccdd98b645e9dd503678bf6bdb18735f0c0c0d784ba5aec37`。

独立快照：`D:/myprojecttool-local/C01/acceptance/20261017-h02c/source-cfc4cd9-78753287`。`git archive` 在本机 `core.autocrlf=true` 下导出 CRLF 助手，初次重建包为 14861 字节；三份其他文件逐字节相同，助手仅换行不同。保留初次产物后，用该提交的原始 Git blob 还原隔离快照内的 `protect.ps1`；再次执行原构建脚本，最终 tarball 与交付包**逐字节相同**。候选助手也与原始 Git blob 相同，未把初次换行差异误判为源码造假，未改后端工作树。

工具：Node 24.14.0、npm 11.9.0、Vite 8.3.4、TypeScript 7.0.2。依赖只读借用后端现有 `node_modules`，未执行安装、升级或原生重建；不是全新依赖安装证明。`tsc --project tsconfig.json` 退出 0。只导入包模块检查 `apply` 和 `inject=[sessions]`，未调用 `apply` 装入真实宿主。修复源码后应使用未占用的更高版本，不能覆盖本次 0.2.1 或旧 0.2.0。

## 4. H02-B 的结果与证明边界

七项用例覆盖：未确认会话入待核对、停用来源拒绝、离线可见缺口、同任务阶段切换、恢复后送达、插件摘要投影、每次离线失败有缺口。它们本次在隔离数据库及回环入口上通过，不是实际 dsh 会话验证。

原样从 PowerShell 启动时 7 项均在配置权限初始化处失败；仅在测试 Node 进程删除继承的 `PSModulePath` 后，7/7 通过。两份日志均留存，没有修改系统环境或执行策略，也不据此宣称桌面正常启动已经兼容。

后端 H02-B EVD 只写“用户 2026-10-17 均选 A”，未附可定位原始确认；H02 README 仍写旧的 111 通过/1 跳过，未按 DEC-20261017-002 汇总最终源码状态。本轮不把转述视为批准，也不要求把历史失败删除。

共同约定本来允许受限无归属事件进入待核对，不能把“taskId/bindingId 为空”简单当成全部错误；但来源许可、会话确认与摘要边界仍须逐项核对。原 RWK R03 明确要求接收端执行内容边界。独立入口试验表明任意合成摘要可原样入库；插件投影测试通过不证明接收端过滤通过。补齐原始确认及适用范围之前，不关闭该项；若原始确认确实调整了原边界，应由计划方按真实授权同步对应需求/约定，不由测试期望代替批准。

## 5. 结构、复现和取用

本节点五个代码文件：`fixture.mjs` 提取固定七个模块及假助手；`check-retained.mjs`、`check-boundaries.mjs` 保留十四项；`check-lifecycle.mjs` 检查卸载与写入；`check-deadlines.mjs` 检查完整等待链。`supplement/` 独立检查包及接收端。每个文件不超过 500 行，具体工程检查见 [manifest](manifest.json)。

在计划目录分别执行：

```powershell
node docs/work-items/2026/C01/acceptance/h02c-review/check-retained.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02c
node docs/work-items/2026/C01/acceptance/h02c-review/check-boundaries.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02c
node docs/work-items/2026/C01/acceptance/h02c-review/check-lifecycle.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02c
node docs/work-items/2026/C01/acceptance/h02c-review/check-deadlines.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02c
```

退出 0 表示检查程序完成，生命周期/时限结果须看每项 `pass`，不能把成功复现缺陷写成产品通过。测试用文件等待、HTTP 替身及替换的文件函数只作用于各自子进程，结束恢复。真实回环 HTTP 仅在补充服务检查中使用；身份是新生成的隔离测试身份，只在内存及仓库外受保护文件中，不进入证明。未读取用户服务器凭证，未连接 TEST-SRV-001；本次是计划方本机固定源码复核，不替代默认测试主机或 H03 平台条件验证。

未安装、未恢复采集、未控制 dsh、未改前后端工作树、未调用模型或增加现金支出。上级：[验收目录](../README.md)。
