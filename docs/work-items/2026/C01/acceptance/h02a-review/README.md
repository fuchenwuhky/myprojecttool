# H02 A 独立复核记录

| 项目 | 内容 |
|---|---|
| 文档编号 | EVD-20261016-001-C01-BE-H02A |
| 版本与日期 | v1.0，2026-10-16，Asia/Shanghai |
| 检查方 | Codex 计划智能体 |
| 固定源码 | `321b50951b9ec9c7b759312e71a2df805c2e105b`；检查时后端工作树干净，GitHub 同 SHA |
| 结论 | 六项具体行为检查通过，三个残留问题独立复现；H02-A 整体尚不关闭，H03 仍不准入 |
| 范围 | 固定源码的隔离复核，不是全周期第二轮 ACC，不是新安装包或真实宿主验证 |

后端截图及交付材料明确 H02-B/H02-C 未完成，尚未安装候选。计划方核对实际源码与 GitHub，并执行本目录脚本；不把后端自述的 34/34、88/88 改写为本次重新运行全部测试。

## 实际结果

| 检查 | 结果与适用范围 |
|---|---|
| D01 刷新中卸载 | 通过：取消后快照没有重新恢复，重复卸载没有恢复配置；不代表 HTTP 请求也已取消 |
| D02 当前指针失效 | 通过：缺失、损坏、目标目录不存在三种情况下未选旧有效配置 |
| D03 读取中切换运行 | 通过：A→B 期间旧结果被丢弃，原因为 `CONFIG_CHANGED_DURING_READ`；同运行绑定变化等仍按原矩阵检查 |
| D04 删除指针 | 通过：失效判断返回真；服务端拒收和完整投递资格仍待 H02-B |
| D05 写失败退避 | 通过：首次失败后再来 20 次事件，只尝试一次写入；未证明慢写入不阻塞线程 |
| 强制刷新退避 | 通过：失败后 20 次强制请求未多启动刷新 |
| A01 回调中的文件读取 | 未通过：真实插件入口的模拟 `session/created` 回调尚未返回时，同步读取指针一次 |
| A02 卸载中的发送请求 | 未通过：模拟请求在途时卸载，传给请求的取消信号仍为未取消；随后收到假成功响应，`sent` 增至 1 |
| A03 诊断写入与心跳 | 未通过：在诊断同步写目录处注入 100 毫秒等待，原定 10 毫秒的同线程心跳实际 120 毫秒才执行 |

A03 是确定性的慢文件操作注入，证明执行线程会被同步写入占住；不是声称真实 dsh 每次会卡 120 毫秒，也不新增用户性能阈值。A02 使用假 HTTP，不发送真实数据、不验证真实服务是否已经保存。

## 工具与证据

```text
h02a-review/
├── fixture.mjs               提取固定源码、独立目录、测试助手与模拟宿主
├── recheck-runtime.mjs       六项已修行为复核
├── recheck-host.mjs          三项残留问题复现
├── runtime-results.json     六项实际结果与源码 SHA-256
├── host-results.json        三项反例与源码 SHA-256
├── manifest.json            工具与结果的完整性索引
└── README.md                本记录
```

```powershell
node docs/work-items/2026/C01/acceptance/h02a-review/recheck-runtime.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261016-h02a
node docs/work-items/2026/C01/acceptance/h02a-review/recheck-host.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261016-h02a
```

Node v24.14.0；两条命令退出码均为 0。第一条表示六项指定行为通过；第二条表示成功复现三个预期缺陷，**不是产品验收通过**。对应结果为 [runtime-results.json](runtime-results.json)（12:35:02）与 [host-results.json](host-results.json)（12:35:00）。工具与结果哈希在 [manifest.json](manifest.json)，仓内文本按 Git 的 LF 换行字节核对。

运行时先从 Git 只读取出七个固定 TypeScript 模块，再去除类型并执行；所有运行目录、假配置与测试助手均在仓库外新建。测试进程单独设置 `LOCALAPPDATA` 并清除继承的 `PSModulePath`，不更改系统环境。HTTP 和宿主订阅使用测试桩，没有真实 dsh、真实 DPAPI、真实模型或网络请求；被替换的文件函数及 fetch 在每例结束时恢复。

本次完整临时目录分别为 `D:/myprojecttool-local/C01/acceptance/20261016-h02a/h02a-review-ZoX7fM` 与 `D:/myprojecttool-local/C01/acceptance/20261016-h02a/h02a-review-EzFqDo`。证据版本由本目录 Git 历史确定，受审源码版本单独固定，不覆盖上一轮失败记录。

接续按[专项 RWK v1.1](../../rework/RWK-20261015-003-C01-BE插件候选专项返工-v1.1.md)。上级：[独立验收](../README.md)。
