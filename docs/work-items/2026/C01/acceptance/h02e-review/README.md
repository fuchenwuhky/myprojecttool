# C01 后端 H02-E 与 0.2.3 独立复核

| 项目 | 内容 |
|---|---|
| 文档编号 | EVD-20261017-003-C01-BE-H02E |
| 日期、角色 | 2026-10-17，Codex 计划方 |
| 固定源码 | `ea4bd0a02f5c5b1d5413786358cce534fc0f2a21` |
| 固定交付 | `9373cecd4a01ec0af78ab3d63bbe2f4ffd78bf4b`，相对源码仅改 H02 证明与索引 |
| 结论 | **未通过，H02-A 不关闭，H03 不准入；0.2.3 不安装、不恢复采集** |
| 接续 | [RWK v1.7](../../rework/RWK-20261015-003-C01-BE插件候选专项返工-v1.7.md)，后端路线/清单/证明 v0.11 |

## 1. 本轮通过的范围

原十九项具体行为全部重新通过，包括上轮 B05 末读卸载回归；读取结果迟到时 raw snapshot 与 lastSuccessAt 保持为空。L02 已提交写入的成功/失败均不在卸载后记账，单写合并及此前取消行为保持通过。

D08 内部读超时迟到不再重复结算；D09 在文件仍被扣住时，卸载能结束调用者等待。D07 **初读被扣住**的五轮重试保持 1 个实际读；20 候选与刷新共用该初读时也是 1 个，较前版有进展。但以下内部路径仍不受限制，不能关闭 D07。

证据：[原九项](fix-results.json)、[其后五项](boundary-results.json)、[生命周期](lifecycle-results.json)、[截止](deadline-results.json)、[上轮四项反例复跑](residual/results.json)。pass 都指对应探针覆盖，不代表整段代码或整阶段已通过。

## 2. 本轮未通过

| 编号、优先级 | 独立复现 | 原因、影响及合格要求 |
|---|---|---|
| D07 内部读遗漏，P1 | 放行每轮初读、扣住 `loadCurrentConfig` 内部读，150ms 整轮预算、20ms 封顶退避。五轮实际未完成读为 1→2→3→4→5；产品计数始终为 0 | `readWithHelper → loadCurrentConfig → resolveCurrentRoots → readCurrentRunPointerStateAsync` 绕过 `sharedPointerRead`。初读返回后槽位已空，内部文件操作还在等待，下一轮仍可新开。完整链必须纳入有界资源管理 |
| D10 完成后取消监听残留，P2 | 完成 30 次正常失效检查，没有挂起文件操作；lifecycle 的 abort 监听数 3→13→23→33 | `awaitWithDeadline` 每次 addEventListener，成功/超时退出的 finally 只清 timer；once 只在真正 abort 后清除。正常使用也持续保留已结束等待的回调，应在所有结束路径主动清理 |
| D11 断言钩子与计数未接线，P2 | 设置 readGate 为不放开的 Promise，实际调用次数 0，仍读到可用快照；五个真实挂起读时 pointerReadsInFlight 仍为 0 | 两字段只声明/初始化，没有在读路径调用或增减。`<=1` 对恒为 0 的计数永远成立；新增 pool 自测 3/3 也不能证明任务真的被扣住。必须先证明控制点命中、真实在途数非零，再断言资源上限 |

证据：[完整归属与验证有效性](residual/ownership-results.json)，脚本 [check-ownership.mjs](residual/check-ownership.mjs)。没有改变产品源码，计数来自实际文件函数，并用 Node 的 getEventListeners 检查实际注册数。D07 是原上限问题未修完整，D10 是本轮新增取消实现的清理缺陷，D11 是证明方法无效；均属原范围返工，不增加业务标准。

本轮并未复现真实 dsh 界面卡顿，也没有用这些隔离数字声称宿主已再次发生事故。150ms/20ms 和 30 次操作仅为确定性验证参数，不是生产性能新门槛。

## 3. 包、接收端与工程检查

0.2.3 包为 15868 字节，SHA-256 `5d26786b6f050c6166b945b28911b7fda3956beb620829e901e77ae43ad13910`，位置 `D:/myprojecttool-local/C01/evidence/F09/myprojecttool-c01-collector-0.2.3.tgz`。

独立提取固定源码，只在仓库外编译构建，依赖沿用现有安装。归档导出的 PowerShell 助手副本先保存，然后以固定提交的原始 Git LF blob 作为构建输入。重建包整体逐字节一致，四个包内文件一致、apply / sessions 导出正确；没有执行候选包 apply。包来源通过不代表可安装。

接收端直接验证 12 种有限摘要返回 200、4 种非白名单正文返回 400，不回显、不入库；12 条合法记录均待核对，task/run/binding 为空。相关 H02-B 自有服务用例与新增 pool 用例的重跑结果分别留在 [delivery](delivery/README.md)。pool 绿灯不抵消 D11 的实际反例，原 R01/R02/R03 整体仍未关闭。

类型、四个自有源码目录结构检查及本轮工具检查见 [manifest](manifest.json)。没有将 40 行目标提示当作 60 行硬上限违规；没有以本轮局部用例代替施工方全套自测或 C01 最终验收。

## 4. 复现和边界

本目录五个直属脚本，residual 两个，delivery 一个，各节点 README 说明职责；[COD v1.7](../COD-20261015-010-C01-BE验收工具与证据-v1.7.md) 列完整结构。项目根执行，输出目录每次会创建独立子目录：

```powershell
node docs/work-items/2026/C01/acceptance/h02e-review/check-boundaries.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02e
node docs/work-items/2026/C01/acceptance/h02e-review/residual/check-resources.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02e
node docs/work-items/2026/C01/acceptance/h02e-review/residual/check-ownership.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02e
```

其余回归使用同目录 retained/lifecycle/deadlines 脚本和相同参数。退出 0 只表示取证完成；产品结论查看各 pass 和覆盖范围。

环境为本机隔离快照、合成路径/会话、假助手及独立 SQLite/回环入口。只在测试进程删除 PSModulePath，凭证不入 Git。未登录 TEST-SRV-001、安装插件、恢复自动采集、操作真实 dsh、修改前后端工作树或消耗模型验证额度；新增现金 0。前端独立工作继续，原测试主机、H03 与最终验收边界不变。上级：[验收目录](../README.md)。
