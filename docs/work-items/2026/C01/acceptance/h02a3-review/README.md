# H02 A3 独立复核记录

| 项目 | 内容 |
|---|---|
| 文档编号 | EVD-20261016-003-C01-BE-H02A3 |
| 版本与日期 | v1.0，2026-10-16，Asia/Shanghai |
| 检查方 | Codex 计划智能体 |
| 固定源码 | `4715d4ee12b88cfc9043935f50b1afa5d30166c2`；本地后端工作树干净，GitHub 同 SHA |
| 结论 | 原九项行为及上轮五个反例通过；三个生命周期/时限问题仍未通过，H02-A 不关闭，H03 不准入 |
| 范围 | 固定源码隔离复核，不是全周期第二轮 ACC、安装包或真实宿主验收 |

本轮认可具体修复进展。后端自述类型/结构检查、单元 34/34、集成 98/98；计划方本轮独立执行下述三套脚本，没有将自述计数当作独立全套工程检查结果。

## 1. 已通过的行为

[fix-results.json](fix-results.json) 保留九项通过：助手等待中卸载、无效指针不回退、读取中切换丢弃旧结果、指针删除识别失效、诊断失败退避、强制刷新受失败退避约束、创建回调直接栈无同步指针读取、候选请求卸载取消、慢诊断写入时心跳继续。

[boundary-results.json](boundary-results.json) 独立关闭上轮五个具体反例：

| 上轮问题 | 本次实际结果 |
|---|---|
| B01 成功缓存被跳过 | 连续 3 次成功候选，额外刷新 0，实际假助手额外启动 0 |
| B02 下层同步指针读取 | 完整刷新有 3 次异步指针读取、同步读取 0；保持第二次读取未完成时，心跳先推进，放行后配置正常 |
| B03 目录连接校验退化 | 普通路径两种校验都接受，测试根内目录连接两种校验都拒绝 |
| B04 关闭后迟到结算 | 成功、失败、可重试三类结果均不改变关闭后的状态，不发送第二条、不负计数；重复关闭及再次入队检查通过 |
| B05 末次读取后回写 | 保持第三次即最终指针读取未完成，卸载后放行；原始快照、成功时间、健康状态均未回写 |

这些结果只覆盖实际断言。B05 末读通过不能替代初读及诊断等待点；B03 此处只证明普通目录与目录连接两例，不代表所有权限矩阵已经完成。

## 2. 仍未通过的三类问题

[lifecycle-results.json](lifecycle-results.json) 保存五个反例，归入下表 L01～L03；其脚本 ID 的 C01/C02/C03 是反例组标识，不是产品周期。

| 问题 | 固定源码位置及独立结果 | 影响与限定 |
|---|---|---|
| L01 卸载检查未覆盖初读和候选等待 | `runtime.ts: runRefresh` 首读后继续 `loadCurrentConfig`；`config-protection.ts: invokeHelperAsync` 在检查已取消信号前先 spawn。保持首读、卸载后放行，发生 1 次助手 spawn，I/O 计数增加 1。另在候选失效判断等待期间卸载，完成后仍增加丢弃计数 1、重新置 dirty | 助手启动后马上被取消，不证明脚本完成；候选成功数仍为 0，公开配置仍为空。问题是卸载后继续启动工作或记账，不是已恢复采集 |
| L02 诊断写入未串行且缺少等待后检查 | `runtime.ts: scheduleHealthFlush/flushHealthNow` 只有定时器标识，没有在途写任务标识。保持 mkdir、卸载后放行仍新发起 writeFile；另保持两次写入，先完成新结果再完成旧结果，文件 seen 从 2 退为 1，内存仍为 2、dirty=false 且没有待处理定时器 | 两次写入实际并行，旧内容覆盖新内容并丢失补写机会；仅发生在测试诊断文件，不是用户项目数据损坏。单独限频没有实现原合并和资源回收要求 |
| L03 整轮时限未覆盖文件读取 | `runRefresh` 的初读、内部读取及末读没有整轮计时；`loadCurrentConfig` 仅把整轮值与助手值取较小数，传给助手。设置测试 roundDeadlineMs=80，保持初次读文件，191 毫秒后仍 refreshing | 心跳仍推进，不是主线程阻塞证据；刷新/等待者无整轮退出保证。80 毫秒是测试缩放，未新增产品阈值，也未声称真实 dsh 出现这一时长 |

原要求依据：RWK v1.0 的 D01、D05 和第 2 节第 3 项；v1.1 的 A02/A03；v1.2 的所有异步完成点审计。问题均属于已批准范围。

## 3. 证明与复现

```text
h02a3-review/
├── fixture.mjs              固定源码、假宿主、假助手、隔离路径
├── check-retained.mjs       复核原九项行为
├── check-boundaries.mjs     复核上轮五个反例，队列含三种迟到结果
├── check-lifecycle.mjs      初读/候选/诊断卸载、并行写入和整轮超时反例
├── fix-results.json         九项已执行结果
├── boundary-results.json    五项已执行结果
├── lifecycle-results.json   三组问题的五个已执行反例
├── manifest.json            固定来源、脚本及结果完整性
└── README.md                本记录
```

```powershell
node docs/work-items/2026/C01/acceptance/h02a3-review/check-retained.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261016-h02a3
node docs/work-items/2026/C01/acceptance/h02a3-review/check-boundaries.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261016-h02a3
node docs/work-items/2026/C01/acceptance/h02a3-review/check-lifecycle.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261016-h02a3
```

三命令退出码均为 0；前两套表示指定行为通过，第三套表示缺陷反例成功复现，不能当产品通过。Node v24.14.0；完成时间分别为 2026-10-16 21:29:18、21:29:16、21:37:41。测试隔离根依次为 `D:/myprojecttool-local/C01/acceptance/20261016-h02a3/` 下的 `h02a3-review-9EMAv6`、`h02a3-review-JqdNFU`、`h02a3-review-zRTX3W`。

生命周期首次四个反例保留在 `h02a3-review-mf3Qy0`，补入候选等待卸载用例后的结果保留在 `h02a3-review-WYS61C`；最后将写入控制器拆为独立测试函数并重跑，五个反例结论未变。两次前序结果哈希在 manifest 中留存。

源码只读提取自 Git，去除 TypeScript 类型后在新测试目录执行。假助手沿用固定提交的 stub；文件与 spawn 注入仅限测试进程，最终恢复。测试进程独立 LOCALAPPDATA 并清除继承的 PSModulePath，不改全局环境、不改执行策略；这不证明真实桌面启动兼容。没有操作真实 dsh、后端工作树、真实身份、真实网络或模型。文本哈希按 Git LF 字节核对。

接续按[专项 RWK v1.3](../../rework/RWK-20261015-003-C01-BE插件候选专项返工-v1.3.md)。上级：[独立验收](../README.md)。
